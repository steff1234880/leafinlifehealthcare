import { User } from '../models/User.js';
import { userStore } from '../models/UserStore.js';
import mongoose from 'mongoose';

// Passwords that must never be used for the admin account (old public defaults / placeholders)
const FORBIDDEN_ADMIN_PASSWORDS = new Set([
  'password123!',
  'password123',
  'password',
  'admin123',
  'your_secure_admin_password',
]);
const MIN_ADMIN_PASSWORD_LENGTH = 12;

/**
 * Seed initial administrative account into MongoDB or memory store.
 * Requires ADMIN_PASSWORD to be set in the environment. There is no built-in default password:
 * if ADMIN_PASSWORD is missing, too short or a known default, seeding is skipped with a warning.
 */
export async function seedAdminUser() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@leafinlifehealthcare.com').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const adminName = process.env.ADMIN_NAME || 'Leaf In Life Administrator';
  const adminPhone = process.env.ADMIN_PHONE || '9876543211';

  if (!adminPassword) {
    console.warn('⚠️  ADMIN_PASSWORD is not set - skipping admin account seeding. Set ADMIN_EMAIL and ADMIN_PASSWORD to create the admin user.');
    return;
  }
  if (
    FORBIDDEN_ADMIN_PASSWORDS.has(adminPassword.trim().toLowerCase()) ||
    adminPassword.length < MIN_ADMIN_PASSWORD_LENGTH
  ) {
    console.warn(
      `⚠️  ADMIN_PASSWORD is insecure (a known default or shorter than ${MIN_ADMIN_PASSWORD_LENGTH} characters) - ` +
        'skipping admin account seeding. Choose a strong ADMIN_PASSWORD.'
    );
    return;
  }

  try {
    // 1. If MongoDB is connected, ensure admin exists in MongoDB
    if (mongoose.connection.readyState === 1) {
      let admin = await User.findOne({ email: adminEmail }).select('+password');

      if (!admin) {
        // Create new admin account with hashed password
        admin = new User({
          name: adminName,
          email: adminEmail,
          phone: adminPhone,
          password: adminPassword, // pre('save') hook will hash this securely
          role: 'admin',
          isActive: true,
        });
        await admin.save();
        console.log(`🔐 Admin user initialized in MongoDB: ${adminEmail}`);
      } else {
        // Ensure role is admin and account is active
        let needsSave = false;
        if (admin.role !== 'admin') {
          admin.role = 'admin';
          needsSave = true;
        }
        if (!admin.isActive) {
          admin.isActive = true;
          needsSave = true;
        }
        // Never reset an existing admin's password automatically: the stored password is kept.
        // (To change it, update it deliberately through the app or the database.)
        const matches = await admin.matchPassword(adminPassword);
        if (!matches) {
          console.warn(
            `⚠️  Existing admin ${adminEmail} has a password different from ADMIN_PASSWORD - keeping the stored password (not reset).`
          );
        }
        if (needsSave) {
          await admin.save();
          console.log(`🔐 Admin user credentials synchronized in MongoDB: ${adminEmail}`);
        }
      }
    }

    // 2. Also ensure memory store has the matching admin
    userStore.seedAdmin({
      email: adminEmail,
      password: adminPassword,
      name: adminName,
      phone: adminPhone,
    });
  } catch (err) {
    console.warn(`⚠️ Warning initializing admin account: ${err.message}`);
  }
}
