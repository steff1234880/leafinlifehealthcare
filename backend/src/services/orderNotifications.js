import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { Order } from '../models/Order.js';
import { OrderNotification, NotificationActivation } from '../models/OrderNotification.js';

/**
 * Messages about confirmed orders: owner alerts (email + WhatsApp) and the
 * customer's WhatsApp order confirmation (UrbanChat).
 *
 * - Owner alerts are off unless ORDER_NOTIFICATIONS_ENABLED=true.
 * - The customer confirmation is on when URBANCHAT_ACCESS_TOKEN is set.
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

const URBANCHAT_URL = 'https://bot.urbanchat.in/api/contacts';
const URBANCHAT_FLOW_ID = '1798624284982';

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

// The custom field names must match the ones in UrbanChat exactly
// Required structure: backend/urbanchat-order-confirmation.json
export function buildUrbanChatContact(order) {
  const d = buildOrderDetails(order);
  const addr = order.shippingAddress || {};
  const items = order.items || [];
  // With several products, each one needs its own quantity
  const products = items.length > 1 ? d.products : d.products.map((line) => line.replace(/ x \d+$/, ''));

  const fields = {
    Order_id: d.orderId,
    Order_date: new Date(order.createdAt || Date.now()).toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    'Product name': shortProductList(products, 300),
    'Total quantity': items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    'Payment mode': d.paymentMethod,
    'Total amount': Number(order.pricing?.grandTotal || 0).toFixed(2),
    'address line 1': shorten(clean(addr.address), 200),
    'address line 2': shorten([addr.apartment, addr.postOffice, addr.district].map(clean).filter(Boolean).join(', '), 200),
    city: clean(addr.city),
    state: clean(addr.state),
    pincode: clean(addr.pincode),
    country: clean(addr.country),
  };

  return {
    phone: internationalPhone(addr.phone),
    full_name: shorten(d.customerName, 60),
    actions: [
      // WhatsApp refuses templates with an empty value
      ...Object.entries(fields).map(([name, value]) => ({
        action: 'set_field_value',
        field_name: name,
        value: String(value) || '-',
      })),
      { action: 'send_flow', flow_id: URBANCHAT_FLOW_ID },
    ],
  };
}

/** Phone number with country code, or '' when it is not usable */
function internationalPhone(value) {
  const phone = String(value ?? '').replace(/[^\d+]/g, '');
  const indian = phone.match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  if (indian) return `+91${indian[1]}`;
  return /^\+(?!91)[1-9]\d{7,14}$/.test(phone) ? phone : '';
}

// ---------------------------------------------------------------------------
// Senders
// ---------------------------------------------------------------------------

/**
 * unclear = true means the provider may already have accepted the message.
 * code must never contain secrets or customer details: it is logged and stored.
 * response is the provider's reply, stored for the admin but never logged.
 */
class SendError extends Error {
  constructor(code, unclear = false, response = undefined) {
    super(code);
    this.code = code;
    this.unclear = unclear;
    this.response = response;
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

/** Send the customer's order confirmation. Returns UrbanChat's reply. */
async function sendUrbanChat(order) {
  const token = env('URBANCHAT_ACCESS_TOKEN');
  const contact = buildUrbanChatContact(order);
  if (!contact.phone) throw new SendError('urbanchat_invalid_phone');

  let response;
  let raw;
  try {
    response = await fetch(URBANCHAT_URL, {
      method: 'POST',
      headers: { 'X-ACCESS-TOKEN': token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(contact),
      redirect: 'error', // never pass the token on to another address
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    raw = await response.text();
  } catch (err) {
    const code = err?.cause?.code || err?.name;
    throw new SendError(`urbanchat_${safeCode(code) || 'error'}`, !NOT_CONNECTED_CODES.has(code));
  }

  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // Not JSON: handled below
  }

  const text = body?.error?.message || body?.message || (typeof body?.error === 'string' ? body.error : '');
  const reply = {
    httpStatus: response.status,
    message: shorten(clean(text).replaceAll(token, '[hidden]'), 200),
  };

  // UrbanChat can report an error with HTTP status 200
  const refused = Boolean(body?.error) || body?.success === false;
  if (response.ok && body && typeof body === 'object' && !refused) return reply;

  const errorCode = safeCode(body?.error?.code);
  // After a 5xx error or an unreadable reply the message may have gone out
  const unclear = response.ok ? !refused : response.status >= 500 && response.status !== 503;
  throw new SendError(`urbanchat_http_${response.status}${errorCode ? `_${errorCode}` : ''}`, unclear, reply);
}

const CHANNELS = {
  email: {
    ownerAlert: true,
    required: ['OWNER_NOTIFY_EMAIL', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
    send: sendEmail,
  },
  whatsapp: {
    ownerAlert: true,
    required: ['OWNER_NOTIFY_WHATSAPP', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'],
    send: sendWhatsApp,
  },
  urbanchat: {
    required: ['URBANCHAT_ACCESS_TOKEN'],
    send: sendUrbanChat,
  },
};

const isAllowed = (name) => !CHANNELS[name].ownerAlert || isEnabled();

const configuredChannels = () =>
  Object.keys(CHANNELS).filter((name) => isAllowed(name) && CHANNELS[name].required.every((key) => env(key)));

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

  let response = null;
  try {
    response = (await CHANNELS[channel].send(order)) || null;
  } catch (err) {
    const code = err instanceof SendError ? err.code : 'internal_error';
    const unclear = err instanceof SendError && err.unclear;
    response = err?.response || null;

    if (unclear) {
      console.warn(`[Order Alert] ${orderId} ${channel}: result unclear (${code}); not resending`);
      await save({ status: 'unknown', lastError: code, response });
    } else if (record.attempts < MAX_ATTEMPTS) {
      const delayMs = RETRY_DELAYS_MS[record.attempts - 1];
      console.warn(
        `[Order Alert] ${orderId} ${channel}: attempt ${record.attempts} failed (${code}); retrying in ${delayMs / 1000}s`
      );
      await save({ status: 'retry', lastError: code, response, nextAttemptAt: new Date(Date.now() + delayMs) });
      scheduleRetry(order, channel, delayMs + 50);
    } else {
      console.error(`[Order Alert] ${orderId} ${channel}: failed after ${record.attempts} attempts (${code})`);
      await save({ status: 'failed', lastError: code, response });
    }
    return;
  }

  console.log(`[Order Alert] ${orderId} ${channel}: sent`);
  await save({ status: 'sent', sentAt: new Date(), lastError: '', response });
}

function logInternalError(orderId, channel, err) {
  console.error(`[Order Alert] ${orderId} ${channel}: internal error (${safeCode(err?.code || err?.name)})`);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Send the messages about a confirmed order (COD saved, or online payment completed).
 * Returns immediately; do not await. Never throws.
 */
export function notifyOrderConfirmed(order) {
  try {
    if (!isDbConnected() || !order?.orderId) return;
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

    for (const [name, { required }] of Object.entries(CHANNELS)) {
      const missing = required.filter((key) => !env(key));
      if (missing.length && isEnabled()) console.warn(`[Order Alert] ${name} is off; not set: ${missing.join(', ')}`);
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
