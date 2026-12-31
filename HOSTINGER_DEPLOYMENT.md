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

## Order alerts to the owner (optional)

Emails and WhatsApp messages for confirmed orders: COD when the order is saved, online when the payment
is confirmed. Off until `ORDER_NOTIFICATIONS_ENABLED` is `true`. A channel stays off until all its
required values are set, so email can be used before WhatsApp is ready.

| Name | Value |
|---|---|
| `ORDER_NOTIFICATIONS_ENABLED` | `true` or `false` |
| `OWNER_NOTIFY_EMAIL` | address that receives the alerts |
| `OWNER_NOTIFY_WHATSAPP` | number that receives the alerts, with country code, e.g. `91XXXXXXXXXX` |
| `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `465` |
| `SMTP_USER` | Gmail address that sends the alerts |
| `SMTP_PASS` | **secret**: Google app password |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta app -> WhatsApp -> API Setup (the sender, not the owner's number) |
| `WHATSAPP_ACCESS_TOKEN` | **secret**: System User token |
| `WHATSAPP_TEMPLATE_NAME` / `WHATSAPP_TEMPLATE_LANG` | `new_order_alert` / `en` |
| `WHATSAPP_API_VERSION` | `v27.0` |

WhatsApp template to submit in Meta (name `new_order_alert`, category Utility, language English).
The order of the nine variables must not change:

```
A new order has been placed on the Leaf In Life Healthcare website.

Order ID: {{1}}
Customer name: {{2}}
Mobile number: {{3}}
Products and quantities: {{4}}
Total amount: {{5}}
Payment method: {{6}}
Payment status: {{7}}
Delivery address: {{8}}
Order date and time: {{9}}

Please open the admin panel to process this order.
```

Good to know:

- Each order is sent once per channel (collection `order_notifications`). A clear failure is tried 3 times
  in total; an unclear result such as a timeout is not resent, to avoid duplicates.
- Only orders confirmed after a channel is switched on are alerted, never older ones. The switch-on time is
  kept in `order_notification_activations` and starts again if the channel is turned off and back on.
- When the app restarts, alerts it missed in the last 24 hours (since switch-on) are sent.
- Runtime logs show `[Order Alert] <order ID> <channel>: sent` or an error code, never customer details.
- `sent` means Gmail or Meta accepted the message, not that it was delivered or read.

## WhatsApp order confirmation to the customer (UrbanChat)

| Name | Value |
|---|---|
| `URBANCHAT_ACCESS_TOKEN` | **secret**: UrbanChat API token. The confirmation is on when this is set |

Sent once per order: COD when the order is saved, online after the server has verified the payment. Orders
confirmed before the token was first set are never messaged. A clear failure is tried 3 times in about
70 seconds; an unclear one (e.g. a timeout) is not repeated, so a customer never gets two messages. The result
is shown in Admin -> Orders -> View Details. `Sent` means UrbanChat accepted the request, not that WhatsApp
delivered it. The endpoint, flow ID and field names are in `backend/src/services/orderNotifications.js`.

It does not depend on `ORDER_NOTIFICATIONS_ENABLED`, which is only for the owner alerts above.

Before switching it on, check in UrbanChat:

1. Flow `1798624284982` is published and sends an approved WhatsApp template.
2. These custom fields exist with exactly these names, as **Text** fields: `Order_id`, `Order_date`,
   `Product name`, `Total quantity`, `Payment mode`, `Total amount`, `address line 1`,
   `address line 2`, `city`, `state`, `pincode`, `country`. `Total amount` is sent without a currency sign
   (`410.00`), so the template must contain it.

To switch it on: deploy this version, add `URBANCHAT_ACCESS_TOKEN` under Environment Variables in Hostinger
(leave the others unchanged), then **Save and redeploy**. Every order confirmed from then on is messaged.
To switch it off: remove the variable and redeploy. Never put the token in the code, in Git or in a `VITE_`
variable.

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
