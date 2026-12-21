import mongoose from 'mongoose';
import { Order } from './Order.js';

/** Last used number for customer-facing order IDs (LLH-000001, LLH-000002, ...). */
const orderCounterSchema = new mongoose.Schema(
  {
    _id: { type: String },
    seq: { type: Number, required: true },
  },
  { collection: 'order_counters', versionKey: false }
);

const OrderCounter =
  mongoose.models.OrderCounter || mongoose.model('OrderCounter', orderCounterSchema);

const COUNTER_ID = 'LLH';
let counterReady = null;

/**
 * Start the counter at the highest LLH number already used by an order (0 if none).
 * $max never lowers it, so restarts and several servers are safe. Orders are only read.
 */
async function prepareCounter() {
  const [used] = await Order.aggregate([
    { $match: { orderId: /^LLH-\d{1,15}$/ } },
    { $group: { _id: null, highest: { $max: { $toLong: { $substrCP: ['$orderId', 4, 15] } } } } },
  ]);
  await OrderCounter.updateOne(
    { _id: COUNTER_ID },
    { $max: { seq: Number(used?.highest || 0) } },
    { upsert: true }
  );
}

/**
 * Save a new order under the next sequential order ID. The number and the order are
 * saved in one transaction: if the order is not saved, the number is not used up, and
 * two orders can never get the same number. Errors are passed on, as with Order.create.
 */
export async function createOrderWithNextId(orderData) {
  counterReady ??= prepareCounter();
  try {
    await counterReady;
  } catch (err) {
    counterReady = null; // try again with the next order
    throw err;
  }

  return mongoose.connection.transaction(async (session) => {
    const counter = await OrderCounter.findOneAndUpdate(
      { _id: COUNTER_ID },
      { $inc: { seq: 1 } },
      { returnDocument: 'after', session }
    );
    if (!counter) {
      counterReady = null;
      throw new Error('Order counter is missing');
    }
    const orderId = `LLH-${String(counter.seq).padStart(6, '0')}`;
    const [order] = await Order.create([{ ...orderData, orderId }], { session });
    return order;
  });
}
