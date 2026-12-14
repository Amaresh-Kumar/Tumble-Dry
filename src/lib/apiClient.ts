import type { StaffUser } from '../shared/types.ts';

// Session token held exclusively in JS memory (never persisted in localStorage/sessionStorage)
let sessionToken: string | null = null;
let currentUser: StaffUser | null = null;

export function getAuthToken(): string | null {
  return sessionToken;
}

export function getCurrentUser(): StaffUser | null {
  return currentUser;
}

export function setAuthSession(token: string, user: StaffUser): void {
  sessionToken = token;
  currentUser = user;
}

export function clearAuthSession(): void {
  sessionToken = null;
  currentUser = null;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!sessionToken) {
    throw new Error('Authentication required. Please sign in.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${sessionToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export interface AuthStatusResponse {
  adminSetupRequired: boolean;
  passcodeConfigured: boolean;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status');
  if (!res.ok) {
    throw new Error('Unable to check server authentication status');
  }
  return (await res.json()) as AuthStatusResponse;
}

export async function setupInitialAdmin(params: {
  identifier: string;
  password: string;
  displayName: string;
}): Promise<{ token: string; user: StaffUser }> {
  const res = await fetch('/api/auth/setup-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { token?: string; user?: StaffUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Admin setup failed');
  }
  setAuthSession(data.token, data.user);
  return { token: data.token, user: data.user };
}

export async function loginWithCredentials(identifier: string, password: string): Promise<{ token: string; user: StaffUser }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const data = (await res.json()) as { token?: string; user?: StaffUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Invalid credentials');
  }
  setAuthSession(data.token, data.user);
  return { token: data.token, user: data.user };
}

export async function registerCustomerAccount(params: {
  identifier: string;
  password: string;
  displayName: string;
  phone?: string;
  address?: string;
}): Promise<{ token: string; user: StaffUser }> {
  const res = await fetch('/api/auth/register-customer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { token?: string; user?: StaffUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Customer registration failed');
  }
  setAuthSession(data.token, data.user);
  return { token: data.token, user: data.user };
}

export async function logOut(): Promise<void> {
  if (sessionToken) {
    await authFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  }
  clearAuthSession();
}
