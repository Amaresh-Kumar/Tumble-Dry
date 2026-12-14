import crypto from 'crypto';
import { db } from './db.ts';
import type { StaffUser, UserRole } from '../src/shared/types.ts';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const revokedTokens = new Set<string>();

interface UserRow {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  branchId: string;
  phone: string;
  shift: string;
  attendanceStatus: 'Clocked In' | 'Clocked Out' | 'On Leave';
  active: number;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

function rowToStaffUser(row: UserRow): StaffUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    branchId: row.branchId,
    phone: row.phone,
    shift: row.shift,
    attendanceStatus: row.attendanceStatus,
    active: row.active === 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function isPasscodeConfigured(): boolean {
  return Boolean((process.env.ADMIN_PASSCODE || '').trim());
}

export function hasSuperAdminAccount(): boolean {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'Super Admin' AND active = 1")
    .get() as { cnt: number };
  return row.cnt > 0;
}

export function getAuthStatus() {
  const passcodeConfigured = isPasscodeConfigured();
  const hasSuperAdmin = hasSuperAdminAccount();
  return {
    adminSetupRequired: !passcodeConfigured && !hasSuperAdmin,
    passcodeConfigured,
  };
}

export function listStaffUsers(): StaffUser[] {
  const rows = db
    .prepare(
      'SELECT id, uid, email, displayName, role, branchId, phone, shift, attendanceStatus, active, createdAt, updatedAt FROM users ORDER BY createdAt DESC'
    )
    .all() as Array<Omit<UserRow, 'passwordHash'>>;
  return rows.map((r) => ({
    ...r,
    active: r.active === 1,
  }));
}

export function findUserById(id: string): StaffUser | null {
  const row = db
    .prepare(
      'SELECT id, uid, email, displayName, role, branchId, phone, shift, attendanceStatus, active, createdAt, updatedAt FROM users WHERE id = ? OR uid = ?'
    )
    .get(id, id) as Omit<UserRow, 'passwordHash'> | undefined;
  if (!row) return null;
  return { ...row, active: row.active === 1 };
}

export function createStaffAccount(params: {
  identifier: string;
  password: string;
  displayName: string;
  role: UserRole;
  branchId?: string;
  phone?: string;
  shift?: string;
}): StaffUser {
  const cleanEmail = params.identifier.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
  if (existing) {
    throw new Error('An account with this username or email already exists.');
  }
  const now = new Date().toISOString();
  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = hashPassword(params.password);
  const active = 1;

  db.prepare(`
    INSERT INTO users (id, uid, email, displayName, role, branchId, phone, shift, attendanceStatus, active, passwordHash, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    id,
    cleanEmail,
    params.displayName.trim(),
    params.role,
    params.branchId || 'branch_ddg_01',
    params.phone || '',
    params.shift || 'Day Shift (10:00 - 20:00)',
    'Clocked In',
    active,
    passwordHash,
    now,
    now
  );

  const created = findUserById(id);
  if (!created) throw new Error('Failed to create staff account');
  return created;
}

const DEFAULT_BOOTSTRAP_HASHES = {
  superadmin: '53f6d9607d38af6e4a47772b9aee2fbc:249acaf740b93afdae912a32ddd5c34f99bc424446de0b46aca3a092bdd90ab59b799acfad3ef21e37fbd69ee9e8a0731e4be33821a2585d4b3985f5a003ba9a',
  admin: '26c2d24b3612873048c18378f40027c3:c59da26f4567c55869c160d2b229789ccf90a46b379c61ad2d9778d134b73ce8da149025daa514fb03cf0d9b44724be9051b02753db8b8eb217e16f07f8f6aae',
  customer: '2d966331fdcf9a920448970b211761f8:6cb3dcddcbb9e255d182e8b6ec9cd321cb7142ec4ddc203a86d4a3ede345f11f485c78849fa4db7bce3aaedb768d3914d5c1a32bf1cfe85946847125200f8848',
};

export function bootstrapDefaultUsers(): { superAdmin: StaffUser; customer: StaffUser } | null {
  if (process.env.TUMBLEDRY_SKIP_DEFAULT_USERS === 'true') {
    return null;
  }
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existing.cnt > 0) {
    return null;
  }

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO users (id, uid, email, displayName, role, branchId, phone, shift, attendanceStatus, active, passwordHash, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const superId = 'usr_superadmin_01';
  const adminId = 'usr_admin_01';
  const customerId = 'usr_customer_01';

  insert.run(
    superId,
    superId,
    'superadmin',
    'Tumble Dry Super Admin',
    'Super Admin',
    'branch_ddg_01',
    '080 4804 8147',
    'Day Shift (10:00 - 20:00)',
    'Clocked In',
    1,
    DEFAULT_BOOTSTRAP_HASHES.superadmin,
    now,
    now
  );
  insert.run(
    adminId,
    adminId,
    'admin',
    'Store Admin',
    'Admin',
    'branch_ddg_01',
    '080 4804 8147',
    'Day Shift (10:00 - 20:00)',
    'Clocked In',
    1,
    DEFAULT_BOOTSTRAP_HASHES.admin,
    now,
    now
  );
  insert.run(
    customerId,
    customerId,
    'customer',
    'Valued Customer',
    'Customer',
    'branch_ddg_01',
    '+91 98450 11223',
    'Customer Portal',
    'Clocked In',
    1,
    DEFAULT_BOOTSTRAP_HASHES.customer,
    now,
    now
  );

  const superAdmin = findUserById(superId);
  const customer = findUserById(customerId);
  if (!superAdmin || !customer) return null;
  return { superAdmin, customer };
}

export function updateStaffAccount(
  id: string,
  updates: Partial<{
    role: UserRole;
    active: boolean;
    attendanceStatus: 'Clocked In' | 'Clocked Out' | 'On Leave';
    branchId: string;
    shift: string;
  }>
): StaffUser | null {
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  if (!current) return null;
  const nextRole = updates.role ?? current.role;
  const nextActive = updates.active !== undefined ? (updates.active ? 1 : 0) : current.active;
  const nextAttendance = updates.attendanceStatus ?? current.attendanceStatus;
  const nextBranch = updates.branchId ?? current.branchId;
  const nextShift = updates.shift ?? current.shift;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE users
    SET role = ?, active = ?, attendanceStatus = ?, branchId = ?, shift = ?, updatedAt = ?
    WHERE id = ?
  `).run(nextRole, nextActive, nextAttendance, nextBranch, nextShift, now, id);

  return findUserById(id);
}

export function authenticateUser(identifier: string, password: string): StaffUser | null {
  const cleanId = identifier.trim().toLowerCase();
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

  // Configured ADMIN_PASSCODE overrides fallback hash for admin / Super Admin login
  if (envPasscode) {
    const passcodeMatch =
      password.length === envPasscode.length &&
      crypto.timingSafeEqual(Buffer.from(password, 'utf8'), Buffer.from(envPasscode, 'utf8'));

    if (passcodeMatch && (cleanId === 'admin' || cleanId === 'admin@tumbledry.local')) {
      let existing = db
        .prepare("SELECT * FROM users WHERE LOWER(email) = ? OR role = 'Super Admin' LIMIT 1")
        .get(cleanId) as UserRow | undefined;
      if (!existing) {
        return createStaffAccount({
          identifier: cleanId === 'admin' ? 'admin@tumbledry.local' : cleanId,
          password: crypto.randomBytes(24).toString('hex'),
          displayName: 'Tumble Dry Super Admin',
          role: 'Super Admin',
        });
      }
      return rowToStaffUser(existing);
    }
  }

  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
    .get(cleanId) as UserRow | undefined;
  if (!row || row.active !== 1) return null;

  // If ADMIN_PASSCODE is set and the matched user is a Super Admin, allow ADMIN_PASSCODE override
  if (envPasscode && row.role === 'Super Admin') {
    const passcodeMatch =
      password.length === envPasscode.length &&
      crypto.timingSafeEqual(Buffer.from(password, 'utf8'), Buffer.from(envPasscode, 'utf8'));
    if (passcodeMatch) {
      return rowToStaffUser(row);
    }
  }

  if (!verifyPassword(password, row.passwordHash)) return null;
  return rowToStaffUser(row);
}

export interface SessionClaims {
  jti: string;
  uid: string;
  email: string;
  role: UserRole;
  exp: number;
}

export function issueSessionToken(user: StaffUser): string {
  const claims: SessionClaims = {
    jti: crypto.randomBytes(12).toString('hex'),
    uid: user.uid,
    email: user.email,
    role: user.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionClaims;
    if (!claims.uid || !claims.jti || claims.exp < Date.now()) return null;
    if (revokedTokens.has(claims.jti)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string): void {
  revokedTokens.add(jti);
}
