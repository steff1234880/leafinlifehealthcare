import mongoose from 'mongoose';

/**
 * An online checkout that has been started but not paid. It is saved before
 * Razorpay opens and is not an order: the order is created from `order` only
 * after the payment is verified (see paymentController.js).
 *
 * status is for information only; a verified payment always creates the order,
 * even if an earlier try on the same checkout failed or was cancelled.
 */
const checkoutAttemptSchema = new mongoose.Schema(
  {
    // The order created from this attempt reuses this _id, so MongoDB itself
    // guarantees that one attempt can never create two orders.
    razorpayOrderId: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['created', 'failed', 'cancelled', 'paid'],
      default: 'created',
    },
    // Set on new checkouts: the background check may look them up at Razorpay.
    // Checkouts saved before this existed are left for manual review.
    autoReconcile: { type: Boolean },
    // Order data calculated and validated by the server
    order: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  {
    timestamps: true,
    collection: 'checkout_attempts',
  }
);

export const CheckoutAttempt =
  mongoose.models.CheckoutAttempt || mongoose.model('CheckoutAttempt', checkoutAttemptSchema);
