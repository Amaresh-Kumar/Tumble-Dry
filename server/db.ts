import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'tumbledry.db');
const RESOLVED_DB_PATH = process.env.TUMBLEDRY_DB_PATH
  ? path.resolve(process.cwd(), process.env.TUMBLEDRY_DB_PATH)
  : DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(RESOLVED_DB_PATH), { recursive: true });

export const db = new DatabaseSync(RESOLVED_DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    displayName TEXT NOT NULL,
    role TEXT NOT NULL,
    branchId TEXT NOT NULL DEFAULT 'branch_ddg_01',
    phone TEXT NOT NULL DEFAULT '',
    shift TEXT NOT NULL DEFAULT 'Day Shift (10:00 - 20:00)',
    attendanceStatus TEXT NOT NULL DEFAULT 'Clocked In',
    active INTEGER NOT NULL DEFAULT 1,
    passwordHash TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS records (
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    PRIMARY KEY (collection, id)
  );

  CREATE INDEX IF NOT EXISTS idx_records_collection_created
    ON records (collection, createdAt DESC);

  CREATE TABLE IF NOT EXISTS order_history (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    stage TEXT NOT NULL,
    exceptionStatus TEXT NOT NULL DEFAULT 'None',
    note TEXT NOT NULL,
    changedByUid TEXT NOT NULL,
    changedByName TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_order_history_order
    ON order_history (orderId, createdAt DESC);
`);

export const ALLOWED_COLLECTIONS = new Set([
  'branches',
  'services',
  'customers',
  'orders',
  'machines',
  'productionBatches',
  'logisticsTasks',
  'inventory',
  'purchaseOrders',
  'invoices',
  'payments',
  'expenses',
  'notifications',
  'notificationTemplates',
  'integrationEvents',
  'auditLogs',
  'settings',
]);

export function listRecords<T extends { id: string }>(collection: string, limitCount = 200): T[] {
  if (!ALLOWED_COLLECTIONS.has(collection)) {
    throw new Error(`Invalid collection: ${collection}`);
  }
  const stmt = db.prepare(
    'SELECT id, data, createdAt, updatedAt FROM records WHERE collection = ? ORDER BY createdAt DESC LIMIT ?'
  );
  const rows = stmt.all(collection, limitCount) as Array<{
    id: string;
    data: string;
    createdAt: string;
    updatedAt: string;
  }>;
  return rows.map((row) => {
    const parsed = JSON.parse(row.data) as Record<string, unknown>;
    return {
      ...parsed,
      id: row.id,
      createdAt: parsed.createdAt ?? row.createdAt,
      updatedAt: parsed.updatedAt ?? row.updatedAt,
    } as unknown as T;
  });
}

export function getRecord<T extends { id: string }>(collection: string, id: string): T | null {
  if (!ALLOWED_COLLECTIONS.has(collection)) {
    throw new Error(`Invalid collection: ${collection}`);
  }
  const stmt = db.prepare(
    'SELECT id, data, createdAt, updatedAt FROM records WHERE collection = ? AND id = ?'
  );
  const row = stmt.get(collection, id) as
    | { id: string; data: string; createdAt: string; updatedAt: string }
    | undefined;
  if (!row) return null;
  const parsed = JSON.parse(row.data) as Record<string, unknown>;
  return {
    ...parsed,
    id: row.id,
    createdAt: parsed.createdAt ?? row.createdAt,
    updatedAt: parsed.updatedAt ?? row.updatedAt,
  } as unknown as T;
}

export function upsertRecord(collection: string, id: string, data: Record<string, unknown>): void {
  if (!ALLOWED_COLLECTIONS.has(collection)) {
    throw new Error(`Invalid collection: ${collection}`);
  }
  const now = new Date().toISOString();
  const existing = getRecord<Record<string, unknown> & { id: string }>(collection, id);
  const merged: Record<string, unknown> = existing
    ? { ...existing, ...data, id, updatedAt: now }
    : { ...data, id, createdAt: now, updatedAt: now };
  const createdAt = typeof merged.createdAt === 'string' && merged.createdAt ? merged.createdAt : now;
  const stmt = db.prepare(`
    INSERT INTO records (collection, id, data, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(collection, id) DO UPDATE SET
      data = excluded.data,
      updatedAt = excluded.updatedAt
  `);
  stmt.run(collection, id, JSON.stringify(merged), createdAt, now);
}

export function deleteRecord(collection: string, id: string): boolean {
  if (!ALLOWED_COLLECTIONS.has(collection)) {
    throw new Error(`Invalid collection: ${collection}`);
  }
  const stmt = db.prepare('DELETE FROM records WHERE collection = ? AND id = ?');
  const info = stmt.run(collection, id);
  return info.changes > 0;
}

export function listOrderHistory(orderId: string): Array<Record<string, unknown>> {
  const stmt = db.prepare(
    'SELECT id, orderId, stage, exceptionStatus, note, changedByUid, changedByName, createdAt FROM order_history WHERE orderId = ? ORDER BY createdAt DESC LIMIT 100'
  );
  return stmt.all(orderId) as Array<Record<string, unknown>>;
}

export function insertOrderHistory(entry: {
  id: string;
  orderId: string;
  stage: string;
  exceptionStatus: string;
  note: string;
  changedByUid: string;
  changedByName: string;
  createdAt?: string;
}): void {
  const now = entry.createdAt || new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO order_history (id, orderId, stage, exceptionStatus, note, changedByUid, changedByName, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    entry.id,
    entry.orderId,
    entry.stage,
    entry.exceptionStatus,
    entry.note,
    entry.changedByUid,
    entry.changedByName,
    now
  );
}
