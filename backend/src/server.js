import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { UPLOADS_DIR } from './config/paths.js';
import { connectDB, getDbConnectionStatus } from './config/db.js';
import { seedAdminUser } from './config/seedAdmin.js';
import { seedBlogPosts } from './config/seedBlog.js';
import { resumeMissedOrderNotifications } from './services/orderNotifications.js';
import { resumeContactEmails } from './services/contactEmail.js';
import { startPaymentReconciliation } from './controllers/paymentController.js';
import paymentRoutes from './routes/paymentRoutes.js';
import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import wishlistRoutes from './routes/wishlistRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import blogRoutes from './routes/blogRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import { serveBlogPage } from './controllers/blogController.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;

// Warn loudly if JWT_SECRET is missing in production (falls back to an insecure default)
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn(
    '⚠️  SECURITY WARNING: JWT_SECRET is not set in production. ' +
      'Auth tokens are being signed with an insecure default secret. Set JWT_SECRET in your hosting environment variables.'
  );
}

// React production build (frontend/dist), served by this same app when it exists.
// When it is absent (e.g. Render backend-only service), the server behaves as an API-only backend.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');
const FRONTEND_INDEX = path.join(FRONTEND_DIST, 'index.html');
const serveFrontend = fs.existsSync(FRONTEND_INDEX);

const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const HAS_DB_URI = Boolean(process.env.MONGODB_URI || process.env.MONGO_URI);

if (IS_PRODUCTION && !HAS_DB_URI) {
  console.error('❌ MONGODB_URI is not set. In production the API will refuse data requests until it is configured.');
}

// Connect to MongoDB & Seed Admin.
// In production, keep retrying instead of falling back to the local JSON stores.
const DB_RETRY_MS = 15000;
async function connectWithRetry() {
  const connected = await connectDB();
  if (connected || !IS_PRODUCTION) {
    seedAdminUser();
    if (connected) {
      seedBlogPosts();
      resumeMissedOrderNotifications();
      resumeContactEmails();
      startPaymentReconciliation();
    }
    return;
  }
  if (HAS_DB_URI) {
    console.warn(`⏳ Retrying MongoDB connection in ${DB_RETRY_MS / 1000}s...`);
    setTimeout(connectWithRetry, DB_RETRY_MS);
  }
}
connectWithRetry();

// Dynamic CORS configuration supporting Vite dev server, preview, and Cloudflare Tunnels
const allowedOrigins = process.env.CLIENT_URL
  ? process.env.CLIENT_URL.split(',').map((u) => u.trim())
  : [
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
    ];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests or matching origins, including Cloudflare tunnel domains
    if (!origin || allowedOrigins.includes(origin) || origin.endsWith('.trycloudflare.com')) {
      callback(null, true);
    } else {
      callback(null, true); // Permissive in development for smooth local testing
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
};

app.use(cors(corsOptions));

// Retain raw body buffer for Razorpay cryptographic webhook verification
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));

// Serve uploaded product images securely via public static route
app.use('/uploads', express.static(UPLOADS_DIR));

/**
 * 8. API Health-Check Endpoint
 * GET /api/health
 */
app.get('/api/health', (req, res) => {
  const dbStatus = getDbConnectionStatus();

  res.status(200).json({
    status: 'ok',
    service: 'Leaf In Life Healthcare Backend API',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
    database: {
      type: 'MongoDB',
      status: dbStatus.state,
      isConnected: dbStatus.isConnected,
      host: dbStatus.host,
      name: dbStatus.name,
    },
    uptime: `${Math.floor(process.uptime())}s`,
  });
});

// Production guard: never serve or store data in the local JSON fallback stores.
// Until MongoDB is connected, every API route except /api/health and /api answers 503.
if (IS_PRODUCTION) {
  app.use('/api', (req, res, next) => {
    if (req.path === '/' || getDbConnectionStatus().isConnected) return next();
    return res.status(503).json({
      success: false,
      message: 'Service temporarily unavailable. Please try again shortly.',
    });
  });
}

// Mount Core API Route Handlers
app.use('/api/payment', paymentRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/blogs', blogRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);

// API Index Endpoint (served at /api always, and at / when no frontend build is present)
const apiIndexHandler = (req, res) => {
  res.json({
    message: 'Leaf In Life Healthcare Node.js Express Backend API',
    healthCheck: '/api/health',
    endpoints: {
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        profile: 'PUT /api/auth/profile',
        forgotPassword: 'POST /api/auth/forgot-password',
      },
      payment: {
        createOrder: 'POST /api/payment/create-order',
        verifyPayment: 'POST /api/payment/verify-payment',
        codOrder: 'POST /api/payment/cod-order',
        orders: 'GET /api/payment/orders',
      },
    },
  });
};
app.get('/api', apiIndexHandler);

if (serveFrontend) {
  // Serve the React production build (hashed assets, images, favicon, etc.)
  app.use(express.static(FRONTEND_DIST, { index: false }));

  // Blog articles: same page, with the article's own title and description for search engines
  app.get('/blogs/news/:slug', serveBlogPage(FRONTEND_INDEX));

  // SPA fallback: any other GET route that is not an API or uploads path returns index.html
  app.get(/^\/(?!api(?:\/|$)|uploads(?:\/|$)).*/, (req, res) => {
    res.sendFile(FRONTEND_INDEX);
  });
} else {
  app.get('/', apiIndexHandler);
}

// Centralized 404 & Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Leaf In Life Backend Server running on http://127.0.0.1:${PORT}`);
  console.log(`🩺 Health check accessible at: http://127.0.0.1:${PORT}/api/health`);
  console.log(
    serveFrontend
      ? `🖥️  Serving React frontend build from ${FRONTEND_DIST}`
      : 'ℹ️  No frontend build found (frontend/dist) - running in API-only mode'
  );
});

export default app;
