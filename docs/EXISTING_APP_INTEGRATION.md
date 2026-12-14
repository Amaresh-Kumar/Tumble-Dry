# Integrating the Existing Tumble Dry Customer-Facing App

## 1. Compatibility & Repository Inspection Strategy
Because the existing customer-facing application runs as a separate deployment, this management platform provides a versioned, backward-compatible **Integration Adapter Layer** (`/api/v1/integration/*`) without altering customer-facing booking flows.

When connecting the existing customer repository:
1. **Service Catalog Sync (`GET /api/v1/integration/catalog`)**: Point the customer app's catalog fetcher to this endpoint using `X-TumbleDry-API-Key` so dynamic pricing, GST rates, and Doddathoguru flagship branch details stay synchronized.
2. **Order Ingestion (`POST /api/v1/integration/orders`)**: Forward customer bookings with a deterministic `Idempotency-Key` (typically the customer app's order UUID). Repeated retries return `200 duplicate_ignored` instead of creating duplicate plant orders.
3. **Payment Webhooks (`POST /api/v1/integration/webhooks/payment`)**: Sign payment capture events with `X-TumbleDry-Signature: sha256=<HMAC_SHA256_HEX>` using `INTEGRATION_WEBHOOK_SECRET`.
4. **Live Status Synchronization**: Management updates broadcast via `/ws` and persist to SQLite `orders` & `integrationEvents` for customer-visible tracking timelines.

## 2. Environment Secrets Required for Live Customer App Traffic
Configure these secrets in the server runtime environment:
- `INTEGRATION_API_KEY`: Shared secret verified via `crypto.timingSafeEqual` on `X-TumbleDry-API-Key`.
- `INTEGRATION_WEBHOOK_SECRET`: HMAC-SHA256 secret used to verify inbound webhook signatures.
- `RAZORPAY_KEY_SECRET` (optional): Enables server-side Razorpay payment signature verification on `/api/payments/verify`.

## 3. Built-In Verification Harness
Authenticated administrators can open **Integrations** in the web console and click **Run Adapter Diagnostic** (`POST /api/v1/integration/test`) to verify HMAC signing, idempotency protection, secret configuration status, and live WebSocket broadcast delivery.
