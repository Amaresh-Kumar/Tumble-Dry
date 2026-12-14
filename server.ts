import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';
import {
  ALLOWED_COLLECTIONS,
  db,
  deleteRecord,
  getRecord,
  insertOrderHistory,
  listOrderHistory,
  listRecords,
  upsertRecord,
} from './server/db.ts';
import {
  authenticateUser,
  bootstrapDefaultUsers,
  createStaffAccount,
  findUserById,
  getAuthStatus,
  issueSessionToken,
  listStaffUsers,
  revokeSessionToken,
  updateStaffAccount,
  verifySessionToken,
} from './server/auth.ts';
import { seedEnterpriseDatabase } from './server/seed.ts';
import { getPermissionsForRole } from './src/lib/rbac.ts';
import { ORDER_STAGES, type Order, type StaffUser, type UserRole } from './src/shared/types.ts';
import { sanitizeCsvCell } from './src/shared/utils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory fallback only if env secret is not set (never persisted/logged)
const EPHEMERAL_WEBHOOK_SECRET = process.env.INTEGRATION_WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex');
const CONFIGURED_INTEGRATION_API_KEY = process.env.INTEGRATION_API_KEY || '';
const CONFIGURED_RAZORPAY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';

interface AuthRequest extends Request {
  user?: StaffUser;
  tokenJti?: string;
}

// --- Sliding-Window In-Memory Rate Limiter ---
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const record = rateLimitStore.get(key);
    if (!record || record.resetAt < now) {
      rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (record.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    record.count += 1;
    next();
  };
}

// --- Server-Side Bearer Token Authentication Middleware ---
function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token' });
    return;
  }
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
    return;
  }
  const user = findUserById(claims.uid);
  if (!user || !user.active) {
    res.status(401).json({ error: 'Unauthorized: Account inactive or not found' });
    return;
  }
  req.user = user;
  req.tokenJti = claims.jti;
  next();
}

// --- Integration API Key / HMAC Verification ---
function verifyHmacSignature(rawBody: string, signatureHeader: string | undefined, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '').trim();
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
}

function requireIntegrationAuth(req: Request, res: Response, next: NextFunction): void {
  const apiKey = req.header('X-TumbleDry-API-Key') || '';
  if (!CONFIGURED_INTEGRATION_API_KEY) {
    res.status(503).json({
      error: 'Integration API key is not configured on this environment. Set INTEGRATION_API_KEY in Secrets.',
      configured: false,
    });
    return;
  }
  const keyBuf = Buffer.from(apiKey, 'utf8');
  const expectedBuf = Buffer.from(CONFIGURED_INTEGRATION_API_KEY, 'utf8');
  if (keyBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(keyBuf, expectedBuf)) {
    res.status(401).json({ error: 'Invalid integration API key' });
    return;
  }
  next();
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

function writeAudit(user: StaffUser, action: string, resourceType: string, resourceId: string, summary: string) {
  upsertRecord('auditLogs', makeId('aud'), {
    actorUid: user.uid,
    actorEmail: user.email,
    actorRole: user.role,
    action: action.slice(0, 80),
    resourceType: resourceType.slice(0, 60),
    resourceId: resourceId.slice(0, 128),
    summary: summary.slice(0, 300),
  });
}

// --- Idempotency Registry (Duplicate Order Prevention) ---
const processedExternalOrders = new Map<string, { orderNumber: string; receivedAt: string }>();

// --- WebSocket Connected Clients ---
interface AuthenticatedSocket {
  ws: WebSocket;
  uid: string;
  email: string;
  role: string;
  connectedAt: string;
}

const activeSockets = new Set<AuthenticatedSocket>();

function broadcastRealtimeEvent(event: string, payload: Record<string, unknown>, actorEmail?: string) {
  const message = JSON.stringify({
    event,
    payload,
    actorEmail: actorEmail || 'system',
    timestamp: new Date().toISOString(),
  });
  for (const client of activeSockets) {
    if (client.ws.readyState === client.ws.OPEN) {
      client.ws.send(message);
    }
  }
}

function canMutateCollection(role: UserRole, collection: string): boolean {
  if (role === 'Super Admin') return true;
  if (role === 'Admin') {
    return collection !== 'settings';
  }
  return false;
}

async function createServer() {
  const bootstrapped = bootstrapDefaultUsers();
  if (bootstrapped) {
    upsertRecord('customers', bootstrapped.customer.uid, {
      name: bootstrapped.customer.displayName,
      phone: bootstrapped.customer.phone || '+91 98450 11223',
      email: bootstrapped.customer.email,
      primaryAddress: 'Doddathoguru, Bengaluru 560100',
      secondaryAddress: '',
      segment: 'New',
      membershipPlan: 'None',
      loyaltyPoints: 50,
      lifetimeValue: 0,
      totalOrders: 0,
      preferences: '',
      complaintsCount: 0,
      rating: 5,
      branchId: 'branch_ddg_01',
    });
    seedEnterpriseDatabase(bootstrapped.superAdmin);
  }

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public Health Endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'tumble-dry-enterprise',
      activeWsClients: activeSockets.size,
      integrationsConfigured: {
        razorpay: Boolean(CONFIGURED_RAZORPAY_SECRET),
        customerAppApi: Boolean(CONFIGURED_INTEGRATION_API_KEY),
        webhookSigning: Boolean(process.env.INTEGRATION_WEBHOOK_SECRET),
      },
    });
  });

  // --- Authentication Endpoints (Custom Server-Side Auth with scrypt + Bearer Tokens) ---
  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthStatus());
  });

  const setupAdminSchema = z.object({
    identifier: z.string().min(3).max(120),
    password: z.string().min(8).max(128),
    displayName: z.string().min(2).max(100),
  });

  app.post('/api/auth/setup-admin', rateLimit(15, 60_000), (req, res) => {
    const status = getAuthStatus();
    if (!status.adminSetupRequired) {
      res.status(409).json({ error: 'Super Admin account has already been claimed or ADMIN_PASSCODE is configured.' });
      return;
    }
    const parsed = setupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid username/email, display name, and a password of at least 8 characters.' });
      return;
    }
    try {
      const user = createStaffAccount({
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        displayName: parsed.data.displayName,
        role: 'Super Admin',
      });
      writeAudit(user, 'SUPER_ADMIN_CLAIMED', 'users', user.id, `Claimed initial Super Admin account (${user.email})`);
      const token = issueSessionToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Setup failed' });
    }
  });

  const loginSchema = z.object({
    identifier: z.string().min(2).max(120),
    password: z.string().min(1).max(128),
  });

  app.post('/api/auth/login', rateLimit(30, 60_000), (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username/email and password are required.' });
      return;
    }
    const user = authenticateUser(parsed.data.identifier, parsed.data.password);
    if (!user) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }
    const token = issueSessionToken(user);
    res.json({ token, user });
  });

  const registerCustomerSchema = z.object({
    identifier: z.string().min(3).max(120),
    password: z.string().min(8).max(128),
    displayName: z.string().min(2).max(100),
    phone: z.string().min(5).max(40).optional(),
    address: z.string().max(300).optional(),
  });

  app.post('/api/auth/register-customer', rateLimit(20, 60_000), (req, res) => {
    const parsed = registerCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid username/email, name, and a password of at least 8 characters.' });
      return;
    }
    try {
      const user = createStaffAccount({
        identifier: parsed.data.identifier,
        password: parsed.data.password,
        displayName: parsed.data.displayName,
        phone: parsed.data.phone || '',
        role: 'Customer',
      });
      upsertRecord('customers', user.uid, {
        name: user.displayName,
        phone: user.phone || '+91 90000 00000',
        email: user.email,
        primaryAddress: parsed.data.address?.trim() || 'Doddathoguru, Bengaluru 560100',
        secondaryAddress: '',
        segment: 'New',
        membershipPlan: 'None',
        loyaltyPoints: 50,
        lifetimeValue: 0,
        totalOrders: 0,
        preferences: '',
        complaintsCount: 0,
        rating: 5,
        branchId: 'branch_ddg_01',
      });
      writeAudit(user, 'CUSTOMER_REGISTERED', 'users', user.id, `Registered customer account (${user.email})`);
      const token = issueSessionToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Customer registration failed' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthRequest, res) => {
    if (req.tokenJti) {
      revokeSessionToken(req.tokenJti);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.user });
  });

  // --- User Directory & Account Provisioning (Super Admin & Admin) ---
  const createStaffSchema = z.object({
    identifier: z.string().min(3).max(120),
    password: z.string().min(8).max(128),
    displayName: z.string().min(2).max(100),
    role: z.enum(['Super Admin', 'Admin', 'Customer']),
    branchId: z.string().max(128).optional(),
    phone: z.string().max(40).optional(),
    shift: z.string().max(80).optional(),
  });

  app.post('/api/staff', rateLimit(30, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin') {
      res.status(403).json({ error: 'Forbidden: Super Admin access required to manage employees.' });
      return;
    }
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid account payload', issues: parsed.error.issues });
      return;
    }
    try {
      const created = createStaffAccount(parsed.data);
      if (created.role === 'Customer') {
        upsertRecord('customers', created.uid, {
          name: created.displayName,
          phone: created.phone || '+91 90000 00000',
          email: created.email,
          primaryAddress: 'Doddathoguru, Bengaluru 560100',
          secondaryAddress: '',
          segment: 'New',
          membershipPlan: 'None',
          loyaltyPoints: 50,
          lifetimeValue: 0,
          totalOrders: 0,
          preferences: '',
          complaintsCount: 0,
          rating: 5,
          branchId: created.branchId || 'branch_ddg_01',
        });
      }
      writeAudit(actor, 'ACCOUNT_CREATED', 'users', created.id, `Created ${created.role} account ${created.email}`);
      res.status(201).json({ user: created });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to create account' });
    }
  });

  const updateStaffSchema = z.object({
    role: z.enum(['Super Admin', 'Admin', 'Customer']).optional(),
    active: z.boolean().optional(),
    attendanceStatus: z.enum(['Clocked In', 'Clocked Out', 'On Leave']).optional(),
    branchId: z.string().max(128).optional(),
    shift: z.string().max(80).optional(),
  });

  app.patch('/api/staff/:id', rateLimit(60, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin') {
      res.status(403).json({ error: 'Forbidden: Super Admin access required to manage employees.' });
      return;
    }
    const parsed = updateStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid account update payload' });
      return;
    }
    const targetId = String(req.params.id);
    const targetUser = findUserById(targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const updated = updateStaffAccount(targetId, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (parsed.data.role) {
      writeAudit(actor, 'USER_ROLE_UPDATED', 'users', updated.id, `Updated ${updated.email} role to ${updated.role}`);
    } else if (parsed.data.active !== undefined) {
      writeAudit(actor, 'USER_STATUS_UPDATED', 'users', updated.id, `${parsed.data.active ? 'Activated' : 'Disabled'} ${updated.email}`);
    }
    res.json({ user: updated });
  });

  // --- Workspace Snapshot & Seeding ---
  app.get('/api/workspace', requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    const effectiveRole = (req.query.previewRole as UserRole | undefined) || actor.role;
    const isOperator = actor.role === 'Super Admin' || actor.role === 'Admin';
    const roleForScope: UserRole =
      actor.role === 'Super Admin'
        ? effectiveRole
        : actor.role === 'Admin'
        ? effectiveRole === 'Customer'
          ? 'Customer'
          : 'Admin'
        : 'Customer';

    const businessSettings = getRecord('settings', 'businessConfig');
    const seedSentinel = getRecord('settings', 'seed_v1');

    if (isOperator && (roleForScope === 'Super Admin' || roleForScope === 'Admin')) {
      res.json({
        branches: listRecords('branches'),
        services: listRecords('services'),
        customers: listRecords('customers'),
        orders: listRecords('orders'),
        machines: listRecords('machines'),
        productionBatches: listRecords('productionBatches'),
        logisticsTasks: listRecords('logisticsTasks'),
        inventory: listRecords('inventory'),
        purchaseOrders: listRecords('purchaseOrders'),
        invoices: listRecords('invoices'),
        payments: listRecords('payments'),
        expenses: listRecords('expenses'),
        notifications: listRecords('notifications'),
        notificationTemplates: listRecords('notificationTemplates'),
        integrationEvents: listRecords('integrationEvents'),
        users: roleForScope === 'Super Admin' ? listStaffUsers() : [],
        auditLogs: roleForScope === 'Super Admin' ? listRecords('auditLogs') : [],
        businessSettings,
        isSeeded: Boolean(seedSentinel),
      });
      return;
    }

    // Strict Customer Isolation: return only public store catalog + orders/invoices belonging to this customer
    const allOrders = listRecords<Order>('orders');
    const myOrders = allOrders
      .filter((o) => o.createdByUid === actor.uid || o.customerId === actor.uid)
      .map((o) => ({ ...o, internalNotes: '' }));
    const myOrderIds = new Set(myOrders.map((o) => o.id));
    const myOrderNumbers = new Set(myOrders.map((o) => o.orderNumber));

    res.json({
      branches: listRecords('branches'),
      services: listRecords('services'),
      customers: [],
      orders: myOrders,
      machines: [],
      productionBatches: [],
      logisticsTasks: listRecords<{ id: string; orderId?: string }>('logisticsTasks').filter((t) =>
        myOrderIds.has(String(t.orderId || ''))
      ),
      inventory: [],
      purchaseOrders: [],
      invoices: listRecords<{ id: string; orderId?: string }>('invoices').filter((inv) =>
        myOrderIds.has(String(inv.orderId || ''))
      ),
      payments: listRecords<{ id: string; orderId?: string }>('payments').filter((p) =>
        myOrderIds.has(String(p.orderId || ''))
      ),
      expenses: [],
      notifications: listRecords<{ id: string; orderNumber?: string }>('notifications').filter((n) =>
        myOrderNumbers.has(String(n.orderNumber || ''))
      ),
      notificationTemplates: [],
      integrationEvents: [],
      users: [],
      auditLogs: [],
      businessSettings,
      isSeeded: Boolean(seedSentinel),
    });
  });

  app.post('/api/seed', rateLimit(10, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Only Super Admin or Admin can initialize workspace data.' });
      return;
    }
    const created = seedEnterpriseDatabase(actor);
    broadcastRealtimeEvent('order:created', { seeded: created }, actor.email);
    res.json({ seeded: created });
  });

  // --- Orders & Immutable History ---
  app.get('/api/orders/:id/history', requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    const orderId = String(req.params.id);
    const order = getRecord<Order>('orders', orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin' && order.createdByUid !== actor.uid && order.customerId !== actor.uid) {
      res.status(403).json({ error: 'Forbidden: You can only view your own order history.' });
      return;
    }
    res.json({ history: listOrderHistory(orderId) });
  });

  const createOrderSchema = z.object({
    orderNumber: z.string().min(4).max(60),
    branchId: z.string().min(1).max(128),
    customerId: z.string().min(1).max(128),
    customerName: z.string().min(1).max(120),
    customerPhone: z.string().min(3).max(40),
    stage: z.string().min(1).max(80),
    exceptionStatus: z.enum(['None', 'On Hold', 'Delayed', 'Cancelled', 'Reprocessing Required', 'Refund Requested']),
    priority: z.enum(['Standard', 'Express', 'Same-Day VIP']),
    serviceSummary: z.string().min(1).max(300),
    weightKg: z.number().min(0).max(1000),
    garmentCount: z.number().int().min(1).max(1000),
    items: z.array(z.record(z.string(), z.unknown())).min(1),
    specialInstructions: z.string().max(500).optional(),
    stainNotes: z.string().max(500).optional(),
    assignedEmployeeName: z.string().max(120).optional(),
    expectedCompletionAt: z.string().max(80).optional(),
    subtotal: z.number().min(0),
    taxAmount: z.number().min(0),
    discountAmount: z.number().min(0),
    totalAmount: z.number().min(0),
    paidAmount: z.number().min(0),
    paymentStatus: z.enum(['Pending', 'Partial', 'Paid', 'Refunded']),
    sourceChannel: z.enum(['Walk-In', 'Customer App', 'Phone', 'Corporate']),
    externalOrderId: z.string().max(128).optional(),
    internalNotes: z.string().max(500).optional(),
    customerVisibleTracking: z.boolean(),
  });

  app.post('/api/orders', rateLimit(60, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (!getPermissionsForRole(actor.role).canCreateOrder) {
      res.status(403).json({ error: 'Forbidden: Order creation permission required.' });
      return;
    }
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid order payload', issues: parsed.error.issues });
      return;
    }
    const orderId = makeId('ord');
    const invoiceId = makeId('inv');
    const historyId = makeId('hist');
    const notifId = makeId('ntf');
    const isCustomer = actor.role === 'Customer';
    const orderData = {
      ...parsed.data,
      customerId: isCustomer ? actor.uid : parsed.data.customerId,
      customerName: isCustomer ? actor.displayName : parsed.data.customerName,
      customerPhone: isCustomer ? (actor.phone || parsed.data.customerPhone) : parsed.data.customerPhone,
      stage: isCustomer ? 'Order Created' : parsed.data.stage,
      exceptionStatus: isCustomer ? ('None' as const) : parsed.data.exceptionStatus,
      paidAmount: isCustomer ? 0 : parsed.data.paidAmount,
      paymentStatus: isCustomer ? ('Pending' as const) : parsed.data.paymentStatus,
      sourceChannel: isCustomer ? ('Customer App' as const) : parsed.data.sourceChannel,
      internalNotes: isCustomer ? '' : parsed.data.internalNotes,
      customerVisibleTracking: true,
    };
    const invoiceNumber = `INV-${orderData.orderNumber.replace(/^TD-/, '')}`;
    const halfTax = Number((orderData.taxAmount / 2).toFixed(2));

    db.exec('BEGIN');
    try {
      upsertRecord('orders', orderId, { ...orderData, createdByUid: actor.uid });
      insertOrderHistory({
        id: historyId,
        orderId,
        stage: orderData.stage,
        exceptionStatus: orderData.exceptionStatus,
        note: 'Order registered in management system',
        changedByUid: actor.uid,
        changedByName: actor.displayName,
      });
      upsertRecord('invoices', invoiceId, {
        invoiceNumber,
        orderId,
        orderNumber: orderData.orderNumber,
        branchId: orderData.branchId,
        customerName: orderData.customerName,
        subtotal: orderData.subtotal,
        cgst: halfTax,
        sgst: halfTax,
        discount: orderData.discountAmount,
        totalAmount: orderData.totalAmount,
        paidAmount: orderData.paidAmount,
        status: orderData.paidAmount >= orderData.totalAmount ? 'Paid' : orderData.paidAmount > 0 ? 'Partial' : 'Unpaid',
      });
      upsertRecord('notifications', notifId, {
        eventType: 'Order Confirmation',
        channel: 'In-App',
        recipient: orderData.customerPhone,
        title: `Order ${orderData.orderNumber} Confirmed`,
        message: `Order for ${orderData.customerName} (${orderData.garmentCount} garments) created under ${orderData.stage}.`,
        orderNumber: orderData.orderNumber,
        read: false,
      });
      writeAudit(actor, 'ORDER_CREATED', 'orders', orderId, `Created order ${orderData.orderNumber} for ${orderData.customerName} (₹${orderData.totalAmount})`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    broadcastRealtimeEvent('order:created', { orderId, orderNumber: orderData.orderNumber }, actor.email);
    res.status(201).json({ orderId, invoiceId });
  });

  const updateStageSchema = z.object({
    newStage: z.string().min(1).max(80),
    exceptionStatus: z.enum(['None', 'On Hold', 'Delayed', 'Cancelled', 'Reprocessing Required', 'Refund Requested']).optional(),
    note: z.string().max(300).optional(),
  });

  app.patch('/api/orders/:id/stage', rateLimit(120, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (!canMutateCollection(actor.role, 'orders')) {
      res.status(403).json({ error: 'Forbidden: Order update permission required.' });
      return;
    }
    const orderId = String(req.params.id);
    const existing = getRecord<Order>('orders', orderId);
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const parsed = updateStageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stage update payload' });
      return;
    }
    if (!ORDER_STAGES.includes(parsed.data.newStage as (typeof ORDER_STAGES)[number])) {
      res.status(400).json({ error: 'Unsupported order stage' });
      return;
    }
    const nextException = parsed.data.exceptionStatus ?? existing.exceptionStatus;
    const note = (parsed.data.note || `Moved to ${parsed.data.newStage}`).slice(0, 300);

    db.exec('BEGIN');
    try {
      upsertRecord('orders', orderId, {
        stage: parsed.data.newStage,
        exceptionStatus: nextException,
      });
      insertOrderHistory({
        id: makeId('hist'),
        orderId,
        stage: parsed.data.newStage,
        exceptionStatus: nextException,
        note,
        changedByUid: actor.uid,
        changedByName: actor.displayName,
      });
      upsertRecord('notifications', makeId('ntf'), {
        eventType: 'Order Stage Updated',
        channel: 'In-App',
        recipient: existing.customerPhone,
        title: `${existing.orderNumber}: ${parsed.data.newStage}`,
        message: note,
        orderNumber: existing.orderNumber,
        read: false,
      });
      writeAudit(actor, 'ORDER_STAGE_UPDATED', 'orders', orderId, `${existing.orderNumber} moved from ${existing.stage} to ${parsed.data.newStage}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    broadcastRealtimeEvent('order:updated', { orderId, orderNumber: existing.orderNumber, stage: parsed.data.newStage }, actor.email);
    res.json({ ok: true });
  });

  // --- Generic Allowlisted Domain Document Save / Delete ---
  const docBodySchema = z.object({
    id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/).optional(),
    data: z.record(z.string(), z.unknown()),
  });

  app.post('/api/docs/:collection', rateLimit(120, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    const collection = String(req.params.collection);
    if (!ALLOWED_COLLECTIONS.has(collection) || collection === 'auditLogs') {
      res.status(400).json({ error: 'Invalid or read-only collection' });
      return;
    }
    if (!canMutateCollection(actor.role, collection)) {
      res.status(403).json({ error: `Forbidden: Insufficient role permissions for ${collection}` });
      return;
    }
    const parsed = docBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document payload' });
      return;
    }
    const id = parsed.data.id || makeId(collection.slice(0, 4));
    const safeData = { ...parsed.data.data };
    if (collection === 'payments' || collection === 'expenses') {
      safeData.recordedByUid = actor.uid;
    }
    upsertRecord(collection, id, safeData);
    res.status(201).json({ id });
  });

  app.patch('/api/docs/:collection/:id', rateLimit(120, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    const collection = String(req.params.collection);
    const id = String(req.params.id);
    if (!ALLOWED_COLLECTIONS.has(collection) || collection === 'auditLogs') {
      res.status(400).json({ error: 'Invalid or read-only collection' });
      return;
    }
    if (!canMutateCollection(actor.role, collection)) {
      res.status(403).json({ error: `Forbidden: Insufficient role permissions for ${collection}` });
      return;
    }
    const parsed = z.record(z.string(), z.unknown()).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload' });
      return;
    }
    upsertRecord(collection, id, parsed.data);
    res.json({ id });
  });

  app.delete('/api/docs/:collection/:id', rateLimit(60, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    const collection = String(req.params.collection);
    const id = String(req.params.id);
    if (!ALLOWED_COLLECTIONS.has(collection) || collection === 'auditLogs') {
      res.status(400).json({ error: 'Invalid or read-only collection' });
      return;
    }
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required to delete records' });
      return;
    }
    if (actor.role === 'Admin' && collection === 'settings') {
      res.status(403).json({ error: 'Forbidden: Only Super Admin can modify system settings' });
      return;
    }
    const deleted = deleteRecord(collection, id);
    if (!deleted) {
      res.status(404).json({ error: 'Record not found' });
      return;
    }
    writeAudit(actor, 'RECORD_DELETED', collection, id, `Deleted ${collection}/${id}`);
    res.json({ ok: true });
  });

  app.post('/api/audit', rateLimit(120, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    const schema = z.object({
      action: z.string().min(1).max(80),
      resourceType: z.string().min(1).max(60),
      resourceId: z.string().min(1).max(128),
      summary: z.string().min(1).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audit payload' });
      return;
    }
    writeAudit(actor, parsed.data.action, parsed.data.resourceType, parsed.data.resourceId, parsed.data.summary);
    res.status(201).json({ ok: true });
  });

  // --- Real-Time Broadcast Relay (Authenticated Staff Only) ---
  const broadcastSchema = z.object({
    event: z.enum([
      'order:created',
      'order:updated',
      'production:updated',
      'logistics:updated',
      'notification:created',
      'inventory:updated',
      'integration:event',
    ]),
    payload: z.record(z.string(), z.unknown()),
  });

  app.post('/api/events/broadcast', rateLimit(120, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    const parsed = broadcastSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid broadcast payload', issues: parsed.error.issues });
      return;
    }
    broadcastRealtimeEvent(parsed.data.event, parsed.data.payload, req.user?.email);
    res.json({ deliveredTo: activeSockets.size });
  });

  // --- Active Presence Snapshot ---
  app.get('/api/realtime/presence', requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    const staff = Array.from(activeSockets).map((c) => ({
      email: c.email,
      role: c.role,
      connectedAt: c.connectedAt,
    }));
    res.json({ connectedCount: staff.length, staff });
  });

  // --- Razorpay Server-Side Signature Verification ---
  const razorpayVerifySchema = z.object({
    razorpayOrderId: z.string().min(3).max(120),
    razorpayPaymentId: z.string().min(3).max(120),
    razorpaySignature: z.string().min(10).max(256),
  });

  app.post('/api/payments/verify', rateLimit(40, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    const parsed = razorpayVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification request' });
      return;
    }
    if (!CONFIGURED_RAZORPAY_SECRET) {
      res.status(503).json({
        configured: false,
        verified: false,
        error: 'RAZORPAY_KEY_SECRET is not configured. Record offline UPI/Cash payments or configure RAZORPAY_KEY_SECRET in Secrets.',
      });
      return;
    }
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;
    const expected = crypto
      .createHmac('sha256', CONFIGURED_RAZORPAY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(razorpaySignature, 'utf8');
    const verified = a.length === b.length && crypto.timingSafeEqual(a, b);
    res.json({ configured: true, verified });
  });

  // --- Integration Adapter API (Customer-Facing Tumble Dry App) ---
  const incomingCustomerOrderSchema = z.object({
    externalOrderId: z.string().min(2).max(128),
    customerName: z.string().min(2).max(120),
    customerPhone: z.string().min(5).max(40),
    address: z.string().min(5).max(300),
    branchCode: z.string().min(2).max(24),
    serviceCode: z.string().min(2).max(32),
    weightKg: z.number().min(0.1).max(500),
    garmentCount: z.number().int().min(1).max(500),
    priority: z.enum(['Standard', 'Express', 'Same-Day VIP']).default('Standard'),
    specialInstructions: z.string().max(500).optional(),
  });

  app.get('/api/v1/integration/schema', requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    res.json({
      version: 'v1',
      basePath: '/api/v1/integration',
      authHeaders: ['X-TumbleDry-API-Key', 'X-TumbleDry-Signature (HMAC-SHA256)', 'Idempotency-Key'],
      endpoints: [
        { method: 'GET', path: '/api/v1/integration/catalog', auth: 'API Key', description: 'Fetch active service catalog and dynamic pricing rules' },
        { method: 'POST', path: '/api/v1/integration/orders', auth: 'API Key + Idempotency-Key', description: 'Ingest customer-app booking with duplicate prevention' },
        { method: 'POST', path: '/api/v1/integration/webhooks/payment', auth: 'HMAC-SHA256', description: 'Synchronize online payment settlement status' },
        { method: 'POST', path: '/api/v1/integration/test', auth: 'Bearer Session', description: 'Execute end-to-end HMAC + idempotency + WebSocket diagnostic' },
      ],
      configured: {
        apiKeySet: Boolean(CONFIGURED_INTEGRATION_API_KEY),
        webhookSecretSet: Boolean(process.env.INTEGRATION_WEBHOOK_SECRET),
        razorpaySecretSet: Boolean(CONFIGURED_RAZORPAY_SECRET),
      },
    });
  });

  app.get('/api/v1/integration/catalog', rateLimit(60, 60_000), requireIntegrationAuth, (_req, res) => {
    res.json({
      branchCode: 'BLR-DDG-01',
      branchName: 'Tumble Dry Flagship — Doddathoguru',
      currency: 'INR',
      gstRatePct: 18,
      services: [
        { code: 'WF-REG', name: 'Wash & Fold (Regular)', pricingModel: 'per_kg', basePrice: 89, expressSurchargePct: 40 },
        { code: 'WI-PRO', name: 'Wash & Steam Iron', pricingModel: 'per_kg', basePrice: 129, expressSurchargePct: 40 },
        { code: 'DC-SUIT', name: 'Dry Cleaning (Suit / Blazer)', pricingModel: 'per_garment', basePrice: 349, expressSurchargePct: 35 },
        { code: 'SHOE-CLN', name: 'Sneaker & Shoe Spa', pricingModel: 'per_piece', basePrice: 499, expressSurchargePct: 30 },
        { code: 'CURTAIN-CR', name: 'Curtain & Drape Care', pricingModel: 'per_kg', basePrice: 199, expressSurchargePct: 35 },
        { code: 'EXP-4H', name: 'Express 4-Hour Laundry', pricingModel: 'per_kg', basePrice: 199, expressSurchargePct: 0 },
      ],
    });
  });

  app.post('/api/v1/integration/orders', rateLimit(60, 60_000), requireIntegrationAuth, (req, res) => {
    const idempotencyKey = (req.header('Idempotency-Key') || '').trim();
    const parsed = incomingCustomerOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid customer order payload', issues: parsed.error.issues });
      return;
    }

    const dedupKey = idempotencyKey || parsed.data.externalOrderId;
    const existing = processedExternalOrders.get(dedupKey);
    if (existing) {
      res.status(200).json({
        status: 'duplicate_ignored',
        externalOrderId: parsed.data.externalOrderId,
        orderNumber: existing.orderNumber,
        receivedAt: existing.receivedAt,
      });
      return;
    }

    const orderNumber = `TD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const record = { orderNumber, receivedAt: new Date().toISOString() };
    processedExternalOrders.set(dedupKey, record);

    upsertRecord('integrationEvents', makeId('int'), {
      source: 'Customer App API',
      eventType: 'order.created',
      externalId: parsed.data.externalOrderId,
      orderNumber,
      status: 'Synced',
      summary: `Ingested customer order for ${parsed.data.customerName} (${parsed.data.garmentCount} garments)`,
      attempts: 1,
    });

    broadcastRealtimeEvent('integration:event', {
      source: 'Customer App API',
      externalOrderId: parsed.data.externalOrderId,
      orderNumber,
      customerName: parsed.data.customerName,
    });

    res.status(201).json({
      status: 'accepted',
      externalOrderId: parsed.data.externalOrderId,
      orderNumber,
      receivedAt: record.receivedAt,
    });
  });

  app.post('/api/v1/integration/webhooks/payment', rateLimit(60, 60_000), (req: Request & { rawBody?: string }, res) => {
    const sig = req.header('X-TumbleDry-Signature');
    if (!process.env.INTEGRATION_WEBHOOK_SECRET) {
      res.status(503).json({
        configured: false,
        error: 'INTEGRATION_WEBHOOK_SECRET is not configured in Secrets.',
      });
      return;
    }
    const valid = verifyHmacSignature(req.rawBody || JSON.stringify(req.body), sig, process.env.INTEGRATION_WEBHOOK_SECRET);
    if (!valid) {
      res.status(401).json({ error: 'Invalid webhook HMAC signature' });
      return;
    }
    broadcastRealtimeEvent('integration:event', {
      source: 'Payment Webhook',
      eventType: 'payment.captured',
      payload: req.body,
    });
    res.json({ verified: true, status: 'processed' });
  });

  // Authenticated Admin Integration Adapter Test Harness
  app.post('/api/v1/integration/test', rateLimit(20, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    const testPayload = JSON.stringify({
      externalOrderId: `EXT-TEST-${Date.now()}`,
      eventType: 'order.sync.test',
      branchCode: 'BLR-DDG-01',
    });
    const hmac = crypto.createHmac('sha256', EPHEMERAL_WEBHOOK_SECRET).update(testPayload).digest('hex');
    const verified = verifyHmacSignature(testPayload, `sha256=${hmac}`, EPHEMERAL_WEBHOOK_SECRET);

    broadcastRealtimeEvent(
      'integration:event',
      {
        source: 'Integration Self-Test',
        verified,
        testedBy: req.user?.email,
      },
      req.user?.email
    );

    res.json({
      hmacVerified: verified,
      websocketBroadcastClients: activeSockets.size,
      idempotencyGuardActive: true,
      externalCredentialsConfigured: {
        INTEGRATION_API_KEY: Boolean(CONFIGURED_INTEGRATION_API_KEY),
        INTEGRATION_WEBHOOK_SECRET: Boolean(process.env.INTEGRATION_WEBHOOK_SECRET),
        RAZORPAY_KEY_SECRET: Boolean(CONFIGURED_RAZORPAY_SECRET),
      },
      testedAt: new Date().toISOString(),
    });
  });

  // --- Safe CSV Report Export ---
  const csvExportSchema = z.object({
    filename: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_\-]+$/),
    headers: z.array(z.string().max(80)).min(1).max(30),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(5000),
  });

  app.post('/api/reports/export-csv', rateLimit(30, 60_000), requireAuth, (req: AuthRequest, res) => {
    const actor = req.user!;
    if (actor.role !== 'Super Admin' && actor.role !== 'Admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }
    const parsed = csvExportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid CSV export payload' });
      return;
    }
    const { filename, headers, rows } = parsed.data;
    const csvLines = [
      headers.map(sanitizeCsvCell).join(','),
      ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    res.send(csvLines.join('\n'));
  });

  // --- Vite / Static Frontend Mounting ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // --- Real-Time WebSocket Server on /ws ---
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    let clientRecord: AuthenticatedSocket | null = null;
    const authTimeout = setTimeout(() => {
      if (!clientRecord && ws.readyState === ws.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10_000);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string; role?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const claims = verifySessionToken(msg.token);
          if (!claims) {
            ws.close(4003, 'Invalid authentication token');
            return;
          }
          clearTimeout(authTimeout);
          clientRecord = {
            ws,
            uid: claims.uid,
            email: claims.email,
            role: typeof msg.role === 'string' ? msg.role.slice(0, 60) : claims.role,
            connectedAt: new Date().toISOString(),
          };
          activeSockets.add(clientRecord);
          ws.send(
            JSON.stringify({
              event: 'ws:connected',
              payload: { activeClients: activeSockets.size },
              timestamp: new Date().toISOString(),
            })
          );
        }
      } catch {
        ws.close(4003, 'Invalid authentication frame');
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (clientRecord) {
        activeSockets.delete(clientRecord);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    const addr = server.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : PORT;
    console.log(`Tumble Dry Enterprise server listening on http://0.0.0.0:${boundPort}`);
  });
}

createServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
