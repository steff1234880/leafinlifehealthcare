import mongoose from 'mongoose';

export const ENQUIRY_STATUSES = ['New', 'Read', 'Replied'];

/** A message sent through the Contact Us page */
const contactEnquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, index: true },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ENQUIRY_STATUSES, default: 'New', index: true },
    // Email to the store: pending -> sending -> sent, or failed / unknown (may have been sent)
    emailStatus: {
      type: String,
      enum: ['pending', 'sending', 'sent', 'failed', 'unknown'],
      default: 'pending',
      index: true,
    },
    emailAttempts: { type: Number, default: 0 },
    emailSentAt: { type: Date },
    emailError: { type: String, default: '' }, // error code only
  },
  { timestamps: true, collection: 'contact_enquiries' }
);
contactEnquirySchema.index({ createdAt: -1 });

export const ContactEnquiry = mongoose.model('ContactEnquiry', contactEnquirySchema);
