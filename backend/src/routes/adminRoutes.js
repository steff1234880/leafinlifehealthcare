import express from 'express';
import {
  getCustomers,
  getCustomerById,
  updateCustomerStatus,
} from '../controllers/customerController.js';
import {
  getDashboardStats,
  getSalesReport,
} from '../controllers/dashboardController.js';
import { getCodStatus, updateCodStatus } from '../controllers/codSettingController.js';
import { adminBlogRoutes } from './blogRoutes.js';
import { adminEnquiryRoutes } from './contactRoutes.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Guard all admin routes with JWT authentication and admin role verification
router.use(requireAuth, requireAdmin);

// Dashboard routes
router.get('/dashboard/stats', getDashboardStats);
router.get('/dashboard/sales-report', getSalesReport);

// Customer management routes
router.get('/customers', getCustomers);
router.get('/customers/:id', getCustomerById);
router.patch('/customers/:id/status', updateCustomerStatus);

// Cash on Delivery setting
router.get('/settings/cod', getCodStatus);
router.put('/settings/cod', updateCodStatus);

// Blog management
router.use('/blogs', adminBlogRoutes);

// Customer enquiries from the Contact Us page
router.use('/enquiries', adminEnquiryRoutes);

export default router;

