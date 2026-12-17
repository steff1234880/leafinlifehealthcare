import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// backend/ folder, resolved from this file so paths work whatever the process cwd is
export const BACKEND_ROOT = path.resolve(__dirname, '../..');

// Uploaded product images (backend/uploads)
export const UPLOADS_DIR = path.join(BACKEND_ROOT, 'uploads');

// Built React app (frontend/dist), served by Express in single-app deployments
export const FRONTEND_DIST_DIR = process.env.FRONTEND_DIST_DIR
  ? path.resolve(process.env.FRONTEND_DIST_DIR)
  : path.resolve(BACKEND_ROOT, '../frontend/dist');
