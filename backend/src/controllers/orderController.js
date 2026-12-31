import crypto from 'crypto';
import mongoose from 'mongoose';
import { Order, EXCLUDE_UNPAID_ONLINE } from '../models/Order.js';
import { createOrderWithNextId } from '../models/OrderCounter.js';
import { OrderNotification } from '../models/OrderNotification.js';
import { Product } from '../models/Product.js';
import { adjustItemStock, findRequestedVariant, unknownVariantError } from '../models/ProductStock.js';
import { Cart } from '../models/Cart.js';
import { orderStore } from '../models/OrderStore.js';
import { productStore } from '../models/ProductStore.js';
import { cartStore } from '../models/CartStore.js';
import { notifyOrderConfirmed } from '../services/orderNotifications.js';
import { isCodEnabled, COD_DISABLED_MESSAGE } from './codSettingController.js';
import { readShipment } from '../utils/shipment.js';
import { getAddressError } from '../utils/deliveryAddress.js';

const isDbConnected = () => mongoose.connection.readyState === 1;

/**
 * Helper to fetch product details from DB or store
 */
async function fetchProduct(productId) {
  if (isDbConnected()) {
    let prod = null;
    if (mongoose.isValidObjectId(productId)) {
      prod = await Product.findById(productId);
    }
    if (!prod) {
      prod = await Product.findOne({ slug: String(productId).toLowerCase() });
    }
    return prod;
  }
  return await productStore.getProductById(productId);
}

/**
 * Helper to resolve selected variant from a product's variants array
 */
function resolveOrderVariant(product, variantInput, variantIdInput) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  if (variants.length === 0) return null;

  const targetVar = String(variantInput || '').trim().toLowerCase();
  const targetId = String(variantIdInput || '').trim().toLowerCase();

  if (targetVar || targetId) {
    const matched = findRequestedVariant(variants, targetVar, targetId);
    if (!matched) throw unknownVariantError(product, variantInput);
    return matched;
  }

  return variants[0];
}

/**
 * Stock is reduced when a COD order is placed, or when an online payment is
 * confirmed. An unpaid online order never reduced stock, so cancelling it
 * must not add stock back.
 */
function stockWasDeducted(order) {
  if (['Completed', 'Refunded'].includes(order?.paymentStatus)) return true;
  return /cod|cash/i.test(String(order?.paymentMethod || ''));
}

/**
 * Calculate pricing strictly from trusted product catalog
 * Kerala delivery: ₹40 shipping, Outside Kerala: ₹60 shipping
 */
function calculateOrderPricing(validatedItems, shippingAddress = {}) {
  const subtotal = Math.round(
    validatedItems.reduce((acc, item) => acc + item.price * item.quantity, 0) * 100
  ) / 100;

  const state = String(shippingAddress?.state || '').trim().toLowerCase();
  const shippingCharge = state === 'kerala' ? 40 : 60;
  const discountAmount = 0; // Configurable coupon/promotional discount
  const grandTotal = Math.round((subtotal + shippingCharge - discountAmount) * 100) / 100;

  return {
    subtotal,
    shippingCharge,
    discountAmount,
    grandTotal,
  };
}

/**
 * @desc    Validate checkout requirements and return calculated pricing summary
 * @route   POST /api/orders/checkout-summary
 * @access  Private
 */
export async function getCheckoutSummary(req, res, next) {
  try {
    const userId = req.user.id;

    // Fetch user's cart
    let items = [];
    if (isDbConnected()) {
      const cart = await Cart.findOne({ userId });
      if (cart && cart.items) items = cart.items;
    } else {
      const cart = cartStore.getCart(userId);
      if (cart && cart.items) items = cart.items;
    }

    if (!items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your shopping cart is empty. Add products before proceeding to checkout.',
      });
    }

    // Validate every item against current stock & price
    const validatedItems = [];
    for (const item of items) {
      const product = await fetchProduct(item.productId);
      if (!product) {
        return res.status(404).json({
          success: false,
          message: `Product "${item.name}" no longer exists in catalog`,
        });
      }
      if (product.status && product.status !== 'active') {
        return res.status(400).json({
          success: false,
          message: `Product "${product.name}" is currently unavailable`,
        });
      }

      const selectedVariant = resolveOrderVariant(product, item.variant, item.variantId);
      const variantLabel = selectedVariant
        ? String(selectedVariant.size).trim()
        : String(item.variant || '').trim();
      const resolvedVariantId = selectedVariant
        ? String(selectedVariant.id || variantLabel)
        : String(item.variantId || '');
      const availableStock = selectedVariant
        ? Number(selectedVariant.stock ?? 0)
        : Number(product.stock ?? 0);

      if (availableStock < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Only ${availableStock} units of "${product.name}${variantLabel ? ` (${variantLabel})` : ''}" are in stock, but ${item.quantity} are in your cart`,
        });
      }

      const unitPrice = selectedVariant
        ? Number(selectedVariant.price)
        : (product.discountPrice ? product.discountPrice : product.price);
      validatedItems.push({
        productId: product._id,
        name: product.name,
        sku: (selectedVariant && selectedVariant.sku) || product.sku || '',
        variant: variantLabel,
        variantId: resolvedVariantId,
        image:
          (selectedVariant && selectedVariant.image) ||
          item.image ||
          (product.images && product.images[0]) ||
          '',
        price: unitPrice,
        quantity: item.quantity,
        subtotal: Math.round(unitPrice * item.quantity * 100) / 100,
      });
    }

    const pricing = calculateOrderPricing(validatedItems, req.body?.shippingAddress);

    return res.status(200).json({
      success: true,
      checkout: {
        items: validatedItems,
        pricing,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Create new order (supports COD directly or creates Pending order for Online Payment)
 * @route   POST /api/orders
 * @access  Private
 */
export async function createOrder(req, res, next) {
  try {
    const { shippingAddress, paymentMethod = 'online', customItems } = req.body;

    // Guests can only place Cash on Delivery orders here; their online payments
    // go through /api/payment, which creates the order once it is paid
    if (!req.user && String(paymentMethod).toLowerCase() !== 'cod') {
      return res.status(401).json({
        success: false,
        message: 'Please log in to place this order.',
      });
    }
    const userId = req.user?.id || 'guest';

    if (String(paymentMethod).toLowerCase() === 'cod' && !(await isCodEnabled())) {
      return res.status(403).json({ success: false, message: COD_DISABLED_MESSAGE });
    }

    // Validate shipping address
    if (!shippingAddress) {
      return res.status(400).json({
        success: false,
        message: 'Shipping address is required to place an order',
      });
    }

    const requiredFields = ['firstName', 'phone', 'address', 'city', 'state', 'pincode'];
    for (const field of requiredFields) {
      if (!shippingAddress[field] || !String(shippingAddress[field]).trim()) {
        return res.status(400).json({
          success: false,
          message: `Shipping address field "${field}" is required`,
        });
      }
    }
    const addressError = getAddressError(shippingAddress);
    if (addressError) {
      return res.status(400).json({ success: false, message: addressError });
    }

    // Determine cart items (either from active user cart or custom checkout items list)
    let cartItems = [];
    if (customItems && Array.isArray(customItems) && customItems.length > 0) {
      cartItems = customItems;
    } else if (!req.user) {
      cartItems = []; // guests have no saved cart
    } else if (isDbConnected()) {
      const cart = await Cart.findOne({ userId });
      if (cart && cart.items) cartItems = cart.items;
    } else {
      const cart = cartStore.getCart(userId);
      if (cart && cart.items) cartItems = cart.items;
    }

    if (!cartItems || cartItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot place order with an empty cart',
      });
    }

    // Verify stock, availability, and calculate prices strictly from database
    const validatedItems = [];
    for (const item of cartItems) {
      const product = await fetchProduct(item.productId || item._id);
      if (!product) {
        return res.status(404).json({
          success: false,
          message: `Product "${item.name || item.productId}" is not available`,
        });
      }

      if (product.status && product.status !== 'active') {
        return res.status(400).json({
          success: false,
          message: `Product "${product.name}" is currently inactive`,
        });
      }

      const qty = parseInt(item.quantity, 10);
      if (isNaN(qty) || qty <= 0) {
        return res.status(400).json({
          success: false,
          message: `Invalid quantity for product "${product.name}"`,
        });
      }

      const selectedVariant = resolveOrderVariant(product, item.variant, item.variantId);
      const variantLabel = selectedVariant
        ? String(selectedVariant.size).trim()
        : String(item.variant || '').trim();
      const resolvedVariantId = selectedVariant
        ? String(selectedVariant.id || variantLabel)
        : String(item.variantId || '');
      const availableStock = selectedVariant
        ? Number(selectedVariant.stock ?? 0)
        : Number(product.stock ?? 0);

      if (availableStock < qty) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for "${product.name}${variantLabel ? ` (${variantLabel})` : ''}". Available: ${availableStock}, requested: ${qty}`,
        });
      }

      const unitPrice = selectedVariant
        ? Number(selectedVariant.price)
        : (product.discountPrice ? product.discountPrice : product.price);
      validatedItems.push({
        productId: product._id,
        name: product.name,
        sku: (selectedVariant && selectedVariant.sku) || product.sku || '',
        variant: variantLabel,
        variantId: resolvedVariantId,
        image:
          (selectedVariant && selectedVariant.image) ||
          item.image ||
          (product.images && product.images[0]) ||
          '',
        price: unitPrice,
        quantity: qty,
        subtotal: Math.round(unitPrice * qty * 100) / 100,
        productRef: product,
      });
    }

    const pricing = calculateOrderPricing(validatedItems, req.body?.shippingAddress);

    // Generate unique Order ID
    const uniqueOrderId = `LIL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const normalizedPaymentMethod = paymentMethod.toLowerCase() === 'cod' ? 'cod' : 'online';
    const isCod = normalizedPaymentMethod === 'cod';

    const orderPayload = {
      orderId: uniqueOrderId,
      userId,
      items: validatedItems.map(({ productRef, ...rest }) => rest),
      shippingAddress: {
        firstName: shippingAddress.firstName.trim(),
        lastName: (shippingAddress.lastName || '').trim(),
        email: (shippingAddress.email || req.user?.email || '').trim().toLowerCase(),
        phone: shippingAddress.phone.trim(),
        address: shippingAddress.address.trim(),
        apartment: (shippingAddress.apartment || '').trim(),
        postOffice: String(shippingAddress.postOffice).trim(),
        district: String(shippingAddress.district).trim(),
        city: shippingAddress.city.trim(),
        state: shippingAddress.state.trim(),
        pincode: shippingAddress.pincode.trim(),
        country: shippingAddress.country || 'India',
      },
      pricing,
      paymentMethod: normalizedPaymentMethod,
      paymentStatus: isCod ? 'Pending' : 'Pending', // Pending until COD delivery or online gateway verification
      orderStatus: isCod ? 'Confirmed' : 'Pending', // COD orders are immediately Confirmed, Online requires payment
    };

    if (isDbConnected()) {
      // Create Mongoose Order
      const newOrder = await createOrderWithNextId(orderPayload);

      // Order confirmation messages, in the background. For online orders: once paid.
      if (isCod) notifyOrderConfirmed(newOrder);

      // If COD order, reduce stock immediately and clear user cart
      if (isCod) {
        for (const item of validatedItems) {
          await adjustItemStock(item, -item.quantity);
        }
        await Cart.findOneAndUpdate({ userId }, { $set: { items: [], totalQuantity: 0, totalAmount: 0 } });
      }

      return res.status(201).json({
        success: true,
        message: isCod ? 'Order placed successfully (Cash on Delivery)' : 'Order initiated. Awaiting payment.',
        order: newOrder,
      });
    }

    // Memory store mode
    const createdOrder = orderStore.createOrder(orderPayload);

    // If COD, adjust stock in productStore and clear user cart
    if (isCod) {
      for (const item of validatedItems) {
        await productStore.adjustVariantOrProductStock(item.productId, item.variant || item.variantId, -item.quantity);
      }
      cartStore.clearCart(userId);
    }

    return res.status(201).json({
      success: true,
      message: isCod ? 'Order placed successfully (Cash on Delivery)' : 'Order initiated. Awaiting payment.',
      order: createdOrder,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Get logged in user's orders
 * @route   GET /api/orders
 * @access  Private
 */
export async function getUserOrders(req, res, next) {
  try {
    const userId = req.user.id;
    const userEmail = (req.user.email || '').trim().toLowerCase();

    if (isDbConnected()) {
      const query = {
        ...EXCLUDE_UNPAID_ONLINE,
        $or: [
          { userId },
          ...(userEmail ? [{ 'shippingAddress.email': userEmail }] : []),
        ],
      };
      const orders = await Order.find(query).sort({ createdAt: -1 });
      return res.status(200).json({
        success: true,
        count: orders.length,
        orders,
      });
    }

    const orders = orderStore.getUserOrders(userId, userEmail);
    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Get order details by orderId (restricted to owner or admin)
 * @route   GET /api/orders/:orderId
 * @access  Private
 */
export async function getOrderById(req, res, next) {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    const isAdmin = req.user.role === 'admin';

    let order = null;
    if (isDbConnected()) {
      if (mongoose.isValidObjectId(orderId)) {
        order = await Order.findById(orderId);
      }
      if (!order) {
        order = await Order.findOne({ orderId });
      }
    } else {
      order = orderStore.getOrder(orderId);
    }

    if (!order) {
      return res.status(404).json({
        success: false,
        message: `Order not found with ID ${orderId}`,
      });
    }

    // Ensure user is authorized to view this order
    const userEmail = (req.user.email || '').trim().toLowerCase();
    const orderEmail = (order.shippingAddress?.email || order.customer?.emailOrPhone || '').trim().toLowerCase();
    const isOwner = String(order.userId) === String(userId) || (userEmail && orderEmail === userEmail);

    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to view this order',
      });
    }

    return res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Cancel an eligible order
 * @route   PATCH /api/orders/:orderId/cancel
 * @access  Private
 */
export async function cancelOrder(req, res, next) {
  try {
    const { orderId } = req.params;
    const { reason = 'Cancelled by customer' } = req.body;
    const userId = req.user.id;
    const isAdmin = req.user.role === 'admin';

    let order = null;
    if (isDbConnected()) {
      if (mongoose.isValidObjectId(orderId)) {
        order = await Order.findById(orderId);
      }
      if (!order) {
        order = await Order.findOne({ orderId });
      }
    } else {
      order = orderStore.getOrder(orderId);
    }

    if (!order) {
      return res.status(404).json({
        success: false,
        message: `Order not found with ID ${orderId}`,
      });
    }

    // Ensure user is authorized
    const userEmail = (req.user.email || '').trim().toLowerCase();
    const orderEmail = (order.shippingAddress?.email || order.customer?.emailOrPhone || '').trim().toLowerCase();
    const isOwner = String(order.userId) === String(userId) || (userEmail && orderEmail === userEmail);

    if (!isAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to cancel this order',
      });
    }

    // Only allow cancellation if order status is 'Pending' or 'Confirmed'
    const nonCancellable = ['Shipped', 'Delivered', 'Cancelled'];
    if (nonCancellable.includes(order.orderStatus)) {
      return res.status(400).json({
        success: false,
        message: `Order cannot be cancelled because it is already ${order.orderStatus}`,
      });
    }

    if (isDbConnected()) {
      order.orderStatus = 'Cancelled';
      order.cancellationReason = reason;
      order.cancelledAt = new Date();
      await order.save();

      // Restore stock (only if it was deducted)
      if (stockWasDeducted(order)) {
        for (const item of order.items) {
          await adjustItemStock(item, item.quantity);
        }
      }

      return res.status(200).json({
        success: true,
        message: 'Order cancelled successfully',
        order,
      });
    }

    // Memory Store Mode
    const updated = orderStore.updateOrderStatus(order.orderId, 'Cancelled', reason);

    // Restore stock (only if it was deducted)
    if (stockWasDeducted(order)) {
      for (const item of order.items) {
        await productStore.adjustVariantOrProductStock(item.productId, item.variant || item.variantId, item.quantity);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Order cancelled successfully',
      order: updated,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Admin: View all orders across all customers
 * @route   GET /api/orders/admin/all
 * @access  Private / Admin
 */
export async function getAllOrdersAdmin(req, res, next) {
  try {
    if (isDbConnected()) {
      const [orders, confirmations] = await Promise.all([
        Order.find(EXCLUDE_UNPAID_ONLINE).sort({ createdAt: -1 }),
        OrderNotification.find({ channel: 'urbanchat' })
          .select('orderId status attempts sentAt lastError response updatedAt')
          .lean(),
      ]);
      const confirmationByOrder = new Map(confirmations.map((c) => [c.orderId, c]));
      return res.status(200).json({
        success: true,
        count: orders.length,
        // The customer's WhatsApp confirmation; null when none was started for the order
        orders: orders.map((order) => ({
          ...order.toJSON(),
          whatsappConfirmation: confirmationByOrder.get(order.orderId) || null,
        })),
      });
    }

    const orders = orderStore.getAllOrders();
    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Admin: Update order status (Pending, Confirmed, Processing, Shipped, Delivered, Cancelled)
 * @route   PATCH /api/orders/admin/:orderId/status
 * @access  Private / Admin
 */
export async function updateOrderStatusAdmin(req, res, next) {
  try {
    const { orderId } = req.params;
    const { status, reason, shipment } = req.body;

    const validStatuses = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Valid values: ${validStatuses.join(', ')}`,
      });
    }

    if (isDbConnected()) {
      let order = null;
      if (mongoose.isValidObjectId(orderId)) {
        order = await Order.findById(orderId);
      }
      if (!order) {
        order = await Order.findOne({ orderId });
      }

      if (!order) {
        return res.status(404).json({
          success: false,
          message: `Order not found with ID ${orderId}`,
        });
      }

      if (status === 'Shipped') {
        const { error, value } = readShipment(shipment, order.shipment);
        if (error) return res.status(400).json({ success: false, message: error });
        order.shipment = value;
      }

      const previousStatus = order.orderStatus;
      order.orderStatus = status;
      if (status === 'Cancelled') {
        order.cancelledAt = new Date();
        if (reason) order.cancellationReason = reason;

        // Restore stock if it was not already cancelled
        if (previousStatus !== 'Cancelled' && stockWasDeducted(order)) {
          for (const item of order.items) {
            await adjustItemStock(item, item.quantity);
          }
        }
      }

      await order.save();

      return res.status(200).json({
        success: true,
        message: `Order status updated to ${status}`,
        order,
      });
    }

    // Memory Store
    const order = orderStore.getOrder(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: `Order not found with ID ${orderId}`,
      });
    }

    if (status === 'Shipped') {
      const { error, value } = readShipment(shipment, order.shipment);
      if (error) return res.status(400).json({ success: false, message: error });
      order.shipment = value;
    }

    const previousStatus = order.orderStatus;
    const updated = orderStore.updateOrderStatus(orderId, status, reason);

    if (status === 'Cancelled' && previousStatus !== 'Cancelled' && stockWasDeducted(order)) {
      for (const item of order.items) {
        await productStore.adjustVariantOrProductStock(item.productId, item.variant || item.variantId, item.quantity);
      }
    }

    return res.status(200).json({
      success: true,
      message: `Order status updated to ${status}`,
      order: updated,
    });
  } catch (error) {
    next(error);
  }
}

