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
  const stamp = date.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = randomSuffix ?? Math.floor(1000 + Math.random() * 9000);
  return `TD-${stamp}-${suffix}`;
}
