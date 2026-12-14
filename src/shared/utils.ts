import type { OrderPriority, PricingModel } from './types.ts';

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = str.replace(/"/g, '""');
  const safe = /^[=+\-@\t\r]/.test(escaped) ? `'${escaped}` : escaped;
  return `"${safe}"`;
}

export interface PricingInput {
  basePrice: number;
  pricingModel: PricingModel;
  weightKg: number;
  garmentCount: number;
  priority: OrderPriority;
  expressSurchargePct: number;
  taxRatePct: number;
  discountPct?: number;
}

export interface PricingBreakdown {
  baseSubtotal: number;
  expressSurcharge: number;
  discountAmount: number;
  taxableSubtotal: number;
  cgst: number;
  sgst: number;
  taxAmount: number;
  totalAmount: number;
}

export function computeOrderPricing(input: PricingInput): PricingBreakdown {
  const units =
    input.pricingModel === 'per_kg'
      ? Math.max(0, input.weightKg)
      : Math.max(0, input.garmentCount);

  const baseSubtotal = Number((units * Math.max(0, input.basePrice)).toFixed(2));

  let surchargeMultiplier = 0;
  if (input.priority === 'Express') {
    surchargeMultiplier = Math.max(0, input.expressSurchargePct) / 100;
  } else if (input.priority === 'Same-Day VIP') {
    surchargeMultiplier = (Math.max(0, input.expressSurchargePct) * 1.5) / 100;
  }

  const expressSurcharge = Number((baseSubtotal * surchargeMultiplier).toFixed(2));
  const gross = baseSubtotal + expressSurcharge;
  const discountRate = Math.min(100, Math.max(0, input.discountPct ?? 0)) / 100;
  const discountAmount = Number((gross * discountRate).toFixed(2));
  const taxableSubtotal = Number(Math.max(0, gross - discountAmount).toFixed(2));

  const taxAmount = Number(((taxableSubtotal * Math.max(0, input.taxRatePct)) / 100).toFixed(2));
  const cgst = Number((taxAmount / 2).toFixed(2));
  const sgst = Number((taxAmount - cgst).toFixed(2));
  const totalAmount = Number((taxableSubtotal + taxAmount).toFixed(2));

  return {
    baseSubtotal,
    expressSurcharge,
    discountAmount,
    taxableSubtotal,
    cgst,
    sgst,
    taxAmount,
    totalAmount,
  };
}

export function generateOrderNumber(date = new Date(), randomSuffix?: number): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const suffix = randomSuffix ?? Math.floor(1000 + Math.random() * 9000);
  return `TD-${yyyy}${mm}${dd}-${suffix}`;
}

export function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const ms = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export function formatDateTime(value: unknown): string {
  const ms = parseTimestampMs(value);
  if (ms === null) return typeof value === 'string' && value.trim() ? value : '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(ms));
}

export function formatLiveClock(date: Date): { dateLabel: string; timeLabel: string } {
  const dateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
  return { dateLabel, timeLabel };
}

