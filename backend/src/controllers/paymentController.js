import crypto from 'crypto';
import mongoose from 'mongoose';
import { razorpayInstance, RAZORPAY_CONFIG } from '../config/razorpay.js';
import { orderStore } from '../models/OrderStore.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Cart } from '../models/Cart.js';
import { productStore } from '../models/ProductStore.js';
import { cartStore } from '../models/CartStore.js';
import { notifyOrderConfirmed } from '../services/orderNotifications.js';

const isDbConnected = () => mongoose.connection.readyState === 1;

/**
 * Helper to fetch a product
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
function resolvePaymentVariant(product, variantInput, variantIdInput) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  if (variants.length === 0) return null;

  const targetVar = String(variantInput || '').trim().toLowerCase();
  const targetId = String(variantIdInput || '').trim().toLowerCase();

  if (targetVar || targetId) {
    const matched = variants.find(
      (v) =>
        (targetVar && String(v.size || '').trim().toLowerCase() === targetVar) ||
        (targetId && String(v.id || v._id || '').trim().toLowerCase() === targetId)
    );
    if (matched) return matched;
  }

  return variants[0];
}

async function adjustMongooseProductStock(productId, variantLabelOrId, deltaQty) {
  let prod = null;
  if (mongoose.isValidObjectId(productId)) {
    prod = await Product.findById(productId);
  }
  if (!prod) {
    prod = await Product.findOne({ slug: String(productId).toLowerCase() });
  }
  if (!prod) return;

  if (variantLabelOrId && Array.isArray(prod.variants) && prod.variants.length > 0) {
    const cleanTarget = String(variantLabelOrId).trim().toLowerCase();
    const vIdx = prod.variants.findIndex(
      (v) =>
        String(v.size || '').trim().toLowerCase() === cleanTarget ||
        String(v.id || '').trim().toLowerCase() === cleanTarget
    );
    if (vIdx > -1) {
      prod.variants[vIdx].stock = Math.max(0, Number(prod.variants[vIdx].stock || 0) + deltaQty);
      prod.stock = prod.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
      await prod.save();
      return;
    }
  }

  prod.stock = Math.max(0, Number(prod.stock || 0) + deltaQty);
  await prod.save();
}

/**
 * Mark the MongoDB order linked to a Razorpay order as paid, exactly once.
 * The conditional update is atomic, so when the browser verification and the
 * webhook arrive together, stock is reduced and the cart cleared only once.
 * Returns { order, newlyCompleted }; order is null when no linked order exists.
 */
async function completeLinkedOrderInDb(rzpOrderId, paymentId, signature) {
  const set = {
    paymentStatus: 'Completed',
    orderStatus: 'Confirmed',
    'paymentDetails.razorpayPaymentId': paymentId,
    'paymentDetails.paidAt': new Date(),
  };
  if (signature) set['paymentDetails.razorpaySignature'] = signature;

  const completed = await Order.findOneAndUpdate(
    { 'paymentDetails.razorpayOrderId': rzpOrderId, paymentStatus: { $ne: 'Completed' } },
    { $set: set },
    { returnDocument: 'after' }
  );

  if (completed) {
    notifyOrderConfirmed(completed); // background owner alert; never throws
    for (const item of completed.items) {
      await adjustMongooseProductStock(item.productId, item.variant || item.variantId, -item.quantity);
    }
    await Cart.findOneAndUpdate(
      { userId: completed.userId },
      { $set: { items: [], totalQuantity: 0, totalAmount: 0 } }
    );
    return { order: completed, newlyCompleted: true };
  }

  const existing = await Order.findOne({ 'paymentDetails.razorpayOrderId': rzpOrderId });
  return { order: existing, newlyCompleted: false };
}

/**
 * 1. Create Razorpay Payment Order
 * POST /api/payment/create-order
 * Body: { orderId } OR { items, shippingAddress, billingAddress, customer }
 */
export async function createPaymentOrder(req, res) {
  try {
    const userId = req.user?.id || 'guest';
    const { orderId, items, shippingAddress, billingAddress, customer } = req.body;

    let targetOrder = null;
    let finalAmount = 0;
    let calculatedItems = [];
    let subtotal = 0;
    let shipping = 0;

    // Case A: Create Razorpay session for an existing created Order (e.g. from /api/orders)
    if (orderId) {
      if (isDbConnected()) {
        if (mongoose.isValidObjectId(orderId)) {
          targetOrder = await Order.findById(orderId);
        }
        if (!targetOrder) {
          targetOrder = await Order.findOne({ orderId });
        }
      } else {
        targetOrder = orderStore.getOrder(orderId);
      }

      if (!targetOrder) {
        return res.status(404).json({
          success: false,
          message: `Order not found with ID ${orderId}`,
        });
      }

      if (targetOrder.paymentStatus === 'Completed') {
        return res.status(400).json({
          success: false,
          message: 'This order has already been paid and completed.',
        });
      }

      finalAmount = targetOrder.pricing.grandTotal;
      calculatedItems = targetOrder.items;
    } else {
      // Case B: Create Razorpay session directly from checkout items/cart
      let rawItems = items;
      if (!rawItems || rawItems.length === 0) {
        if (isDbConnected()) {
          const cart = await Cart.findOne({ userId });
          if (cart) rawItems = cart.items;
        } else {
          const cart = cartStore.getCart(userId);
          if (cart) rawItems = cart.items;
        }
      }

      if (!rawItems || rawItems.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot create payment order with empty items',
        });
      }

      // Verify each product and validate price from trusted database
      for (const item of rawItems) {
        const product = await fetchProduct(item.productId || item._id);
        if (!product) {
          return res.status(404).json({
            success: false,
            message: `Product "${item.name || item.productId}" is not available`,
          });
        }

        const selectedVariant = resolvePaymentVariant(product, item.variant, item.variantId);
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
            message: `Product "${product.name}${variantLabel ? ` (${variantLabel})` : ''}" only has ${availableStock} units in stock.`,
          });
        }

        const price = selectedVariant
          ? Number(selectedVariant.price)
          : (product.discountPrice ? product.discountPrice : product.price);
        calculatedItems.push({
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
          price,
          quantity: item.quantity,
          subtotal: Math.round(price * item.quantity * 100) / 100,
        });
      }

      subtotal = Math.round(
        calculatedItems.reduce((acc, it) => acc + it.price * it.quantity, 0) * 100
      ) / 100;
      const state = String(shippingAddress?.state || '').trim().toLowerCase();
      shipping = state === 'kerala' ? 40 : 50;
      finalAmount = Math.round((subtotal + shipping) * 100) / 100;
    }

    if (!finalAmount || finalAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment amount calculated for order',
      });
    }

    const amountInPaise = Math.round(finalAmount * 100);
    const receiptId = `rcpt_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;

    let rzpOrder;
    try {
      rzpOrder = await razorpayInstance.orders.create({
        amount: amountInPaise,
        currency: 'INR',
        receipt: receiptId,
        notes: {
          customer_email: customer?.emailOrPhone || customer?.email || req.user?.email || '',
          order_id: targetOrder?.orderId || '',
        },
      });
    } catch (rzpErr) {
      if (process.env.NODE_ENV === 'production') {
        console.error('[Razorpay Error] Failed to create order in production:', rzpErr);
        return res.status(502).json({
          success: false,
          message: 'Payment gateway communication failed. Please try again or contact support.',
          error: rzpErr.error?.description || rzpErr.message || 'Gateway error',
        });
      }

      console.warn('Razorpay API direct call offline fallback (development only):', rzpErr.message);
      rzpOrder = {
        id: `order_${crypto.randomBytes(10).toString('hex')}`,
        entity: 'order',
        amount: amountInPaise,
        amount_paid: 0,
        amount_due: amountInPaise,
        currency: 'INR',
        receipt: receiptId,
        status: 'created',
        created_at: Math.floor(Date.now() / 1000),
      };
    }

    // Save a Pending order in MongoDB linked to this Razorpay order, so that a
    // captured payment can still be confirmed by the webhook if the customer's
    // browser never returns, and survives app restarts. Stock is not reduced
    // until the payment is confirmed. If this fails, checkout continues and the
    // order is created on verification as before.
    if (!targetOrder && isDbConnected()) {
      try {
        const addr = shippingAddress || {};
        const str = (v) => String(v ?? '').trim();
        targetOrder = await Order.create({
          orderId: `LIL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
          userId,
          items: calculatedItems,
          shippingAddress: {
            firstName: str(addr.firstName),
            lastName: str(addr.lastName),
            email: str(addr.email || customer?.email || req.user?.email).toLowerCase(),
            phone: str(addr.phone),
            address: str(addr.address),
            apartment: str(addr.apartment),
            city: str(addr.city),
            state: str(addr.state),
            pincode: str(addr.pincode),
            country: str(addr.country) || 'India',
          },
          pricing: { subtotal, shippingCharge: shipping, discountAmount: 0, grandTotal: finalAmount },
          paymentMethod: 'razorpay',
          paymentStatus: 'Pending',
          orderStatus: 'Pending',
          paymentDetails: { razorpayOrderId: rzpOrder.id },
        });
      } catch (pendingErr) {
        console.warn('[Payment] Could not save pending order; it will be created on verification:', pendingErr.message);
        targetOrder = null;
      }
    }

    // Save session in orderStore for signature & amount verification
    orderStore.createRazorpayOrderSession(rzpOrder.id, {
      amount: finalAmount,
      amountInPaise,
      currency: 'INR',
      receipt: receiptId,
      items: calculatedItems,
      customer: customer || (shippingAddress ? { email: shippingAddress.email, phone: shippingAddress.phone } : {}),
      shippingAddress,
      billingAddress,
      orderId: targetOrder?.orderId || null,
      userId,
    });

    // If an existing order was passed in (Case A), attach razorpayOrderId
    if (targetOrder && orderId) {
      if (isDbConnected()) {
        targetOrder.paymentDetails.razorpayOrderId = rzpOrder.id;
        await targetOrder.save();
      } else {
        targetOrder.paymentDetails = targetOrder.paymentDetails || {};
        targetOrder.paymentDetails.razorpayOrderId = rzpOrder.id;
      }
    }

    return res.status(200).json({
      success: true,
      keyId: RAZORPAY_CONFIG.keyId,
      order: rzpOrder,
      associatedOrderId: targetOrder?.orderId || null,
    });
  } catch (error) {
    console.error('Error creating payment order:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to create payment order',
      error: error.message,
    });
  }
}

/**
 * 2. Cryptographic Payment Verification (HMAC SHA256)
 * POST /api/payment/verify-payment
 * Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderDetails, orderId }
 */
export async function verifyPayment(req, res) {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderDetails,
      orderId,
    } = req.body;
    const userId = req.user?.id || 'guest';

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing mandatory payment verification parameters (razorpay_order_id, razorpay_payment_id, razorpay_signature)',
      });
    }

    // A. Prevent Duplicate Payments / Replay Attacks
    if (orderStore.isPaymentProcessed(razorpay_payment_id)) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate payment detected. This transaction has already been verified and processed.',
      });
    }

    // B. Cryptographic HMAC SHA256 Signature Verification
    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_CONFIG.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification failed: Invalid cryptographic signature! Transaction cannot be trusted.',
      });
    }

    // C. Mark payment as processed to permanently prevent replay
    orderStore.markPaymentProcessed(razorpay_payment_id);

    // D. Fetch Razorpay Session
    const session = orderStore.getRazorpayOrderSession(razorpay_order_id);

    // Check if matching Order already exists
    const targetOrderId = orderId || session?.orderId;
    let existingOrder = null;

    if (isDbConnected()) {
      // Look up only by the signed Razorpay order id. This finds the Pending order
      // saved at create-order even after an app restart, and a client-supplied
      // orderId can never redirect a payment to a different order.
      existingOrder = await Order.findOne({ 'paymentDetails.razorpayOrderId': razorpay_order_id });
    } else if (targetOrderId) {
      existingOrder = orderStore.getOrder(targetOrderId);
    }

    let completedOrder = null;

    if (existingOrder) {
      // Validate currency and amount against original order
      if (session && Math.abs(session.amount - existingOrder.pricing.grandTotal) > 0.01) {
        return res.status(400).json({
          success: false,
          message: 'Payment amount mismatch detected. Transaction flagged.',
        });
      }

      if (isDbConnected()) {
        // Atomic: if the webhook already completed this order, stock is not reduced twice
        const { order } = await completeLinkedOrderInDb(
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature
        );
        existingOrder = order || existingOrder;
      } else {
        existingOrder.paymentStatus = 'Completed';
        existingOrder.orderStatus = 'Confirmed';
        existingOrder.paymentDetails = {
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          paidAt: new Date(),
        };

        // Memory store update
        for (const item of existingOrder.items) {
          await productStore.adjustVariantOrProductStock(item.productId, item.variant || item.variantId, -item.quantity);
        }
        cartStore.clearCart(existingOrder.userId);
      }

      completedOrder = existingOrder;
    } else {
      // Generate new Order for this verified transaction
      const finalItems = session ? session.items : orderDetails?.items || [];
      const finalShipping = session?.shippingAddress || orderDetails?.shippingAddress || {
        firstName: 'Customer',
        phone: session?.customer?.phone || '9876543210',
        email: session?.customer?.email || 'customer@leafinlifehealthcare.com',
        address: 'Direct Checkout Address',
        city: 'Kochi',
        state: 'Kerala',
        pincode: '682001',
      };
      const finalAmount = session ? session.amount : orderDetails?.pricing?.grandTotal || 0;

      const subtotal = Math.round(
        finalItems.reduce((acc, it) => acc + (it.price || 0) * (it.quantity || 1), 0) * 100
      ) / 100;
      const shippingState = String(finalShipping?.state || '').trim().toLowerCase();
      const shippingCharge = shippingState === 'kerala' ? 40 : 50;

      const newOrderPayload = {
        orderId: `LIL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
        userId: session?.userId || userId,
        items: finalItems,
        shippingAddress: finalShipping,
        pricing: {
          subtotal,
          shippingCharge,
          discountAmount: 0,
          grandTotal: finalAmount,
        },
        paymentMethod: 'razorpay',
        paymentStatus: 'Completed',
        paymentDetails: {
          razorpayOrderId: razorpay_order_id,
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          paidAt: new Date(),
        },
        orderStatus: 'Confirmed',
      };

      if (isDbConnected()) {
        completedOrder = await Order.create(newOrderPayload);
        notifyOrderConfirmed(completedOrder); // background owner alert; never throws

        // Reduce stock
        for (const item of finalItems) {
          await adjustMongooseProductStock(item.productId, item.variant || item.variantId, -item.quantity);
        }

        // Clear cart
        await Cart.findOneAndUpdate(
          { userId: newOrderPayload.userId },
          { $set: { items: [], totalQuantity: 0, totalAmount: 0 } }
        );
      } else {
        completedOrder = orderStore.createOrder(newOrderPayload);

        for (const item of finalItems) {
          await productStore.adjustVariantOrProductStock(item.productId, item.variant || item.variantId, -item.quantity);
        }
        cartStore.clearCart(newOrderPayload.userId);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Payment verified successfully and order confirmed.',
      order: completedOrder,
    });
  } catch (error) {
    console.error('Error verifying payment:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Payment verification encountered an internal error',
    });
  }
}

/**
 * 3. Razorpay Webhook Handler
 * POST /api/payment/webhook
 * Headers: x-razorpay-signature
 * Body: Raw JSON webhook payload
 */
export async function handleWebhook(req, res) {
  try {
    const signature = req.headers['x-razorpay-signature'];

    if (!signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing x-razorpay-signature header',
      });
    }

    // Raw body verification
    const rawBody = req.rawBody || JSON.stringify(req.body);
    const expectedSignature = crypto
      .createHmac('sha256', RAZORPAY_CONFIG.webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (signature !== expectedSignature) {
      console.warn('[Razorpay Webhook] Invalid webhook signature detected!');
      return res.status(400).json({
        success: false,
        message: 'Invalid webhook signature',
      });
    }

    const event = req.body.event;
    const payload = req.body.payload;

    console.log(`[Razorpay Webhook Received] Event: ${event}`);

    // Prevent duplicate webhook execution
    const eventId = req.headers['x-razorpay-event-id'] || payload?.payment?.entity?.id;
    if (eventId && orderStore.isPaymentProcessed(`webhook_${eventId}`)) {
      return res.status(200).json({ success: true, message: 'Webhook event already processed' });
    }
    if (eventId) {
      orderStore.markPaymentProcessed(`webhook_${eventId}`);
    }

    // Handle payment.captured
    if (event === 'payment.captured') {
      const payment = payload.payment.entity;
      const rzpOrderId = payment.order_id;
      const paymentId = payment.id;

      // Update matching order in DB or Store
      if (isDbConnected()) {
        const order = await Order.findOne({ 'paymentDetails.razorpayOrderId': rzpOrderId });
        if (!order) {
          console.warn(`[Razorpay Webhook] No order linked to Razorpay order ${rzpOrderId}`);
        } else if (Math.round(Number(order.pricing?.grandTotal || 0) * 100) !== Number(payment.amount)) {
          console.warn(`[Razorpay Webhook] Amount mismatch for ${order.orderId}; not marking as paid`);
        } else {
          // Atomic: safe if the browser verification completes the same order concurrently
          await completeLinkedOrderInDb(rzpOrderId, paymentId, '');
        }
      } else {
        const allOrders = orderStore.getAllOrders();
        const order = allOrders.find(
          (o) => o.paymentDetails?.razorpayOrderId === rzpOrderId
        );
        if (order && order.paymentStatus !== 'Completed') {
          order.paymentStatus = 'Completed';
          order.orderStatus = 'Confirmed';
          order.paymentDetails.razorpayPaymentId = paymentId;
          order.paymentDetails.paidAt = new Date();
          for (const item of order.items) {
            await productStore.adjustVariantOrProductStock(item.productId, item.variant || item.variantId, -item.quantity);
          }
          cartStore.clearCart(order.userId);
        }
      }
    } else if (event === 'payment.failed') {
      const payment = payload.payment.entity;
      const rzpOrderId = payment.order_id;

      if (isDbConnected()) {
        const order = await Order.findOne({ 'paymentDetails.razorpayOrderId': rzpOrderId });
        if (order && order.paymentStatus !== 'Completed') {
          order.paymentStatus = 'Failed';
          await order.save();
        }
      } else {
        const allOrders = orderStore.getAllOrders();
        const order = allOrders.find(
          (o) => o.paymentDetails?.razorpayOrderId === rzpOrderId
        );
        if (order && order.paymentStatus !== 'Completed') {
          order.paymentStatus = 'Failed';
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: `Webhook processed for event: ${event}`,
    });
  } catch (error) {
    console.error('Webhook error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * 4. Payment Failure Notification
 * POST /api/payment/failure
 */
export async function handlePaymentFailure(req, res) {
  try {
    const { razorpay_order_id, error, orderId } = req.body;
    console.warn(`[Payment Gateway Alert] Payment failed for Razorpay Order ${razorpay_order_id}:`, error);

    const targetOrderId = orderId;
    if (targetOrderId) {
      if (isDbConnected()) {
        await Order.findOneAndUpdate(
          { orderId: targetOrderId },
          { $set: { paymentStatus: 'Failed' } }
        );
      } else {
        const ord = orderStore.getOrder(targetOrderId);
        if (ord) ord.paymentStatus = 'Failed';
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Payment failure recorded. Cart and order state safely preserved.',
      error: error || 'Payment was cancelled or rejected by the issuing bank.',
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * 5. COD Order placement
 * POST /api/payment/cod-order
 */
export async function createCodOrder(req, res) {
  try {
    const { items, customer, shippingAddress, billingAddress, pricing } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Cannot place order with empty items' });
    }

    const orderId = `LIL-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newOrder = {
      orderId,
      date: new Date().toISOString(),
      customer,
      shippingAddress,
      billingAddress,
      shippingMethod: 'Standard Express Delivery',
      paymentMethod: 'Cash on Delivery (COD)',
      paymentDetails: {
        status: 'PENDING',
      },
      items,
      pricing,
      orderStatus: 'Confirmed',
      paymentStatus: 'Pending',
    };

    orderStore.createOrder(newOrder);

    return res.status(200).json({
      success: true,
      message: 'COD Order placed successfully.',
      order: newOrder,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * 6. Get orders inquiry
 * GET /api/payment/orders
 */
export async function getOrders(req, res) {
  try {
    const { email } = req.query;
    let list = orderStore.getAllOrders();

    if (email) {
      const cleanEmail = email.trim().toLowerCase();
      list = list.filter((ord) => {
        const ordEmail = ord.customer?.emailOrPhone?.trim()?.toLowerCase() || ord.shippingAddress?.email?.trim()?.toLowerCase() || '';
        return ordEmail === cleanEmail;
      });
    }

    return res.status(200).json({
      success: true,
      orders: list,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}

/**
 * 7. Get single order inquiry
 * GET /api/payment/orders/:orderId
 */
export async function getOrderById(req, res) {
  try {
    const { orderId } = req.params;
    const order = orderStore.getOrder(orderId);

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    return res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
}
