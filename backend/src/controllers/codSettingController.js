import mongoose from 'mongoose';
import { StoreSetting } from '../models/StoreSetting.js';

const isDbConnected = () => mongoose.connection.readyState === 1;

export const COD_DISABLED_MESSAGE =
  'Cash on Delivery is currently unavailable. Please choose online payment.';

/** Cash on Delivery is off until an admin switches it on. Read on every use, so changes apply at once. */
export async function isCodEnabled() {
  if (!isDbConnected()) return false;
  const setting = await StoreSetting.findById('cod').lean();
  return setting?.enabled === true;
}

/**
 * @desc    Whether customers can choose Cash on Delivery
 * @route   GET /api/orders/cod-status, GET /api/admin/settings/cod
 * @access  Public
 */
export async function getCodStatus(req, res, next) {
  try {
    const enabled = await isCodEnabled();
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, enabled });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Switch Cash on Delivery on or off
 * @route   PUT /api/admin/settings/cod
 * @access  Private / Admin
 */
export async function updateCodStatus(req, res, next) {
  try {
    const { enabled } = req.body || {};
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'enabled must be true or false' });
    }
    if (!isDbConnected()) {
      return res.status(503).json({ success: false, message: 'Database unavailable. The setting was not saved.' });
    }
    await StoreSetting.updateOne({ _id: 'cod' }, { $set: { enabled } }, { upsert: true });
    return res.status(200).json({ success: true, enabled });
  } catch (error) {
    next(error);
  }
}

/** Blocks a COD-only route while Cash on Delivery is off */
export async function requireCodEnabled(req, res, next) {
  try {
    if (await isCodEnabled()) return next();
    return res.status(403).json({ success: false, message: COD_DISABLED_MESSAGE });
  } catch (error) {
    next(error);
  }
}
