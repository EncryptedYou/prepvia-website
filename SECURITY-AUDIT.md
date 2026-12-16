# PrepVia website security and privacy update

Prepared from a static review of the supplied website source archive. This is not a live penetration test or a guarantee that the deployed site is secure.

## Changes applied

### Privacy and analytics consent
- Added a blocking consent dialog to `index.html` with **Agree** and **Disagree** actions.
- The dialog remains visible until a choice is made; Escape and backdrop clicks do not dismiss it.
- The preference is stored as `prepvia_consent_v1` (`accepted` or `rejected`).
- Google Analytics (`G-6XBM1BSLTY`), Meta Pixel (`1603265484823391`), and PrepVia's browser analytics are initialized/sent only when consent is `accepted`.
- The checkout and success pages check the same consent preference before initializing analytics vendors or sending browser analytics.
- Disagree revokes Google/Meta consent where their libraries are already loaded and clears PrepVia visitor/session attribution identifiers and known first-party analytics cookies.
- A Cookie preferences link is available in the homepage footer so visitors can change their choice.
- The public analytics event API ignores browser events unless the request explicitly carries the granted-consent flag. Server-side payment/order records remain available for fulfilment, fraud prevention, accounting and customer support; they are not Google/Meta advertising events.

### Payment and delivery flow
- Payment amount and package continue to be determined by the server, not the browser.
- Razorpay signature, order, payment status, currency and captured amount are verified server-side.
- Customer name, email and phone used for fulfilment are now read from the server-created Razorpay order notes, rather than trusting the payment-verification browser request.
- Added basic customer-field validation and rate limits for payment-order creation and coupon validation.
- After verified payment, the server persists the delivery job and immediately calls the Activepieces webhook. There is no scheduled polling in this code path.
- The Redis delivery queue remains as a recovery record until Activepieces confirms successful Gmail delivery through `POST /api/delivery-complete`.
- `POST /api/process-deliveries` remains available for an administrator/manual recovery call and must not be scheduled every minute.

### Admin and platform hardening
- Replaced the admin dashboard's `sessionStorage`-stored admin secret with a short-lived, random, Redis-backed session in an `HttpOnly; Secure; SameSite=Strict` cookie.
- Added same-origin checks for browser admin requests, a 15-minute login rate limit, and server-side session expiry (4 hours).
- Added `Cache-Control: no-store` to sensitive API responses.
- Added `X-Permitted-Cross-Domain-Policies: none` and disabled DNS prefetching, while retaining the existing security headers.

## Required deployment and Activepieces steps

1. Deploy this updated project to Vercel and confirm the required environment variables are set in Vercel. Never put Redis, Razorpay, Activepieces or admin secrets in frontend files.
2. Set `CRON_SECRET` to a long, random secret (at least 32 random bytes). Use the same secret in the Activepieces secret/connection used for the delivery-completion callback.
3. In the Activepieces flow, keep the Catch Webhook trigger and Gmail Send Email action. After Gmail reports success, add an HTTP Request action:
   - Method: `POST`
   - URL: `https://prepvia.shop/api/delivery-complete`
   - Header: `Authorization: Bearer <the CRON_SECRET stored as an Activepieces secret>`
   - Header: `Content-Type: application/json`
   - JSON body: `{"payment_id":"<payment_id received by the webhook>"}`
   Map the payment ID from the incoming webhook data; do not type a real payment ID into the flow.
4. Disable the old one-minute Schedule Trigger flow. Do not delete the flow until the new webhook and callback have been tested.
5. If an email fails, leave the queue item pending and use the protected manual `POST /api/process-deliveries` endpoint when you choose to retry. Do not add an automatic minute-based schedule.
6. Test one low-value/test payment or Razorpay test-mode payment end-to-end. Confirm the correct package email arrives, then confirm the queue item is removed after the completion callback.

## Remaining review notes

- Browser UI, consent selection and third-party analytics tags necessarily execute in the visitor's browser. Payment verification, price calculation, package-link selection, queue persistence and admin authorization are server-side. A website cannot literally run every visual interaction server-side.
- The Activepieces flow itself is outside this ZIP. The completion callback step must be added there; until it is added, delivery jobs intentionally remain in Redis even after Activepieces accepts the webhook.
- A successful Activepieces webhook response means the flow accepted the event, not that Gmail delivered the message. The callback is the delivery-completion signal.
- Confirm that `ADMIN_SECRET`, `RAZORPAY_KEY_SECRET`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `ACTIVEPIECES_WEBHOOK_URL`, `CRON_SECRET`, and all three `DRIVE_LINK_*` variables are configured only in Vercel environment settings. Rotate any secret that has ever been committed or shared publicly.
- The current admin login is protected by a server-side HttpOnly session. Ensure HTTPS is enforced on the production domain so the Secure cookie is always sent.
- A strict Content-Security-Policy was not added because this site currently uses inline scripts/styles and third-party checkout/media resources; a policy should be introduced after a deliberate nonce/hash and allowlist migration to avoid breaking checkout.
- Perform a live deployment review (headers, dependency review, Vercel environment settings, Redis permissions, Razorpay test transactions and Activepieces delivery tests) before treating this as a completed security certification.
