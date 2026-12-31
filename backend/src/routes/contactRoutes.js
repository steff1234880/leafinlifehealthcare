import express from 'express';
import {
  createEnquiry,
  getEnquiries,
  getEnquiry,
  getNewEnquiryCount,
  requireEnquiryDatabase,
  updateEnquiryStatus,
} from '../controllers/contactController.js';

/** Public: /api/contact */
const router = express.Router();
router.post('/', createEnquiry);

export default router;

/** Admin: /api/admin/enquiries (login and admin role are checked by adminRoutes) */
export const adminEnquiryRoutes = express.Router();
adminEnquiryRoutes.use(requireEnquiryDatabase);
adminEnquiryRoutes.get('/', getEnquiries);
adminEnquiryRoutes.get('/new-count', getNewEnquiryCount);
adminEnquiryRoutes.get('/:id', getEnquiry);
adminEnquiryRoutes.patch('/:id/status', updateEnquiryStatus);
