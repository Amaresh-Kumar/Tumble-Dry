import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

let serverProc: ChildProcessWithoutNullStreams;
let baseUrl = '';
const TEST_DB_PATH = path.join(os.tmpdir(), `tumbledry-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
const TEST_API_KEY = 'td_test_integration_key_2026';
const TEST_WEBHOOK_SECRET = 'td_test_webhook_secret_2026';

async function startTestServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['server.ts'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '0',
        TUMBLEDRY_DB_PATH: TEST_DB_PATH,
        TUMBLEDRY_SKIP_DEFAULT_USERS: 'true',
        ADMIN_PASSCODE: '',
        INTEGRATION_API_KEY: TEST_API_KEY,
        INTEGRATION_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
        RAZORPAY_KEY_SECRET: '',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    serverProc = proc;

    const timeout = setTimeout(() => {
      reject(new Error('Timed out waiting for server.ts to listen'));
    }, 10_000);

    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/listening on http:\/\/0\.0\.0\.0:(\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });

    proc.on('exit', (code) => {
      if (code && code !== 0) {
        clearTimeout(timeout);
        reject(new Error(`server.ts exited with code ${code}: ${stderr}`));
      }
    });
  });
}

describe('Tumble Dry Enterprise — SQLite Auth, RBAC, Orders & Integration API', () => {
  let adminToken = '';

  before(async () => {
    baseUrl = await startTestServer();
  });

  after(() => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
    }
    for (const ext of ['', '-wal', '-shm']) {
      try {
        if (fs.existsSync(`${TEST_DB_PATH}${ext}`)) {
          fs.unlinkSync(`${TEST_DB_PATH}${ext}`);
        }
      } catch {
        // Ignore cleanup errors on exit
      }
    }
  });

  it('GET /api/health reports operational status and secret readiness', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      status: string;
      service: string;
      integrationsConfigured: { razorpay: boolean; customerAppApi: boolean; webhookSigning: boolean };
    };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'tumble-dry-enterprise');
    assert.equal(body.integrationsConfigured.customerAppApi, true);
    assert.equal(body.integrationsConfigured.webhookSigning, true);
    assert.equal(body.integrationsConfigured.razorpay, false);
  });

  it('requires first-run Super Admin claim and locks setup once claimed', async () => {
    const statusRes = await fetch(`${baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as { adminSetupRequired: boolean; passcodeConfigured: boolean };
    assert.equal(statusBody.adminSetupRequired, true);
    assert.equal(statusBody.passcodeConfigured, false);

    const claimRes = await fetch(`${baseUrl}/api/auth/setup-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Store Administrator',
        identifier: 'admin',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(claimRes.status, 201);
    const claimBody = (await claimRes.json()) as { token: string; user: { role: string; email: string } };
    assert.ok(claimBody.token);
    assert.equal(claimBody.user.role, 'Super Admin');
    adminToken = claimBody.token;

    const secondClaim = await fetch(`${baseUrl}/api/auth/setup-admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Attacker',
        identifier: 'attacker',
        password: 'Password1234!',
      }),
    });
    assert.equal(secondClaim.status, 409);
  });

  it('authenticates valid credentials and rejects bad passwords', async () => {
    const badRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: 'wrong-password' }),
    });
    assert.equal(badRes.status, 401);

    const okRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: 'StrongPassword123!' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { token: string; user: { role: string } };
    assert.ok(okBody.token);
    assert.equal(okBody.user.role, 'Super Admin');
    adminToken = okBody.token;
  });

  it('rejects unauthenticated staff requests on protected endpoints', async () => {
    const broadcastRes = await fetch(`${baseUrl}/api/events/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'order:created', payload: {} }),
    });
    assert.equal(broadcastRes.status, 401);

    const exportRes = await fetch(`${baseUrl}/api/reports/export-csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'test', headers: ['a'], rows: [['1']] }),
    });
    assert.equal(exportRes.status, 401);
  });

  it('seeds SQLite workspace, returns Doddathoguru branch & orders, and creates new order + invoice', async () => {
    const seedRes = await fetch(`${baseUrl}/api/seed`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(seedRes.status, 200);
    const seedBody = (await seedRes.json()) as { seeded: boolean };
    assert.equal(seedBody.seeded, true);

    const wsRes = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(wsRes.status, 200);
    const ws = (await wsRes.json()) as {
      isSeeded: boolean;
      branches: Array<{ code: string; address: string }>;
      orders: Array<{ orderNumber: string }>;
    };
    assert.equal(ws.isSeeded, true);
    assert.ok(ws.branches.some((b) => b.code === 'BLR-DDG-01' && b.address.includes('Doddathoguru')));
    assert.equal(ws.orders.length, 4);

    const createOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        orderNumber: 'TD-20261214-9901',
        branchId: 'branch_ddg_01',
        customerId: 'cust_01',
        customerName: 'Vikram Menon',
        customerPhone: '+91 9845099887',
        stage: 'Order Created',
        exceptionStatus: 'None',
        priority: 'Express',
        serviceSummary: 'Wash & Steam Iron',
        weightKg: 3.5,
        garmentCount: 8,
        items: [{ garmentType: 'Shirt', serviceName: 'Wash & Steam Iron', quantity: 8, weightKg: 3.5, unitPrice: 129, total: 451.5 }],
        subtotal: 451.5,
        taxAmount: 81.27,
        discountAmount: 0,
        totalAmount: 532.77,
        paidAmount: 0,
        paymentStatus: 'Pending',
        sourceChannel: 'Walk-In',
        customerVisibleTracking: true,
      }),
    });
    assert.equal(createOrderRes.status, 201);
    const orderCreated = (await createOrderRes.json()) as { orderId: string; invoiceId: string };
    assert.ok(orderCreated.orderId);
    assert.ok(orderCreated.invoiceId);
  });

  it('enforces 3-role RBAC boundaries for Admin and strict isolation for self-registered Customer accounts', async () => {
    // 1. Super Admin provisions an Admin account
    const adminCreateRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identifier: 'store_admin',
        password: 'AdminPassword123!',
        displayName: 'Store Admin',
        role: 'Admin',
      }),
    });
    assert.equal(adminCreateRes.status, 201);

    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'store_admin', password: 'AdminPassword123!' }),
    });
    assert.equal(adminLoginRes.status, 200);
    const { token: opsAdminToken } = (await adminLoginRes.json()) as { token: string; user: { role: string } };

    // Admin can access operational workspace data, but employees directory & auditLogs remain empty
    const adminWsRes = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Authorization: `Bearer ${opsAdminToken}` },
    });
    assert.equal(adminWsRes.status, 200);
    const adminWs = (await adminWsRes.json()) as { orders: unknown[]; users: unknown[]; auditLogs: unknown[] };
    assert.ok(adminWs.orders.length >= 4);
    assert.equal(adminWs.users.length, 0);
    assert.equal(adminWs.auditLogs.length, 0);

    // Admin CANNOT access Employees endpoints (creating or modifying any user account) or mutate settings
    const deniedStaffCreateByAdmin = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opsAdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        identifier: 'rogue_user',
        password: 'Password123!',
        displayName: 'Denied User',
        role: 'Customer',
      }),
    });
    assert.equal(deniedStaffCreateByAdmin.status, 403);

    const createdAdminData = (await adminCreateRes.json()) as { user: { id: string } };
    const deniedStaffPatchByAdmin = await fetch(`${baseUrl}/api/staff/${createdAdminData.user.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${opsAdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ attendanceStatus: 'Clocked Out' }),
    });
    assert.equal(deniedStaffPatchByAdmin.status, 403);

    const deniedSettingsUpdate = await fetch(`${baseUrl}/api/docs/settings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opsAdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'businessConfig',
        data: { businessName: 'Unauthorized Change' },
      }),
    });
    assert.equal(deniedSettingsUpdate.status, 403);

    // 2. Customer self-registers via public registration endpoint
    const custRegRes = await fetch(`${baseUrl}/api/auth/register-customer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'ananya_customer',
        password: 'CustomerPassword123!',
        displayName: 'Ananya Rao',
        phone: '+91 9845011111',
        address: 'Doddathoguru, Bengaluru 560100',
      }),
    });
    assert.equal(custRegRes.status, 201);
    const custRegBody = (await custRegRes.json()) as { token: string; user: { uid: string; role: string } };
    assert.equal(custRegBody.user.role, 'Customer');
    const customerToken = custRegBody.token;

    // Customer workspace is strictly isolated: sees branches/services, ZERO seeded orders/customers/expenses/users/auditLogs
    const custWsBefore = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(custWsBefore.status, 200);
    const custDataBefore = (await custWsBefore.json()) as {
      branches: unknown[];
      services: unknown[];
      orders: Array<{ orderNumber: string }>;
      customers: unknown[];
      expenses: unknown[];
      users: unknown[];
      auditLogs: unknown[];
    };
    assert.ok(custDataBefore.branches.length >= 1);
    assert.ok(custDataBefore.services.length >= 5);
    assert.equal(custDataBefore.orders.length, 0);
    assert.equal(custDataBefore.customers.length, 0);
    assert.equal(custDataBefore.expenses.length, 0);
    assert.equal(custDataBefore.users.length, 0);
    assert.equal(custDataBefore.auditLogs.length, 0);

    // Customer places their own pickup order
    const custOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        orderNumber: 'TD-20261214-7777',
        branchId: 'branch_ddg_01',
        customerId: 'spoofed_id',
        customerName: 'Ananya Rao',
        customerPhone: '+91 9845011111',
        stage: 'Completed',
        exceptionStatus: 'Cancelled',
        priority: 'Standard',
        serviceSummary: 'Wash & Fold',
        weightKg: 3,
        garmentCount: 6,
        items: [{ garmentType: 'Mixed', serviceName: 'Wash & Fold', quantity: 6, weightKg: 3, unitPrice: 99, total: 297 }],
        subtotal: 297,
        taxAmount: 53.46,
        discountAmount: 0,
        totalAmount: 350.46,
        paidAmount: 350.46,
        paymentStatus: 'Paid',
        sourceChannel: 'Walk-In',
        customerVisibleTracking: true,
      }),
    });
    assert.equal(custOrderRes.status, 201);
    const custOrderCreated = (await custOrderRes.json()) as { orderId: string };

    // Customer now sees ONLY their own order (with server-enforced stage 'Order Created' & paymentStatus 'Pending')
    const custWsAfter = await fetch(`${baseUrl}/api/workspace`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    const custDataAfter = (await custWsAfter.json()) as {
      orders: Array<{ id: string; orderNumber: string; stage: string; paymentStatus: string }>;
    };
    assert.equal(custDataAfter.orders.length, 1);
    assert.equal(custDataAfter.orders[0].orderNumber, 'TD-20261214-7777');
    assert.equal(custDataAfter.orders[0].stage, 'Order Created');
    assert.equal(custDataAfter.orders[0].paymentStatus, 'Pending');

    // Customer can view their own order history, but gets 403 on another customer's order history
    const ownHistRes = await fetch(`${baseUrl}/api/orders/${custOrderCreated.orderId}/history`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(ownHistRes.status, 200);

    const otherHistRes = await fetch(`${baseUrl}/api/orders/ord_td_1001/history`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(otherHistRes.status, 403);

    // Customer receives 403 on all staff/admin mutations
    const deniedStaffCreate = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'hacker', password: 'Password123!', displayName: 'Hacker', role: 'Admin' }),
    });
    assert.equal(deniedStaffCreate.status, 403);

    const deniedSeed = await fetch(`${baseUrl}/api/seed`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(deniedSeed.status, 403);

    const deniedStagePatch = await fetch(`${baseUrl}/api/orders/${custOrderCreated.orderId}/stage`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${customerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ newStage: 'Washing' }),
    });
    assert.equal(deniedStagePatch.status, 403);

    const deniedServiceCreate = await fetch(`${baseUrl}/api/docs/services`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { name: 'Free Service', basePrice: 0 } }),
    });
    assert.equal(deniedServiceCreate.status, 403);

    const deniedBroadcast = await fetch(`${baseUrl}/api/events/broadcast`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'order:updated', payload: {} }),
    });
    assert.equal(deniedBroadcast.status, 403);

    const deniedCsvExport = await fetch(`${baseUrl}/api/reports/export-csv`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${customerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'leak', headers: ['a'], rows: [['1']] }),
    });
    assert.equal(deniedCsvExport.status, 403);
  });

  it('enforces API key auth on GET /api/v1/integration/catalog and returns Doddathoguru catalog', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/integration/catalog`);
    assert.equal(unauth.status, 401);

    const ok = await fetch(`${baseUrl}/api/v1/integration/catalog`, {
      headers: { 'X-TumbleDry-API-Key': TEST_API_KEY },
    });
    assert.equal(ok.status, 200);
    const data = (await ok.json()) as { branchCode: string; services: unknown[] };
    assert.equal(data.branchCode, 'BLR-DDG-01');
    assert.ok(data.services.length >= 5);
  });

  it('enforces idempotency deduplication on POST /api/v1/integration/orders', async () => {
    const payload = {
      externalOrderId: 'CUST-APP-8812',
      customerName: 'Ananya Rao',
      customerPhone: '+91 9845011223',
      address: 'Bettadasanapura Main Rd, Doddathoguru, Bengaluru 560100',
      branchCode: 'BLR-DDG-01',
      serviceCode: 'WI-PRO',
      weightKg: 4.5,
      garmentCount: 12,
      priority: 'Express',
    };

    const first = await fetch(`${baseUrl}/api/v1/integration/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TumbleDry-API-Key': TEST_API_KEY,
        'Idempotency-Key': 'idem-key-8812',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(first.status, 201);
    const firstBody = (await first.json()) as { status: string; orderNumber: string };
    assert.equal(firstBody.status, 'accepted');
    assert.match(firstBody.orderNumber, /^TD-\d{8}-\d{4}$/);

    const duplicate = await fetch(`${baseUrl}/api/v1/integration/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TumbleDry-API-Key': TEST_API_KEY,
        'Idempotency-Key': 'idem-key-8812',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(duplicate.status, 200);
    const dupBody = (await duplicate.json()) as { status: string; orderNumber: string };
    assert.equal(dupBody.status, 'duplicate_ignored');
    assert.equal(dupBody.orderNumber, firstBody.orderNumber);
  });

  it('verifies HMAC-SHA256 signatures on POST /api/v1/integration/webhooks/payment', async () => {
    const rawPayload = JSON.stringify({
      paymentId: 'pay_test_991',
      externalOrderId: 'CUST-APP-8812',
      amount: 685,
      status: 'captured',
    });

    const badSig = await fetch(`${baseUrl}/api/v1/integration/webhooks/payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TumbleDry-Signature': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
      },
      body: rawPayload,
    });
    assert.equal(badSig.status, 401);

    const validHmac = crypto.createHmac('sha256', TEST_WEBHOOK_SECRET).update(rawPayload).digest('hex');
    const goodSig = await fetch(`${baseUrl}/api/v1/integration/webhooks/payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-TumbleDry-Signature': `sha256=${validHmac}`,
      },
      body: rawPayload,
    });
    assert.equal(goodSig.status, 200);
    const body = (await goodSig.json()) as { verified: boolean; status: string };
    assert.equal(body.verified, true);
    assert.equal(body.status, 'processed');
  });
});
