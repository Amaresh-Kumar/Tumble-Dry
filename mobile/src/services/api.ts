import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MobileLogisticsTask, MobileOrder, MobileStaffProfile, QueuedOfflineAction } from '../types';

const OFFLINE_QUEUE_KEY = 'tumbledry_mobile_offline_queue_v1';
const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:3000';

// Session token stored strictly in memory
let mobileSessionToken: string | null = null;

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  if (!mobileSessionToken) {
    throw new Error('Authentication required');
  }
  return {
    Authorization: `Bearer ${mobileSessionToken}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function signInStaff(identifier: string, password: string): Promise<MobileStaffProfile> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: identifier.trim(), password }),
  });
  const data = (await res.json()) as { token?: string; user?: MobileStaffProfile; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Invalid username/email or password.');
  }
  mobileSessionToken = data.token;
  return {
    uid: data.user.uid,
    email: data.user.email,
    displayName: data.user.displayName,
    role: data.user.role,
    branchId: data.user.branchId || 'branch_ddg_01',
  };
}

export async function signOutStaff(): Promise<void> {
  if (mobileSessionToken) {
    await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: authHeaders(),
    }).catch(() => undefined);
  }
  mobileSessionToken = null;
}

export async function fetchActiveOrders(): Promise<MobileOrder[]> {
  const res = await fetch(`${API_BASE_URL}/api/workspace`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Unable to load active orders');
  const data = (await res.json()) as { orders?: MobileOrder[] };
  return data.orders || [];
}

export async function fetchDeliveryTasks(): Promise<MobileLogisticsTask[]> {
  const res = await fetch(`${API_BASE_URL}/api/workspace`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Unable to load delivery tasks');
  const data = (await res.json()) as { logisticsTasks?: MobileLogisticsTask[] };
  return data.logisticsTasks || [];
}

export async function updateOrderStageRemote(params: {
  orderId: string;
  orderNumber: string;
  newStage: string;
  note: string;
  actorName: string;
}): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/orders/${encodeURIComponent(params.orderId)}/stage`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({
      newStage: params.newStage,
      note: params.note || `Updated on floor by ${params.actorName}`,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to update order stage');
  }
}

export async function completeDeliveryTaskRemote(params: {
  taskId: string;
  orderNumber: string;
  proofNote: string;
}): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/docs/logisticsTasks/${encodeURIComponent(params.taskId)}`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({
      status: 'Completed',
      otpVerified: true,
      proofNote: params.proofNote,
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to complete delivery task');
  }

  await fetch(`${API_BASE_URL}/api/events/broadcast`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      event: 'logistics:updated',
      payload: { taskId: params.taskId, orderNumber: params.orderNumber, status: 'Completed' },
    }),
  }).catch(() => undefined);
}

export async function enqueueOfflineAction(action: Omit<QueuedOfflineAction, 'id' | 'createdAt'>): Promise<QueuedOfflineAction[]> {
  const existing = await getOfflineQueue();
  const next: QueuedOfflineAction[] = [
    ...existing,
    {
      ...action,
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    },
  ];
  await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  return next;
}

export async function getOfflineQueue(): Promise<QueuedOfflineAction[]> {
  const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as QueuedOfflineAction[];
  } catch {
    return [];
  }
}

export async function flushOfflineQueue(actorName: string): Promise<{ flushed: number; remaining: number }> {
  const queue = await getOfflineQueue();
  if (queue.length === 0) return { flushed: 0, remaining: 0 };

  const failed: QueuedOfflineAction[] = [];
  let flushed = 0;

  for (const item of queue) {
    try {
      if (item.type === 'STAGE_UPDATE') {
        await updateOrderStageRemote({
          orderId: String(item.payload.orderId),
          orderNumber: String(item.payload.orderNumber),
          newStage: String(item.payload.newStage),
          note: String(item.payload.note || 'Synced from offline mobile queue'),
          actorName,
        });
      } else if (item.type === 'DELIVERY_COMPLETE') {
        await completeDeliveryTaskRemote({
          taskId: String(item.payload.taskId),
          orderNumber: String(item.payload.orderNumber),
          proofNote: String(item.payload.proofNote || 'Offline POD synced'),
        });
      } else if (item.type === 'DAMAGE_REPORT') {
        const res = await fetch(`${API_BASE_URL}/api/docs/notifications`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({
            id: `ntf_dmg_${Date.now()}`,
            data: {
              eventType: 'Garment Issue Reported',
              channel: 'In-App',
              recipient: 'Branch Manager',
              title: `Issue on ${String(item.payload.orderNumber)}`,
              message: String(item.payload.note || 'Garment issue flagged from mobile app'),
              orderNumber: String(item.payload.orderNumber),
              read: false,
            },
          }),
        });
        if (!res.ok) throw new Error('Failed to post damage report');
      }
      flushed += 1;
    } catch {
      failed.push(item);
    }
  }

  await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(failed));
  return { flushed, remaining: failed.length };
}
