import mongoose from 'mongoose';
import validator from 'validator';
import { ContactEnquiry, ENQUIRY_STATUSES } from '../models/ContactEnquiry.js';
import { sendContactEmail } from '../services/contactEmail.js';

const MAX_PER_HOUR = 5; // per email address
const DUPLICATE_WINDOW_MS = 10 * 60_000;
const PAGE_SIZE = 50;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** Returns the cleaned phone number, or '' when it is not valid */
function readPhone(value) {
  const phone = text(value).replace(/[\s()-]/g, '');
  const indian = phone.match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  if (indian) return indian[1];
  return /^\+(?!91)[1-9]\d{7,14}$/.test(phone) ? phone : '';
}

function readEnquiry(body = {}) {
  const enquiry = {
    name: text(body.name).replace(/[\s\p{Cc}]+/gu, ' '),
    email: text(body.email).toLowerCase(),
    phone: readPhone(body.phone),
    // Line breaks and tabs are kept, other control characters are removed
    message: text(text(body.message).replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '')),
  };
  const errors = {};

  if (enquiry.name.length < 2) errors.name = 'Please enter your name.';
  else if (enquiry.name.length > 100) errors.name = 'The name cannot exceed 100 characters.';

  if (!validator.isEmail(enquiry.email)) errors.email = 'Please enter a valid email address.';

  if (!enquiry.phone) errors.phone = 'Please enter a valid 10-digit mobile number.';

  if (enquiry.message.length < 10) errors.message = 'Please enter a message of at least 10 characters.';
  else if (enquiry.message.length > 2000) errors.message = 'The message cannot exceed 2000 characters.';

  return { enquiry, errors };
}

/**
 * @desc    Save a Contact Us enquiry and email it to the store
 * @route   POST /api/contact
 * @access  Public
 */
export async function createEnquiry(req, res, next) {
  try {
    const success = {
      success: true,
      message: 'Thank you for contacting us. We have received your message and will get back to you soon.',
    };

    // Hidden field that only automated spam fills in
    if (text(req.body?.website)) return res.status(201).json(success);

    const { enquiry, errors } = readEnquiry(req.body);
    if (Object.keys(errors).length) {
      return res.status(400).json({ success: false, message: 'Please check the highlighted fields.', errors });
    }

    if (mongoose.connection.readyState !== 1) {
      return res
        .status(503)
        .json({ success: false, message: 'Service temporarily unavailable. Please try again shortly.' });
    }

    // The same message sent twice, e.g. after a lost connection, is stored and emailed once
    const isDuplicate = await ContactEnquiry.exists({
      email: enquiry.email,
      message: enquiry.message,
      createdAt: { $gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
    });
    if (isDuplicate) return res.status(201).json(success);

    const recent = await ContactEnquiry.countDocuments({
      email: enquiry.email,
      createdAt: { $gte: new Date(Date.now() - 60 * 60_000) },
    });
    if (recent >= MAX_PER_HOUR) {
      return res.status(429).json({
        success: false,
        message: 'You have already sent several messages. Please try again in an hour.',
      });
    }

    const saved = await ContactEnquiry.create(enquiry);
    sendContactEmail(saved._id);
    return res.status(201).json(success);
  } catch (error) {
    next(error);
  }
}

// ---------------------------------------------------------------------------
// Admin (login and admin role are checked by adminRoutes)
// ---------------------------------------------------------------------------

const ADMIN_FIELDS = 'name email phone message status emailStatus createdAt';

// Enquiries saved before the status existed count as New
const statusFilter = (status) => (status === 'New' ? { status: { $nin: ['Read', 'Replied'] } } : { status });
const withStatus = (enquiry) => ({ ...enquiry, status: enquiry.status || 'New' });
const notFound = (res) => res.status(404).json({ success: false, message: 'Enquiry not found.' });

/** Enquiries exist only in MongoDB */
export function requireEnquiryDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ success: false, message: 'Enquiries are temporarily unavailable.' });
  }
  return next();
}

/**
 * @desc    Enquiries, newest first, with the number in each status
 * @route   GET /api/admin/enquiries?status=New&page=1
 * @access  Private/Admin
 */
export async function getEnquiries(req, res, next) {
  try {
    const { status } = req.query;
    const filter = ENQUIRY_STATUSES.includes(status) ? statusFilter(status) : {};
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);

    const [enquiries, total, all, unread, replied] = await Promise.all([
      ContactEnquiry.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .select(ADMIN_FIELDS)
        .lean(),
      ContactEnquiry.countDocuments(filter),
      ContactEnquiry.countDocuments(),
      ContactEnquiry.countDocuments(statusFilter('New')),
      ContactEnquiry.countDocuments({ status: 'Replied' }),
    ]);

    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      success: true,
      enquiries: enquiries.map(withStatus),
      page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      counts: { all, New: unread, Read: all - unread - replied, Replied: replied },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Number of new enquiries, for the menu
 * @route   GET /api/admin/enquiries/new-count
 * @access  Private/Admin
 */
export async function getNewEnquiryCount(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, count: await ContactEnquiry.countDocuments(statusFilter('New')) });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    One enquiry
 * @route   GET /api/admin/enquiries/:id
 * @access  Private/Admin
 */
export async function getEnquiry(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const enquiry = await ContactEnquiry.findById(req.params.id).select(ADMIN_FIELDS).lean();
    if (!enquiry) return notFound(res);
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, enquiry: withStatus(enquiry) });
  } catch (error) {
    next(error);
  }
}

/**
 * @desc    Change the status of an enquiry
 * @route   PATCH /api/admin/enquiries/:id/status
 * @access  Private/Admin
 */
export async function updateEnquiryStatus(req, res, next) {
  try {
    const status = req.body?.status;
    if (!ENQUIRY_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'The status must be New, Read or Replied.' });
    }
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const enquiry = await ContactEnquiry.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { returnDocument: 'after' }
    )
      .select(ADMIN_FIELDS)
      .lean();
    if (!enquiry) return notFound(res);
    return res.status(200).json({ success: true, enquiry });
  } catch (error) {
    next(error);
  }
}
