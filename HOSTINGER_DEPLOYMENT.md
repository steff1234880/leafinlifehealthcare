# Leaf In Life Healthcare - Hostinger deployment

One Node.js app: Express serves the API (`/api`) and the built React site from the same domain.
No secret values are stored in this file. Copy real values from `backend/.env` on your own PC
(it is Git-ignored) straight into hPanel.

## Build settings (hPanel -> Node.js app)

| Setting | Value |
|---|---|
| Framework preset | Other |
| Node.js version | 20.x (20.19 or newer) or 22.x |
| Package manager | npm |
| Root directory | repository root (`/`) |
| Build command | None (the root `postinstall` script runs `npm run build` automatically during `npm install`) |
| Start command | `npm start` (if asked) |
| Entry file | `backend/src/server.js` |
| Output directory | leave empty |

Hostinger's build dropdown does not list the `build` script, so the root `postinstall` script runs it.
`npm run build` installs backend production dependencies, installs frontend dependencies and builds React into `frontend/dist`.
`npm start` runs `node src/server.js` inside `backend/`.

## Environment variables

| Name | Required | Value |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `MONGODB_URI` | yes | copy from `backend/.env` (Atlas user `leafinlife_app`, database `leafinlife`) |
| `JWT_SECRET` | yes | copy from `backend/.env` |
| `JWT_EXPIRES_IN` | yes | `7d` |
| `ADMIN_EMAIL` | yes | `admin@leafinlifehealthcare.com` |
| `ADMIN_PASSWORD` | yes | copy from `backend/.env` (12+ characters; the admin already exists in Atlas and its password is never reset by the app) |
| `ADMIN_NAME` | optional | `Leaf In Life Administrator` |
| `RAZORPAY_KEY_ID` | for online payment | from Razorpay dashboard (`rzp_test_...` for testing, `rzp_live_...` for real payments) |
| `RAZORPAY_KEY_SECRET` | for online payment | from Razorpay dashboard |
| `RAZORPAY_WEBHOOK_SECRET` | yes, with online payment | the secret you set on the webhook in Razorpay (Account & Settings → Webhooks). URL: `https://<your-domain>/api/payment/webhook`, events `payment.captured` and `payment.failed`. Without it, webhook signatures are not protected. |
| `CLIENT_URL` | optional | `https://your-domain` (CORS allow-list; same-origin requests work without it) |

Do **not** set: `PORT` (Hostinger assigns it), `VITE_API_BASE_URL`, `VITE_BACKEND_URL`,
`NODE_EXTRA_CA_CERTS` (only needed on the local PC because of Avast), `FRONTEND_DIST_DIR`.

## MongoDB Atlas

Network Access already allows `0.0.0.0/0` ("Hostinger"), so the Hostinger server can connect.
The app retries the connection every 15 s in production and answers `503` on data routes
(never the local JSON files) until Atlas is connected.

## After deploying - checks

1. `https://your-domain/api/health` -> `"isConnected": true`, `"name": "leafinlife"`
2. Home page, `/collections/all` (7 products), a product page, cart, checkout.
3. Kerala address -> shipping Rs 40; any other state -> Rs 50.
4. `/admin/login` with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
5. Place one COD test order, then cancel it from "My orders".

## Known limits

- Product images uploaded from the admin panel are saved in `backend/uploads/`, which can be
  wiped by a redeploy. The 7 catalog products use images bundled in the site, so they are safe.
- Razorpay online payment needs valid keys; COD works without them.
