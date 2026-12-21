import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { Order } from '../models/Order.js';
import { OrderNotification, NotificationActivation } from '../models/OrderNotification.js';

/**
 * Owner alerts (email + WhatsApp) for confirmed orders.
 *
 * - Off unless ORDER_NOTIFICATIONS_ENABLED=true.
 * - Only for orders confirmed after a channel was switched on, never older ones.
 * - Runs in the background and never throws to the caller, so it cannot delay or
 *   break order creation or payment confirmation.
 * - Each order + channel is claimed in MongoDB before sending, so it is sent once.
 * - Logs contain only the order ID, channel and error codes.
 */

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [10_000, 60_000]; // after the 1st and 2nd failed attempt
const SEND_TIMEOUT_MS = 15_000;
const STALE_SENDING_MS = 5 * 60_000;
const RESUME_WINDOW_MS = 24 * 60 * 60_000;
const RESUME_LIMIT = 100;

const env = (name, fallback = '') => String(process.env[name] || '').trim() || fallback;
const isEnabled = () => env('ORDER_NOTIFICATIONS_ENABLED').toLowerCase() === 'true';
const isDbConnected = () => mongoose.connection.readyState === 1;

// ---------------------------------------------------------------------------
// Message content
// ---------------------------------------------------------------------------

// Single line, no control characters or repeated spaces (a WhatsApp requirement)
const clean = (value) =>
  String(value ?? '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim();

const shorten = (value, max) => (value.length > max ? `${value.slice(0, max - 3).trimEnd()}...` : value);

const money = (amount) =>
  `Rs. ${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PAYMENT_STATUS_LABELS = { Completed: 'Completed (paid)' };

export function buildOrderDetails(order) {
  const addr = order.shippingAddress || {};
  const isCod = order.paymentMethod === 'cod';

  return {
    orderId: clean(order.orderId),
    customerName: clean(`${addr.firstName || ''} ${addr.lastName || ''}`) || '-',
    phone: clean(addr.phone) || '-',
    products: (order.items || []).map((item) => {
      const variant = clean(item.variant);
      return `${clean(item.name)}${variant ? ` (${variant})` : ''} x ${item.quantity}`;
    }),
    total: money(order.pricing?.grandTotal),
    paymentMethod: isCod ? 'Cash on Delivery (COD)' : 'Online (Razorpay)',
    paymentStatus: PAYMENT_STATUS_LABELS[order.paymentStatus] || clean(order.paymentStatus) || '-',
    address:
      [addr.address, addr.apartment, addr.postOffice, addr.district, addr.city, addr.state, addr.pincode, addr.country]
        .map(clean)
        .filter(Boolean)
        .join(', ') || '-',
    orderTime: `${new Date(order.createdAt || Date.now()).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })} IST`,
  };
}

export function buildEmail(order) {
  const d = buildOrderDetails(order);
  return {
    subject: `New order ${d.orderId} - ${d.total} - ${order.paymentMethod === 'cod' ? 'COD' : 'Online'}`,
    text: [
      'A new order has been placed on Leaf In Life Healthcare.',
      '',
      `Order ID: ${d.orderId}`,
      `Order date and time: ${d.orderTime}`,
      '',
      `Customer name: ${d.customerName}`,
      `Mobile number: ${d.phone}`,
      `Delivery address: ${d.address}`,
      '',
      'Products:',
      ...d.products.map((line) => `  - ${line}`),
      '',
      `Total amount: ${d.total}`,
      `Payment method: ${d.paymentMethod}`,
      `Payment status: ${d.paymentStatus}`,
    ].join('\n'),
  };
}

// WhatsApp messages are limited to 1024 characters, so long lists are shortened
function shortProductList(products, max) {
  const all = products.join('; ');
  if (all.length <= max) return all || '-';

  const kept = [];
  for (const line of products) {
    const suffix = `; +${products.length - kept.length - 1} more`;
    if ([...kept, line].join('; ').length + suffix.length > max) break;
    kept.push(line);
  }
  const hidden = products.length - kept.length;
  return kept.length ? `${kept.join('; ')}; +${hidden} more` : shorten(all, max);
}

/** Values for {{1}}..{{9}} of the approved template (text in HOSTINGER_DEPLOYMENT.md) */
export function buildWhatsAppParameters(order) {
  const d = buildOrderDetails(order);
  return [
    shorten(d.orderId, 40),
    shorten(d.customerName, 60),
    shorten(d.phone, 20),
    shortProductList(d.products, 300),
    d.total,
    d.paymentMethod,
    d.paymentStatus,
    shorten(d.address, 220),
    d.orderTime,
  ];
}

// ---------------------------------------------------------------------------
// Senders
// ---------------------------------------------------------------------------

/**
 * unclear = true means the provider may already have accepted the message.
 * code must never contain secrets or customer details: it is logged and stored.
 */
class SendError extends Error {
  constructor(code, unclear = false) {
    super(code);
    this.code = code;
    this.unclear = unclear;
  }
}

const safeCode = (value) => String(value ?? '').replace(/[^\w.-]/g, '').slice(0, 60);

async function sendEmail(order) {
  const port = Number(env('SMTP_PORT', '465'));
  const transporter = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: port === 465,
    requireTLS: port !== 465, // never send the password over an unencrypted connection
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
    connectionTimeout: SEND_TIMEOUT_MS,
    greetingTimeout: SEND_TIMEOUT_MS,
    socketTimeout: SEND_TIMEOUT_MS,
  });

  const errorCode = (err) =>
    `smtp_${safeCode(err?.code) || 'error'}${err?.responseCode ? `_${safeCode(err.responseCode)}` : ''}`;

  try {
    // Connect and log in first: a failure here means nothing was sent
    try {
      await transporter.verify();
    } catch (err) {
      throw new SendError(errorCode(err));
    }
    try {
      await transporter.sendMail({
        from: { name: 'Leaf In Life Orders', address: env('SMTP_USER') },
        to: env('OWNER_NOTIFY_EMAIL'),
        ...buildEmail(order),
      });
    } catch (err) {
      // With a response code the server refused it; otherwise it may have been accepted
      throw new SendError(errorCode(err), !err?.responseCode);
    }
  } finally {
    transporter.close();
  }
}

// Connection was never established, so nothing can have been sent
const NOT_CONNECTED_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

async function sendWhatsApp(order) {
  const version = env('WHATSAPP_API_VERSION', 'v27.0');
  const url = `https://graph.facebook.com/${version}/${env('WHATSAPP_PHONE_NUMBER_ID')}/messages`;

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env('WHATSAPP_ACCESS_TOKEN')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: env('OWNER_NOTIFY_WHATSAPP').replace(/\D/g, ''),
        type: 'template',
        template: {
          name: env('WHATSAPP_TEMPLATE_NAME', 'new_order_alert'),
          language: { code: env('WHATSAPP_TEMPLATE_LANG', 'en') },
          components: [
            {
              type: 'body',
              parameters: buildWhatsAppParameters(order).map((text) => ({ type: 'text', text })),
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (err) {
    const code = err?.cause?.code || err?.name;
    throw new SendError(`whatsapp_${safeCode(code) || 'error'}`, !NOT_CONNECTED_CODES.has(code));
  }

  if (response.ok) return;

  const body = await response.json().catch(() => null);
  const metaCode = safeCode(body?.error?.code);
  // 4xx and 503 are refusals; after other 5xx errors the message may have gone out
  const unclear = response.status >= 500 && response.status !== 503;
  throw new SendError(`whatsapp_http_${response.status}${metaCode ? `_${metaCode}` : ''}`, unclear);
}

const CHANNELS = {
  email: {
    required: ['OWNER_NOTIFY_EMAIL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
    send: sendEmail,
  },
  whatsapp: {
    required: ['OWNER_NOTIFY_WHATSAPP', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'],
    send: sendWhatsApp,
  },
};

const configuredChannels = () =>
  Object.keys(CHANNELS).filter((name) => CHANNELS[name].required.every((key) => env(key)));

// ---------------------------------------------------------------------------
// Delivery: claim -> send -> record the result
// ---------------------------------------------------------------------------

/** Returns the claimed record, or null when another process has it or it is finished. */
async function claim(orderId, channel) {
  const _id = `${orderId}:${channel}`;
  const now = new Date();

  const retried = await OrderNotification.findOneAndUpdate(
    { _id, status: 'retry', attempts: { $lt: MAX_ATTEMPTS }, nextAttemptAt: { $lte: now } },
    { $set: { status: 'sending' }, $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (retried) return retried;

  try {
    return await OrderNotification.create({ _id, orderId, channel, status: 'sending', attempts: 1 });
  } catch (err) {
    if (err?.code === 11000) return null; // already claimed or finished
    throw err;
  }
}

function scheduleRetry(order, channel, delayMs) {
  // unref: a waiting retry must not keep a stopping process alive
  setTimeout(() => {
    deliver(order, channel).catch((err) => logInternalError(order.orderId, channel, err));
  }, delayMs).unref();
}

async function deliver(order, channel) {
  const { orderId } = order;
  const record = await claim(orderId, channel);
  if (!record) return;

  const save = (fields) => OrderNotification.updateOne({ _id: record._id }, { $set: fields });

  try {
    await CHANNELS[channel].send(order);
  } catch (err) {
    const code = err instanceof SendError ? err.code : 'internal_error';
    const unclear = err instanceof SendError && err.unclear;

    if (unclear) {
      console.warn(`[Order Alert] ${orderId} ${channel}: result unclear (${code}); not resending`);
      await save({ status: 'unknown', lastError: code });
    } else if (record.attempts < MAX_ATTEMPTS) {
      const delayMs = RETRY_DELAYS_MS[record.attempts - 1];
      console.warn(
        `[Order Alert] ${orderId} ${channel}: attempt ${record.attempts} failed (${code}); retrying in ${delayMs / 1000}s`
      );
      await save({ status: 'retry', lastError: code, nextAttemptAt: new Date(Date.now() + delayMs) });
      scheduleRetry(order, channel, delayMs + 50);
    } else {
      console.error(`[Order Alert] ${orderId} ${channel}: failed after ${record.attempts} attempts (${code})`);
      await save({ status: 'failed', lastError: code });
    }
    return;
  }

  console.log(`[Order Alert] ${orderId} ${channel}: sent`);
  await save({ status: 'sent', sentAt: new Date(), lastError: '' });
}

function logInternalError(orderId, channel, err) {
  console.error(`[Order Alert] ${orderId} ${channel}: internal error (${safeCode(err?.code || err?.name)})`);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Alert the owner about a confirmed order (COD saved, or online payment completed).
 * Returns immediately; do not await. Never throws.
 */
export function notifyOrderConfirmed(order) {
  try {
    if (!isEnabled() || !isDbConnected() || !order?.orderId) return;
    const snapshot = typeof order.toObject === 'function' ? order.toObject() : order;
    for (const channel of configuredChannels()) {
      setImmediate(() => {
        deliver(snapshot, channel).catch((err) => logInternalError(snapshot.orderId, channel, err));
      });
    }
  } catch (err) {
    logInternalError(order?.orderId, 'all', err);
  }
}

/**
 * Remember when each channel was switched on, and forget it while it is off.
 * Returns a Map of active channel -> activation time.
 */
async function syncActivations(channels) {
  await NotificationActivation.deleteMany({ _id: { $nin: channels } });

  for (const channel of channels) {
    try {
      // Keeps the stored time when the channel was already on
      await NotificationActivation.updateOne(
        { _id: channel },
        { $setOnInsert: { activatedAt: new Date() } },
        { upsert: true }
      );
    } catch (err) {
      if (err?.code !== 11000) throw err; // another process stored it first
    }
  }

  const stored = await NotificationActivation.find({ _id: { $in: channels } }).lean();
  return new Map(stored.map((a) => [a._id, new Date(a.activatedAt).getTime()]));
}

const confirmedAt = (order) =>
  new Date(order.paymentMethod === 'cod' ? order.createdAt : order.paymentDetails?.paidAt).getTime();

/**
 * At startup, pick up orders whose alert was missed or was waiting for a retry
 * when the app stopped. Limited to the last 24 hours and to orders confirmed
 * after the channel was switched on. Never throws.
 */
export async function resumeMissedOrderNotifications() {
  try {
    if (!isDbConnected()) return;
    if (!isEnabled()) {
      await syncActivations([]);
      return;
    }

    for (const [name, { required }] of Object.entries(CHANNELS)) {
      const missing = required.filter((key) => !env(key));
      if (missing.length) console.warn(`[Order Alert] ${name} is off; not set: ${missing.join(', ')}`);
    }

    const channels = configuredChannels();
    const activations = await syncActivations(channels);
    if (!activations.size) return;

    // Stopped while sending: the result is unclear, so it is not resent
    await OrderNotification.updateMany(
      { status: 'sending', updatedAt: { $lt: new Date(Date.now() - STALE_SENDING_MS) } },
      { $set: { status: 'unknown', lastError: 'app_stopped_while_sending' } }
    );

    const since = new Date(Math.max(Date.now() - RESUME_WINDOW_MS, Math.min(...activations.values())));
    const orders = await Order.find({
      orderStatus: { $nin: ['Pending', 'Cancelled'] },
      $or: [
        { paymentMethod: 'cod', createdAt: { $gte: since } },
        { paymentStatus: 'Completed', 'paymentDetails.paidAt': { $gte: since } },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(RESUME_LIMIT)
      .lean();
    if (!orders.length) return;

    const records = await OrderNotification.find({ orderId: { $in: orders.map((o) => o.orderId) } }).lean();
    const byId = new Map(records.map((r) => [r._id, r]));

    for (const order of orders) {
      for (const [channel, activatedAt] of activations) {
        if (!(confirmedAt(order) >= activatedAt)) continue;

        const record = byId.get(`${order.orderId}:${channel}`);
        if (record && record.status !== 'retry') continue;

        const waitMs = record ? new Date(record.nextAttemptAt).getTime() - Date.now() : 0;
        if (waitMs > 0) {
          scheduleRetry(order, channel, waitMs + 50);
        } else {
          await deliver(order, channel).catch((err) => logInternalError(order.orderId, channel, err));
        }
      }
    }
  } catch (err) {
    logInternalError('startup', 'all', err);
  }
}
