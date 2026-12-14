# Tumble Dry Enterprise — API & WebSocket Reference

## Authentication
- **Staff Web & Mobile REST Endpoints**: Require `Authorization: Bearer <Session_Token>` issued by `POST /api/auth/setup-admin` or `POST /api/auth/login` and held in memory on the client.
- **Customer App Adapter Endpoints**: Require `X-TumbleDry-API-Key` matching `INTEGRATION_API_KEY` (or `X-TumbleDry-Signature: sha256=<hex>` for webhooks using `INTEGRATION_WEBHOOK_SECRET`).

## Authentication & Staff REST Endpoints

### `GET /api/auth/status`
Returns `{ adminSetupRequired: boolean, passcodeConfigured: boolean }`. When no Super Admin exists and `ADMIN_PASSCODE` is unset, `adminSetupRequired` is `true` so the first operator can claim an admin username and password via the setup form.

### `POST /api/auth/setup-admin`
Creates the initial `Super Admin` account in SQLite (`scrypt` password hash) and returns `{ token, user }`. Returns `409 Conflict` once a Super Admin exists or if `ADMIN_PASSCODE` is configured.

### `POST /api/auth/login`, `POST /api/auth/register-customer`, `POST /api/auth/logout`, & `GET /api/auth/me`
Authenticates `Super Admin`, `Admin`, or `Customer` credentials (or `admin` with `ADMIN_PASSCODE` when configured), allows public self-registration of `Customer` accounts, and manages revocable HMAC-SHA256 session tokens.

### `POST /api/staff` & `PATCH /api/staff/:id`
Protected by server-side RBAC (`Super Admin` or `Admin`). Provisions `Super Admin` (Super Admin only), `Admin`, or `Customer` accounts with username/email + password and updates roles, active status, branch assignment, and attendance.

## Operational REST Endpoints

### `GET /api/health`
Public health check returning WebSocket client count and boolean configuration status for external secrets (`razorpay`, `customerAppApi`, `webhookSigning`).

### `GET /api/workspace` & `POST /api/seed`
Auth: Bearer Session. Returns RBAC-filtered operational collections from SQLite (`orders`, `branches`, `customers`, `services`, `machines`, `productionBatches`, `logisticsTasks`, `inventory`, `purchaseOrders`, `invoices`, `payments`, `expenses`, `notifications`, `auditLogs`). Admins may call `POST /api/seed` to populate Doddathoguru flagship sample data.

### `POST /api/orders`, `PATCH /api/orders/:id/stage`, `GET /api/orders/:id/history`
Auth: Bearer Session + RBAC check. Creates orders alongside GST invoices in an atomic SQLite transaction, advances the 17-stage workflow, records immutable history rows, and fans out WebSocket notifications.

### `POST /api/events/broadcast` & `GET /api/realtime/presence`
Auth: Bearer Session (`rateLimit`: 120 req/min). Broadcasts validated operational events over `/ws` and lists active WebSocket sessions.

### `POST /api/payments/verify`
Auth: Bearer Session. Verifies Razorpay HMAC-SHA256 signature (`razorpayOrderId|razorpayPaymentId`) using server-side `RAZORPAY_KEY_SECRET`. Returns `503 { configured: false }` when `RAZORPAY_KEY_SECRET` is not set.

### `POST /api/reports/export-csv`
Auth: Bearer Session. Generates downloadable CSV exports with formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed safely).

### `GET /api/v1/integration/schema`, `GET /api/v1/integration/catalog`, `POST /api/v1/integration/orders`, `POST /api/v1/integration/webhooks/payment`, `POST /api/v1/integration/test`
Versioned Customer App Integration Adapter protected by `X-TumbleDry-API-Key`, `Idempotency-Key` deduplication, and `X-TumbleDry-Signature` HMAC-SHA256 verification.

## WebSocket Protocol (`ws[s]://<host>/ws`)
1. Client connects to `/ws` and sends within 10 seconds:
   ```json
   { "type": "auth", "token": "<Session_Token>", "role": "Admin" }
   ```
2. Server verifies the HMAC-SHA256 session token and replies with `ws:connected`.
3. Subsequent domain broadcasts arrive as:
   ```json
   { "event": "order:updated", "payload": { "orderNumber": "TD-..." }, "actorEmail": "...", "timestamp": "..." }
   ```
