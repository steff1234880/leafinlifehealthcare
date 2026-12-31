import mongoose from 'mongoose';

/**
 * One record per order and channel, used to prevent duplicate messages, to track
 * retries and to show the result to the admin. It holds no customer details.
 *
 * _id is "<orderId>:<channel>", so MongoDB itself guarantees uniqueness even when
 * several app processes handle the same order at the same moment.
 *
 * status:
 *   sending - claimed by a process that is sending it now
 *   retry   - clearly failed; will be tried again at nextAttemptAt
 *   sent    - accepted by the provider
 *   failed  - clearly failed on every allowed attempt
 *   unknown - result unclear (e.g. timeout); never resent, to avoid duplicates
 */
const orderNotificationSchema = new mongoose.Schema(
  {
    _id: { type: String },
    orderId: { type: String, required: true },
    channel: { type: String, enum: ['email', 'whatsapp', 'urbanchat'], required: true },
    status: {
      type: String,
      enum: ['sending', 'retry', 'sent', 'failed', 'unknown'],
      required: true,
    },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date },
    sentAt: { type: Date },
    lastError: { type: String, default: '' },
    // UrbanChat only: its reply to the latest attempt
    response: {
      type: new mongoose.Schema({ httpStatus: Number, message: String }, { _id: false }),
    },
  },
  {
    timestamps: true,
    collection: 'order_notifications',
  }
);

export const OrderNotification =
  mongoose.models.OrderNotification || mongoose.model('OrderNotification', orderNotificationSchema);

/**
 * When each channel was switched on (_id is the channel name). Orders confirmed
 * before this moment are never alerted. Removed while the channel is off, so
 * switching it on again starts from that new moment.
 */
const notificationActivationSchema = new mongoose.Schema(
  {
    _id: { type: String },
    activatedAt: { type: Date, required: true },
  },
  { collection: 'order_notification_activations' }
);

export const NotificationActivation =
  mongoose.models.NotificationActivation ||
  mongoose.model('NotificationActivation', notificationActivationSchema);
