import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ROLES, getPermissionsForRole, ROLE_MATRIX } from '../src/lib/rbac.ts';
import { ORDER_STAGES, SERVICE_CATEGORIES } from '../src/shared/types.ts';
import { computeOrderPricing, formatDateTime, formatLiveClock, generateOrderNumber, parseTimestampMs, sanitizeCsvCell } from '../src/shared/utils.ts';

describe('Tumble Dry Enterprise — Domain & RBAC Business Logic', () => {
  it('defines all 17 lifecycle stages and 11 core service categories', () => {
    assert.equal(ORDER_STAGES.length, 17);
    assert.equal(ORDER_STAGES[0], 'Order Created');
    assert.equal(ORDER_STAGES[16], 'Completed');
    assert.equal(SERVICE_CATEGORIES.length, 11);
    assert.ok(SERVICE_CATEGORIES.includes('Dry Cleaning'));
    assert.ok(SERVICE_CATEGORIES.includes('Special Fabric Treatment'));
  });

  it('enforces least-privilege permissions across the 3 login roles (Super Admin, Admin, Customer)', () => {
    assert.deepEqual(ALL_ROLES, ['Super Admin', 'Admin', 'Customer']);

    const superAdmin = getPermissionsForRole('Super Admin');
    assert.equal(superAdmin.allowedSections.length, 15);
    assert.equal(superAdmin.canConfigureSystem, true);
    assert.equal(superAdmin.canManageStaff, true);

    const admin = getPermissionsForRole('Admin');
    assert.equal(admin.allowedSections.length, 13);
    assert.equal(admin.allowedSections.includes('employees'), false);
    assert.equal(admin.allowedSections.includes('settings'), false);
    assert.equal(admin.canCreateOrder, true);
    assert.equal(admin.canAdvanceProduction, true);
    assert.equal(admin.canApproveQC, true);
    assert.equal(admin.canManageLogistics, true);
    assert.equal(admin.canManageBilling, true);
    assert.equal(admin.canManageExpenses, true);
    assert.equal(admin.canManageStaff, false);
    assert.equal(admin.canConfigureSystem, false);

    const customer = getPermissionsForRole('Customer');
    assert.deepEqual(customer.allowedSections, ['orders', 'services', 'branches', 'notifications']);
    assert.equal(customer.defaultSection, 'orders');
    assert.equal(customer.canCreateOrder, true);
    assert.equal(customer.canAdvanceProduction, false);
    assert.equal(customer.canApproveQC, false);
    assert.equal(customer.canManageLogistics, false);
    assert.equal(customer.canManageBilling, false);
    assert.equal(customer.canManageExpenses, false);
    assert.equal(customer.canManageStaff, false);
    assert.equal(customer.canConfigureSystem, false);
    assert.equal(Object.keys(ROLE_MATRIX).length, 3);
  });

  it('formats real local date and time strings accurately', () => {
    const sampleIso = '2026-12-14T10:30:00Z';
    const ms = parseTimestampMs(sampleIso);
    assert.equal(ms, Date.parse(sampleIso));
    assert.ok(formatDateTime(sampleIso).includes('2026'));
    const live = formatLiveClock(new Date(sampleIso));
    assert.ok(live.dateLabel.includes('2026'));
    assert.ok(live.timeLabel.length >= 6);
  });

  it('computes accurate GST split, Express surcharge, and discounts', () => {
    const standardWash = computeOrderPricing({
      basePrice: 100,
      pricingModel: 'per_kg',
      weightKg: 5,
      garmentCount: 10,
      priority: 'Standard',
      expressSurchargePct: 40,
      taxRatePct: 18,
      discountPct: 10,
    });
    assert.equal(standardWash.baseSubtotal, 500);
    assert.equal(standardWash.expressSurcharge, 0);
    assert.equal(standardWash.discountAmount, 50);
    assert.equal(standardWash.taxableSubtotal, 450);
    assert.equal(standardWash.taxAmount, 81);
    assert.equal(standardWash.cgst, 40.5);
    assert.equal(standardWash.sgst, 40.5);
    assert.equal(standardWash.totalAmount, 531);

    const vipDryClean = computeOrderPricing({
      basePrice: 300,
      pricingModel: 'per_garment',
      weightKg: 2,
      garmentCount: 2,
      priority: 'Same-Day VIP',
      expressSurchargePct: 40,
      taxRatePct: 18,
    });
    assert.equal(vipDryClean.baseSubtotal, 600);
    assert.equal(vipDryClean.expressSurcharge, 360);
    assert.equal(vipDryClean.taxableSubtotal, 960);
    assert.equal(vipDryClean.cgst + vipDryClean.sgst, vipDryClean.taxAmount);
  });

  it('neutralizes CSV formula injection payloads and escapes quotes', () => {
    assert.equal(sanitizeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
    assert.equal(sanitizeCsvCell('+1+1'), '"\'+1+1"');
    assert.equal(sanitizeCsvCell('-2*3'), '"\'-2*3"');
    assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), '"\'@SUM(A1:A2)"');
    assert.equal(sanitizeCsvCell('Normal "Silk" Shirt'), '"Normal ""Silk"" Shirt"');
  });

  it('generates standardized Tumble Dry order numbers', () => {
    const orderNum = generateOrderNumber(new Date('2026-12-14T10:00:00Z'), 4821);
    assert.equal(orderNum, 'TD-20261214-4821');
  });
});
