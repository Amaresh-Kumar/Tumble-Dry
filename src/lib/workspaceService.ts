import { authFetch } from './apiClient.ts';
import type {
  AuditLogEntry,
  Branch,
  BusinessSettings,
  Customer,
  Expense,
  IntegrationEvent,
  InventoryItem,
  Invoice,
  LaundryService,
  LogisticsTask,
  Machine,
  NotificationItem,
  NotificationTemplate,
  Order,
  OrderHistoryEntry,
  PaymentRecord,
  ProductionBatch,
  PurchaseOrder,
  StaffUser,
  UserRole,
} from '../shared/types.ts';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
}

export interface WorkspacePayload {
  branches: Branch[];
  services: LaundryService[];
  customers: Customer[];
  orders: Order[];
  machines: Machine[];
  productionBatches: ProductionBatch[];
  logisticsTasks: LogisticsTask[];
  inventory: InventoryItem[];
  purchaseOrders: PurchaseOrder[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  expenses: Expense[];
  notifications: NotificationItem[];
  notificationTemplates: NotificationTemplate[];
  integrationEvents: IntegrationEvent[];
  users: StaffUser[];
  auditLogs: AuditLogEntry[];
  businessSettings: BusinessSettings | null;
  isSeeded: boolean;
}

export async function fetchAllWorkspaceData(role: UserRole): Promise<WorkspacePayload> {
  const res = await authFetch(`/api/workspace?previewRole=${encodeURIComponent(role)}`);
  if (!res.ok) {
    throw new Error('Failed to load workspace data');
  }
  return (await res.json()) as WorkspacePayload;
}

export async function seedEnterpriseWorkspace(): Promise<boolean> {
  const res = await authFetch('/api/seed', { method: 'POST' });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to seed workspace');
  }
  const data = (await res.json()) as { seeded: boolean };
  return data.seeded;
}

export async function fetchOrderHistory(orderId: string): Promise<OrderHistoryEntry[]> {
  const res = await authFetch(`/api/orders/${encodeURIComponent(orderId)}/history`);
  if (!res.ok) throw new Error('Unable to load order history');
  const data = (await res.json()) as { history: OrderHistoryEntry[] };
  return data.history;
}

export async function createOrderWithInvoice(params: {
  order: Omit<Order, 'id' | 'createdAt' | 'updatedAt' | 'createdByUid'> & { createdByUid?: string };
}): Promise<{ orderId: string; invoiceId: string }> {
  const res = await authFetch('/api/orders', {
    method: 'POST',
    body: JSON.stringify(params.order),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to create order');
  }
  return (await res.json()) as { orderId: string; invoiceId: string };
}

export async function updateOrderStage(params: {
  order: Order;
  newStage: string;
  exceptionStatus?: Order['exceptionStatus'];
  note: string;
}): Promise<void> {
  const res = await authFetch(`/api/orders/${encodeURIComponent(params.order.id)}/stage`, {
    method: 'PATCH',
    body: JSON.stringify({
      newStage: params.newStage,
      exceptionStatus: params.exceptionStatus,
      note: params.note,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to update order stage');
  }
}

export async function recordAuditLog(params: {
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
}): Promise<void> {
  await authFetch('/api/audit', {
    method: 'POST',
    body: JSON.stringify({
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      summary: params.summary,
    }),
  }).catch(() => undefined);
}

export async function saveDocument(
  colName: string,
  id: string,
  data: Record<string, unknown>,
  isNew: boolean
): Promise<void> {
  if (isNew) {
    const res = await authFetch(`/api/docs/${encodeURIComponent(colName)}`, {
      method: 'POST',
      body: JSON.stringify({ id, data }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to create ${colName}`);
    }
  } else {
    const res = await authFetch(`/api/docs/${encodeURIComponent(colName)}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to update ${colName}`);
    }
  }
}

export async function createStaffMember(params: {
  identifier: string;
  password: string;
  displayName: string;
  role: UserRole;
  branchId?: string;
  phone?: string;
  shift?: string;
}): Promise<StaffUser> {
  const res = await authFetch('/api/staff', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { user?: StaffUser; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Failed to create staff member');
  }
  return data.user;
}

export async function updateStaffMember(
  id: string,
  updates: Partial<{
    role: UserRole;
    active: boolean;
    attendanceStatus: 'Clocked In' | 'Clocked Out' | 'On Leave';
    branchId: string;
    shift: string;
  }>
): Promise<StaffUser> {
  const res = await authFetch(`/api/staff/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  const data = (await res.json()) as { user?: StaffUser; error?: string };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Failed to update staff member');
  }
  return data.user;
}
