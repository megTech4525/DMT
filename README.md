# DMT BOOK HUB

Online bookstore: customers browse books by section, order, and pay with **Paystack** or **direct bank transfer**. The owner gets a **WhatsApp alert** for every paid order, and customers can **chat the seller on WhatsApp** from any page.

```
backend/   Go API (net/http + SQLite, no external DB needed)
frontend/  Next.js store + admin dashboard (proxies /api and /uploads to the Go API)
```

## Run it locally

Requirements: Go 1.22+ and Node 20+.

```bash
# 1. API
cd backend
# create backend/.env with the settings listed under "Configuration" below
go run .                    # http://localhost:8080

# 2. Website (in a second terminal)
cd frontend
npm install
npm run dev                 # http://localhost:3000
```

- Store: http://localhost:3000
- Admin: http://localhost:3000/admin (password = `ADMIN_PASSWORD`)

## Configuration

The API reads `backend/.env` (or real environment variables). `.env` files are git-ignored: never commit them.
Write one `KEY=value` per line.

| Variable | Required | What it is |
|---|---|---|
| `ADMIN_PASSWORD` | yes | Password for `/admin`. Use a long, unique one. |
| `ADMIN_SECRET` | production | Long random string that signs admin logins (e.g. `openssl rand -hex 32`). |
| `PAYSTACK_SECRET_KEY` | for card payments | Paystack secret key (`sk_test_…` while testing). |
| `BANK_NAME`, `BANK_ACCOUNT_NUMBER`, `BANK_ACCOUNT_NAME` | for bank transfer | Account shown to buyers who pay by transfer. |
| `OWNER_WHATSAPP_NUMBER` | yes | Number that receives order alerts, international format without `+`. |
| `STORE_WHATSAPP_NUMBER` | no | Number customers chat with (defaults to the owner number). |
| `WHATSAPP_PROVIDER` | no | `log` (default), `callmebot` or `cloud`. |
| `CALLMEBOT_API_KEY` | if callmebot | Key CallMeBot sends you. |
| `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_CLOUD_PHONE_NUMBER_ID`, `WHATSAPP_CLOUD_TEMPLATE` | if cloud | Meta WhatsApp Cloud API credentials and approved template name. |
| `WHATSAPP_CLOUD_TEMPLATE_LANG`, `WHATSAPP_CLOUD_API_VERSION` | no | Defaults `en` and `v23.0`. |
| `FRONTEND_URL` | production | Public URL of the website (default `http://localhost:3000`). |
| `PORT`, `DB_PATH`, `UPLOAD_DIR`, `BRAND_NAME` | no | Defaults `8080`, `dmtbookhub.db`, `uploads`, `DMT BOOK HUB`. |
| `SEED_SAMPLE_DATA` | no | `true` (default) adds sample sections and books to a new database. |

The website needs only `BACKEND_URL` (default `http://localhost:8080`), e.g. in `frontend/.env.local`.

The first run creates `dmtbookhub.db` with sample sections and books. Delete or edit them from the admin, or set `SEED_SAMPLE_DATA=false` before the first run.

## How orders flow

**Paystack**
1. The customer checks out. The API creates the order (it takes prices from the database, never from the browser) and starts a Paystack payment.
2. The customer pays on Paystack and comes back to `/order/<ref>`. The API checks the payment with Paystack.
3. The Paystack **webhook** confirms it too, so the order is marked paid even if the customer closes the tab.
4. The order is marked **Paid**, stock goes down, and the owner gets a WhatsApp message.

**Bank transfer**
1. The customer checks out and sees your account number, the amount, and the order reference to use as narration.
2. They click **"I've made the transfer"**. The owner gets a WhatsApp alert saying "please confirm you received the money".
3. In **Admin → Orders**, click **Confirm payment** when the money arrives. The order is marked Paid and stock goes down.

Later you can move orders to **Shipped**, **Delivered** or **Cancelled**. In the admin, each order has a WhatsApp link to message that customer.

## Setting up Paystack

1. In the Paystack dashboard → Settings → API Keys & Webhooks, copy the **secret key** into `PAYSTACK_SECRET_KEY` (start with `sk_test_...`).
2. Set the **Webhook URL** to `https://<your-api-domain>/api/paystack/webhook`. On your local machine the webhook can't reach you, but the redirect-back check still confirms payments.
3. When you're ready to take real payments, switch to `sk_live_...`.

## Setting up WhatsApp order alerts

Set `OWNER_WHATSAPP_NUMBER` in international format without `+`, e.g. `234XXXXXXXXXX`. Then pick `WHATSAPP_PROVIDER`:

| Provider | Setup | Notes |
|---|---|---|
| `log` | none | Alerts are only printed in the API console. Good for testing. |
| `callmebot` | Free. Send the activation message from the owner's phone as described at callmebot.com, then put the key in `CALLMEBOT_API_KEY`. | Fastest way to start. Can only message the number that registered. |
| `cloud` | Meta WhatsApp Business Cloud API: `WHATSAPP_CLOUD_TOKEN` and `WHATSAPP_CLOUD_PHONE_NUMBER_ID`. | Official and most reliable. Create and get approval for a **utility template** with one body variable, e.g. `New order: {{1}}`, and set `WHATSAPP_CLOUD_TEMPLATE` to its name. The business sending number must be different from the owner's number. |

The "Chat with us" buttons use `STORE_WHATSAPP_NUMBER` (or the owner number if it's not set) through `wa.me` links. They need no API.

## Deploying

- **API:** `go build -o dmtbookhub .` gives a single binary. Run it on any VPS (or Render/Railway/Fly with a persistent disk for `dmtbookhub.db` and `uploads/`). Set `FRONTEND_URL` to your website's address, because Paystack's return link uses it, and set a long random `ADMIN_SECRET`.
- **Website:** deploy `frontend/` to Vercel (or `npm run build && npm start`), with `BACKEND_URL=https://<your-api-domain>`.
- Use HTTPS for both. Back up `dmtbookhub.db` and `uploads/` regularly.
