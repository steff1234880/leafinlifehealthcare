import mongoose from 'mongoose';
import { Cart } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { cartStore } from '../models/CartStore.js';
import { productStore } from '../models/ProductStore.js';

const isDbConnected = () => mongoose.connection.readyState === 1;

/**
 * Helper to fetch a product reliably from DB or productStore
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
function resolveVariant(product, variantInput, variantIdInput) {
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

function matchesCartEntry(item, productId, variantLabel = '') {
  const sameProduct = String(item.productId) === String(productId);
  const cleanItemVar = String(item.variant || '').trim().toLowerCase();
  const cleanTargetVar = String(variantLabel || '').trim().toLowerCase();
  return sameProduct && cleanItemVar === cleanTargetVar;
}

/**
 * @desc    Get current user's shopping cart
 * @route   GET /api/cart
 * @access  Private
 */
export async function getCart(req, res, next) {
  try {
    const userId = req.user.id;

    if (isDbConnected()) {
      let cart = await Cart.findOne({ userId });

      if (!cart) {
        cart = await Cart.create({
          userId,
          items: [],
          totalQuantity: 0,
          totalAmount: 0,
        });
      }

      return res.status(200).json({
        success: true,
        cart,
      });
    }

    const cart = cartStore.getCart(userId);
    return res.status(200).json({
      success: true,
      cart,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Add product to user's cart
 * @route   POST /api/cart
 * @access  Private
 */
export async function addToCart(req, res, next) {
  try {
    const userId = req.user.id;
    const { productId, quantity = 1, variant, variantId } = req.body;

    if (!productId) {
      return res.status(400).json({
        success: false,
        message: 'Product ID is required',
      });
    }

    const parsedQty = parseInt(quantity, 10);
    if (isNaN(parsedQty) || parsedQty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Quantity must be a positive integer',
      });
    }

    // 1. Verify product existence & availability from trusted database
    const product = await fetchProduct(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found',
      });
    }

    if (product.status && product.status !== 'active') {
      return res.status(400).json({
        success: false,
        message: `Product "${product.name}" is currently not available for purchase`,
      });
    }

    // 2. Variant & Stock checks
    const selectedVariant = resolveVariant(product, variant, variantId);
    const variantLabel = selectedVariant
      ? String(selectedVariant.size).trim()
      : String(variant || '').trim();
    const resolvedVariantId = selectedVariant
      ? String(selectedVariant.id || variantLabel)
      : String(variantId || '');
    const availableStock = selectedVariant
      ? Number(selectedVariant.stock ?? 0)
      : Number(product.stock ?? 0);

    if (availableStock <= 0) {
      return res.status(400).json({
        success: false,
        message: `Product "${product.name}${variantLabel ? ` (${variantLabel})` : ''}" is out of stock`,
      });
    }

    // 3. Database Mode (MongoDB connected)
    if (isDbConnected()) {
      let cart = await Cart.findOne({ userId });
      if (!cart) {
        cart = new Cart({ userId, items: [] });
      }

      const existingItemIndex = cart.items.findIndex((item) =>
        matchesCartEntry(item, product._id, variantLabel)
      );

      const effectivePrice = selectedVariant
        ? Number(selectedVariant.price)
        : (product.discountPrice ? product.discountPrice : product.price);
      const productImage =
        (selectedVariant && selectedVariant.image) ||
        (product.images && product.images.length > 0 ? product.images[0] : product.image) ||
        '';

      if (existingItemIndex > -1) {
        const newTotalQty = cart.items[existingItemIndex].quantity + parsedQty;
        if (newTotalQty > availableStock) {
          return res.status(400).json({
            success: false,
            message: `Requested total quantity (${newTotalQty}) exceeds available stock (${availableStock}) for "${product.name}${variantLabel ? ` (${variantLabel})` : ''}"`,
          });
        }
        cart.items[existingItemIndex].quantity = newTotalQty;
        cart.items[existingItemIndex].price = effectivePrice;
        cart.items[existingItemIndex].variant = variantLabel;
        cart.items[existingItemIndex].variantId = resolvedVariantId;
        cart.items[existingItemIndex].subtotal =
          Math.round(effectivePrice * newTotalQty * 100) / 100;
      } else {
        if (parsedQty > availableStock) {
          return res.status(400).json({
            success: false,
            message: `Requested quantity (${parsedQty}) exceeds available stock (${availableStock}) for "${product.name}${variantLabel ? ` (${variantLabel})` : ''}"`,
          });
        }
        cart.items.push({
          productId: product._id,
          name: product.name,
          image: productImage,
          price: effectivePrice,
          variant: variantLabel,
          variantId: resolvedVariantId,
          quantity: parsedQty,
          subtotal: Math.round(effectivePrice * parsedQty * 100) / 100,
        });
      }

      cart.recalculateTotals();
      await cart.save();

      return res.status(200).json({
        success: true,
        message: `Added "${product.name}${variantLabel ? ` (${variantLabel})` : ''}" to cart`,
        cart,
      });
    }

    // 4. Memory Store Fallback
    const updatedCart = cartStore.addItem(
      userId,
      product,
      parsedQty,
      selectedVariant || (variantLabel ? { id: resolvedVariantId, size: variantLabel, price: product.discountPrice || product.price, stock: availableStock } : null)
    );
    return res.status(200).json({
      success: true,
      message: `Added "${product.name}${variantLabel ? ` (${variantLabel})` : ''}" to cart`,
      cart: updatedCart,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Update quantity of an item in cart
 * @route   PUT /api/cart/:productId
 * @access  Private
 */
export async function updateCartItem(req, res, next) {
  try {
    const userId = req.user.id;
    const { productId } = req.params;
    const { quantity, variant, variantId } = req.body;

    if (quantity === undefined || isNaN(Number(quantity))) {
      return res.status(400).json({
        success: false,
        message: 'Valid quantity number is required',
      });
    }

    const parsedQty = parseInt(quantity, 10);

    // Verify product exists
    const product = await fetchProduct(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found',
      });
    }

    const hasExplicitVariant = variant !== undefined && String(variant).trim() !== '';
    const selectedVariant =
      hasExplicitVariant || variantId
        ? resolveVariant(product, variant, variantId)
        : Array.isArray(product.variants) && product.variants.length > 0 && variant === undefined
        ? null
        : resolveVariant(product, variant, variantId);

    const variantLabel = selectedVariant
      ? String(selectedVariant.size).trim()
      : String(variant || '').trim();
    const availableStock = selectedVariant
      ? Number(selectedVariant.stock ?? 0)
      : Number(product.stock ?? 0);

    if (parsedQty > 0 && parsedQty > availableStock) {
      return res.status(400).json({
        success: false,
        message: `Requested quantity (${parsedQty}) exceeds available stock (${availableStock}) for "${product.name}${variantLabel ? ` (${variantLabel})` : ''}"`,
      });
    }

    if (isDbConnected()) {
      let cart = await Cart.findOne({ userId });
      if (!cart) {
        return res.status(404).json({
          success: false,
          message: 'Cart not found',
        });
      }

      let itemIndex = cart.items.findIndex((item) =>
        matchesCartEntry(item, product._id, variantLabel)
      );
      if (itemIndex === -1 && !hasExplicitVariant) {
        itemIndex = cart.items.findIndex((item) => String(item.productId) === String(product._id));
      }

      if (itemIndex === -1) {
        return res.status(404).json({
          success: false,
          message: 'Product not found in your cart',
        });
      }

      if (parsedQty <= 0) {
        cart.items.splice(itemIndex, 1);
      } else {
        const matchedEntryVar = resolveVariant(product, cart.items[itemIndex].variant, cart.items[itemIndex].variantId);
        const effectivePrice = matchedEntryVar
          ? Number(matchedEntryVar.price)
          : (product.discountPrice ? product.discountPrice : product.price);
        const maxStock = matchedEntryVar ? Number(matchedEntryVar.stock ?? 0) : Number(product.stock ?? 0);
        if (parsedQty > maxStock) {
          return res.status(400).json({
            success: false,
            message: `Requested quantity (${parsedQty}) exceeds available stock (${maxStock})`,
          });
        }
        cart.items[itemIndex].quantity = parsedQty;
        cart.items[itemIndex].price = effectivePrice;
        cart.items[itemIndex].subtotal = Math.round(effectivePrice * parsedQty * 100) / 100;
      }

      cart.recalculateTotals();
      await cart.save();

      return res.status(200).json({
        success: true,
        message: 'Cart item updated successfully',
        cart,
      });
    }

    const updatedCart = cartStore.updateItemQuantity(userId, product, parsedQty, selectedVariant, variantLabel);
    return res.status(200).json({
      success: true,
      message: 'Cart item updated successfully',
      cart: updatedCart,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Remove an item from cart
 * @route   DELETE /api/cart/:productId
 * @access  Private
 */
export async function removeCartItem(req, res, next) {
  try {
    const userId = req.user.id;
    const { productId } = req.params;
    const variantQuery = req.query.variant !== undefined ? req.query.variant : req.body?.variant;
    const cleanTargetVar = String(variantQuery || '').trim().toLowerCase();
    const hasVariantParam = variantQuery !== undefined;

    if (isDbConnected()) {
      let cart = await Cart.findOne({ userId });
      if (!cart) {
        return res.status(404).json({
          success: false,
          message: 'Cart not found',
        });
      }

      const initialLength = cart.items.length;
      cart.items = cart.items.filter((item) => {
        const sameProd = String(item.productId) === String(productId);
        if (!sameProd) return true;
        if (!hasVariantParam) return false;
        return String(item.variant || '').trim().toLowerCase() !== cleanTargetVar;
      });

      if (cart.items.length === initialLength) {
        return res.status(404).json({
          success: false,
          message: 'Product not found in your cart',
        });
      }

      cart.recalculateTotals();
      await cart.save();

      return res.status(200).json({
        success: true,
        message: 'Product removed from cart',
        cart,
      });
    }

    const updatedCart = cartStore.removeItem(userId, productId, variantQuery || '');
    return res.status(200).json({
      success: true,
      message: 'Product removed from cart',
      cart: updatedCart,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Clear entire cart
 * @route   DELETE /api/cart
 * @access  Private
 */
export async function clearCart(req, res, next) {
  try {
    const userId = req.user.id;

    if (isDbConnected()) {
      let cart = await Cart.findOne({ userId });
      if (!cart) {
        cart = new Cart({ userId, items: [] });
      } else {
        cart.items = [];
        cart.totalQuantity = 0;
        cart.totalAmount = 0;
      }

      await cart.save();

      return res.status(200).json({
        success: true,
        message: 'Cart cleared successfully',
        cart,
      });
    }

    const clearedCart = cartStore.clearCart(userId);
    return res.status(200).json({
      success: true,
      message: 'Cart cleared successfully',
      cart: clearedCart,
    });
  } catch (error) {
    next(error);
  }
}

