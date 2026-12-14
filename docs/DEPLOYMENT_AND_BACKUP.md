# Deployment, Monitoring & Backup Runbook

## 1. Environment Variables
Define these environment variables in your production container or hosting environment (never commit secrets):
- `PORT=3000`
- `NODE_ENV=production`
- `ADMIN_PASSCODE` (optional): Override passcode enabling `admin` login when set.
- `SESSION_SECRET` (recommended in multi-restart deployments): Secret for signing Bearer session tokens.
- `TUMBLEDRY_DB_PATH` (optional): Path to the SQLite database file (defaults to `data/tumbledry.db`).
- `VITE_GOOGLE_MAPS_API_KEY`: Browser-restricted Google Maps Platform API key.
- `INTEGRATION_API_KEY`: Customer-app API key for `/api/v1/integration/*`.
- `INTEGRATION_WEBHOOK_SECRET`: HMAC-SHA256 webhook verification secret.
- `RAZORPAY_KEY_SECRET` (optional): Server-side Razorpay signature verification key.

## 2. Container Build & Verification
```bash
npm ci
npm run lint
npm test
npm run build
docker build -t tumbledry-enterprise:latest .
docker run -p 3000:3000 -v $(pwd)/data:/app/data --env-file .env tumbledry-enterprise:latest
```

## 3. Automated Backups & Disaster Recovery
- **On-Demand Workspace JSON Snapshot**: Super Admins can export a complete JSON snapshot of orders, customers, branches, invoices, expenses, inventory, and audit logs from **Settings -> Backup & Recovery**.
- **SQLite Database Backups**: Mount `/app/data` on persistent storage and schedule periodic backups of `tumbledry.db` (using SQLite online backup or volume snapshots) to an off-instance backup bucket with 30-day retention.

## 4. Health & Monitoring
- Container readiness probe: `GET /api/health` (returns HTTP 200 with active WebSocket client counts and integration configuration flags).
- Operational auditing: All order creations, stage changes, RBAC role updates, and system configuration edits write immutable entries to `auditLogs`.
