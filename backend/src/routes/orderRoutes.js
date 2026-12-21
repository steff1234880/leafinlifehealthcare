import express from 'express';
import {
  getCheckoutSummary,
  createOrder,
  getUserOrders,
  getOrderById,
  cancelOrder,
  getAllOrdersAdmin,
  updateOrderStatusAdmin,
} from '../controllers/orderController.js';
import { getCodStatus } from '../controllers/codSettingController.js';
import { optionalAuth, requireAuth, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Placing an order: guests can check out too (Cash on Delivery only, see createOrder)
router.post('/', optionalAuth, createOrder);

// Public: whether Cash on Delivery is available at checkout
router.get('/cod-status', getCodStatus);

// All other order routes require authenticated user
router.use(requireAuth);

// Checkout & User Order Routes
router.post('/checkout-summary', getCheckoutSummary);
router.get('/', getUserOrders);
router.get('/:orderId', getOrderById);
router.patch('/:orderId/cancel', cancelOrder);

// Admin Order Management Routes
router.get('/admin/all', requireAdmin, getAllOrdersAdmin);
router.patch('/admin/:orderId/status', requireAdmin, updateOrderStatusAdmin);

export default router;

