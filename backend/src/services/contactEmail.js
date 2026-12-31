import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { ContactEnquiry } from '../models/ContactEnquiry.js';

/**
 * Emails Contact Us enquiries to the store.
 *
 * - Needs SMTP_HOST, SMTP_USER and SMTP_PASS. Without them the enquiry stays saved as
 *   "pending" and is emailed after the next start with these values set.
 * - Independent of the order alerts (ORDER_NOTIFICATIONS_ENABLED).
 * - Runs in the background and never throws. Logs contain only the enquiry id and error codes.
 */

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [10_000, 60_000];
const TIMEOUT_MS = 15_000;
const STALE_SENDING_MS = 5 * 60_000;
const RESUME_WINDOW_MS = 7 * 24 * 60 * 60_000;
const DAILY_LIMIT = 200; // keeps form abuse from using up the mailbox's sending limit

const env = (name, fallback = '') => String(process.env[name] || '').trim() || fallback;
const isConfigured = () => ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].every((name) => env(name));
const safeCode = (value) => String(value ?? '').replace(/[^\w.-]/g, '').slice(0, 60);
const log = (id, text) => console.log(`[Contact Email] ${id}: ${text}`);

export function buildContactEmail(enquiry) {
  const time = new Date(enquiry.createdAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return {
    subject: `New website enquiry from ${enquiry.name}`,
    replyTo: { name: enquiry.name, address: enquiry.email },
    text: [
      'A new enquiry was sent from the Contact Us page of Leaf In Life Healthcare.',
      '',
      `Name: ${enquiry.name}`,
      `Email: ${enquiry.email}`,
      `Phone: ${enquiry.phone}`,
      `Received: ${time} IST`,
      '',
      'Message:',
      enquiry.message,
      '',
      'Reply to this email to answer the customer.',
    ].join('\n'),
  };
}

async function deliver(id) {
  const sentToday = await ContactEnquiry.countDocuments({
    emailSentAt: { $gte: new Date(Date.now() - 24 * 60 * 60_000) },
  });
  if (sentToday >= DAILY_LIMIT) return log(id, 'daily email limit reached; the enquiry is saved');

  // Claimed in the database first, so two processes never send the same enquiry
  const enquiry = await ContactEnquiry.findOneAndUpdate(
    { _id: id, emailStatus: 'pending' },
    { $set: { emailStatus: 'sending' }, $inc: { emailAttempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!enquiry) return;
  const save = (fields) => ContactEnquiry.updateOne({ _id: id }, { $set: fields });

  const port = Number(env('SMTP_PORT', '465'));
  const transporter = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: port === 465,
    requireTLS: port !== 465, // never send the password over an unencrypted connection
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });

  let loggedIn = false;
  try {
    await transporter.verify();
    loggedIn = true;
    await transporter.sendMail({
      from: { name: 'Leaf In Life Website', address: env('SMTP_USER') },
      to: env('CONTACT_NOTIFY_EMAIL', 'info.leafinlife@gmail.com'),
      ...buildContactEmail(enquiry),
    });
  } catch (err) {
    const code = `smtp_${safeCode(err?.code) || 'error'}${err?.responseCode ? `_${safeCode(err.responseCode)}` : ''}`;
    if (loggedIn && !err?.responseCode) {
      // The connection broke while sending: the email may have gone out, so it is not resent
      log(id, `result unclear (${code}); not resending`);
      await save({ emailStatus: 'unknown', emailError: code });
    } else if (enquiry.emailAttempts < MAX_ATTEMPTS) {
      const delay = RETRY_DELAYS_MS[enquiry.emailAttempts - 1];
      log(id, `attempt ${enquiry.emailAttempts} failed (${code}); retrying in ${delay / 1000}s`);
      await save({ emailStatus: 'pending', emailError: code });
      setTimeout(() => sendContactEmail(id), delay).unref();
    } else {
      log(id, `failed after ${enquiry.emailAttempts} attempts (${code})`);
      await save({ emailStatus: 'failed', emailError: code });
    }
    return;
  } finally {
    transporter.close();
  }

  await save({ emailStatus: 'sent', emailSentAt: new Date(), emailError: '' });
  log(id, 'sent');
}

/** Emails a saved enquiry in the background. Do not await. */
export function sendContactEmail(id) {
  if (!isConfigured()) return log(id, 'email is not set up; the enquiry is saved');
  deliver(id).catch((err) => log(id, `internal error (${safeCode(err?.code || err?.name)})`));
}

/** At startup, send recent enquiries whose email was still waiting when the app stopped. */
export async function resumeContactEmails() {
  try {
    if (mongoose.connection.readyState !== 1 || !isConfigured()) return;
    await ContactEnquiry.updateMany(
      { emailStatus: 'sending', updatedAt: { $lt: new Date(Date.now() - STALE_SENDING_MS) } },
      { $set: { emailStatus: 'unknown', emailError: 'app_stopped_while_sending' } }
    );
    const waiting = await ContactEnquiry.find({
      emailStatus: 'pending',
      createdAt: { $gte: new Date(Date.now() - RESUME_WINDOW_MS) },
    })
      .sort({ createdAt: 1 })
      .limit(100)
      .select('_id')
      .lean();
    for (const { _id } of waiting) await deliver(_id);
  } catch (err) {
    log('startup', `internal error (${safeCode(err?.code || err?.name)})`);
  }
}
