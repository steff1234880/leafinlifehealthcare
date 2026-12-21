import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.Mixed, // Supports ObjectId or legacy ID string
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    sku: {
      type: String,
      default: '',
    },
    variant: {
      type: String,
      default: '',
      trim: true,
    },
    variantId: {
      type: String,
      default: '',
      trim: true,
    },
    image: {
      type: String,
      default: '',
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const shippingAddressSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, default: '' },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    apartment: { type: String, default: '' },
    // Required at checkout; orders placed before these were added do not have them
    postOffice: { type: String },
    district: { type: String },
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
    country: { type: String, default: 'India' },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.Mixed, // Supports ObjectId or User ID string
      required: true,
      index: true,
    },
    items: [orderItemSchema],
    shippingAddress: {
      type: shippingAddressSchema,
      required: true,
    },
    pricing: {
      subtotal: { type: Number, required: true, min: 0 },
      shippingCharge: { type: Number, default: 0, min: 0 },
      discountAmount: { type: Number, default: 0, min: 0 },
      grandTotal: { type: Number, required: true, min: 0 },
    },
    paymentMethod: {
      type: String,
      enum: ['online', 'razorpay', 'cod'],
      default: 'online',
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Completed', 'Failed', 'Refunded'],
      default: 'Pending',
    },
    paymentDetails: {
      razorpayOrderId: { type: String, default: '' },
      razorpayPaymentId: { type: String, default: '' },
      razorpaySignature: { type: String, default: '' },
      paidAt: { type: Date },
    },
    orderStatus: {
      type: String,
      enum: ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'],
      default: 'Pending',
    },
    // Courier details entered by the admin when the order is shipped
    shipment: {
      courierName: { type: String, trim: true },
      awbNumber: { type: String, trim: true },
      shippedAt: { type: Date },
    },
    cancellationReason: {
      type: String,
      default: '',
    },
    cancelledAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Filter for order lists and counts: leaves out online checkouts that were never
 * paid. COD orders are always included, as are unpaid online orders an admin has
 * already moved forward (e.g. to Confirmed).
 */
export const EXCLUDE_UNPAID_ONLINE = {
  $nor: [
    {
      paymentMethod: { $ne: 'cod' },
      paymentStatus: { $in: ['Pending', 'Failed'] },
      orderStatus: { $in: ['Pending', 'Cancelled'] },
    },
  ],
};

export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);

