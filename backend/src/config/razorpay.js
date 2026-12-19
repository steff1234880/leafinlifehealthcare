import dotenv from 'dotenv';
import Razorpay from 'razorpay';

dotenv.config();

// A stray space or line break pasted with a key would change every signature
const key_id = (process.env.RAZORPAY_KEY_ID || '').trim();
const key_secret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
const webhook_secret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

export const razorpayInstance = key_id && key_secret
  ? new Razorpay({ key_id, key_secret })
  : new Razorpay({ key_id: 'rzp_placeholder', key_secret: 'placeholder_secret' });

export const RAZORPAY_CONFIG = {
  keyId: key_id,
  keySecret: key_secret,
  webhookSecret: webhook_secret,
};

