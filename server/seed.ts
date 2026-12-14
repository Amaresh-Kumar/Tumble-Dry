import { db, getRecord, insertOrderHistory, upsertRecord } from './db.ts';
import type { StaffUser } from '../src/shared/types.ts';

export function seedEnterpriseDatabase(actor: StaffUser): boolean {
  const sentinel = getRecord('settings', 'seed_v1');
  if (sentinel) {
    return false;
  }

  db.exec('BEGIN');
  try {
    upsertRecord('settings', 'businessConfig', {
      businessName: 'Tumble Dry Enterprise',
      gstin: '29AABCT1234E1Z5',
      currencyCode: 'INR',
      defaultTaxPct: 18,
      invoicePrefix: 'TD-INV',
    });
    upsertRecord('settings', 'seed_v1', { seeded: true });

    // Branches (Flagship Doddathoguru store details)
    upsertRecord('branches', 'branch_ddg_01', {
      code: 'BLR-DDG-01',
      name: 'Tumble Dry Doddathoguru (Flagship)',
      address: 'Shop No 251/5&6, 1st Floor, Govindaraj Building, Bettadasanapura Main Rd, opp. Icon School Of Excellence, Doddathoguru, 560100',
      phone: '080 4804 8147',
      hours: 'Mon, Wed–Sun: 10:00 AM – 8:00 PM',
      managerName: actor.displayName || 'Arjun Mehta',
      capacityKgPerDay: 650,
      lat: 12.8489,
      lng: 77.6584,
      active: true,
    });
    upsertRecord('branches', 'branch_ec2_02', {
      code: 'BLR-EC2-02',
      name: 'Tumble Dry Electronic City Phase 2',
      address: 'Plot 14, Hosur Rd, Konappana Agrahara, Electronic City Phase 2, Bengaluru, 560100',
      phone: '080 4804 8199',
      hours: 'Mon–Sun: 9:30 AM – 8:30 PM',
      managerName: 'Priya Nair',
      capacityKgPerDay: 520,
      lat: 12.8421,
      lng: 77.6775,
      active: true,
    });

    // Dynamic Services (All 11 Categories)
    const servicesData = [
      { id: 'srv_reg_wash', code: 'RW-KG', name: 'Regular Wash', category: 'Regular Wash', pricingModel: 'per_kg', basePrice: 79, expressSurchargePct: 40, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 10, turnaroundHours: 48 },
      { id: 'srv_wash_fold', code: 'WF-KG', name: 'Wash and Fold', category: 'Wash and Fold', pricingModel: 'per_kg', basePrice: 95, expressSurchargePct: 40, taxRatePct: 18, promoDiscountPct: 5, membershipDiscountPct: 10, turnaroundHours: 48 },
      { id: 'srv_wash_iron', code: 'WI-KG', name: 'Wash and Iron', category: 'Wash and Iron', pricingModel: 'per_kg', basePrice: 125, expressSurchargePct: 45, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 12, turnaroundHours: 48 },
      { id: 'srv_steam_iron', code: 'SI-PC', name: 'Steam Ironing', category: 'Steam Ironing', pricingModel: 'per_piece', basePrice: 25, expressSurchargePct: 50, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 10, turnaroundHours: 24 },
      { id: 'srv_dry_clean', code: 'DC-GM', name: 'Dry Cleaning (Suit / Silk)', category: 'Dry Cleaning', pricingModel: 'per_garment', basePrice: 299, expressSurchargePct: 50, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 15, turnaroundHours: 72 },
      { id: 'srv_prem_care', code: 'PG-GM', name: 'Premium Garment Care', category: 'Premium Garment Care', pricingModel: 'per_garment', basePrice: 449, expressSurchargePct: 40, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 15, turnaroundHours: 72 },
      { id: 'srv_shoe_clean', code: 'SC-PR', name: 'Shoe Cleaning & Spa', category: 'Shoe Cleaning', pricingModel: 'per_piece', basePrice: 349, expressSurchargePct: 35, taxRatePct: 18, promoDiscountPct: 10, membershipDiscountPct: 10, turnaroundHours: 72 },
      { id: 'srv_curtain', code: 'CC-PC', name: 'Curtain & Drape Cleaning', category: 'Curtain Cleaning', pricingModel: 'per_piece', basePrice: 220, expressSurchargePct: 30, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 10, turnaroundHours: 96 },
      { id: 'srv_blanket', code: 'BC-PC', name: 'Blanket & Duvet Cleaning', category: 'Blanket Cleaning', pricingModel: 'per_piece', basePrice: 380, expressSurchargePct: 35, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 12, turnaroundHours: 72 },
      { id: 'srv_express', code: 'EX-KG', name: 'Express 6-Hour Laundry', category: 'Express Laundry', pricingModel: 'per_kg', basePrice: 175, expressSurchargePct: 0, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 10, turnaroundHours: 6 },
      { id: 'srv_special', code: 'SF-GM', name: 'Special Fabric Treatment', category: 'Special Fabric Treatment', pricingModel: 'per_garment', basePrice: 520, expressSurchargePct: 40, taxRatePct: 18, promoDiscountPct: 0, membershipDiscountPct: 15, turnaroundHours: 96 },
    ];
    for (const srv of servicesData) {
      upsertRecord('services', srv.id, { ...srv, active: true });
    }

    // Customers
    const customersData = [
      { id: 'cust_ananya', name: 'Ananya Rao', phone: '+91 98450 22190', email: 'ananya.rao@example.in', primaryAddress: 'Prestige Sunrise Park, Neotown Rd, Electronic City, 560100', secondaryAddress: 'Tower B-404, Bettadasanapura, 560100', segment: 'VIP', membershipPlan: 'Gold Press', loyaltyPoints: 1420, lifetimeValue: 28450, totalOrders: 34, preferences: 'Low-scent hypoallergenic softener; fold shirts without starch', complaintsCount: 0, rating: 4.9, branchId: 'branch_ddg_01' },
      { id: 'cust_karthik', name: 'Karthik Subramanian', phone: '+91 99001 44512', email: 'karthik.s@example.in', primaryAddress: 'Ajmera Infinity, Neeladri Nagar, Doddathoguru, 560100', secondaryAddress: '', segment: 'Corporate', membershipPlan: 'Enterprise Linen', loyaltyPoints: 2150, lifetimeValue: 41200, totalOrders: 48, preferences: 'Medium starch on formals; hanger delivery for blazers', complaintsCount: 1, rating: 4.7, branchId: 'branch_ddg_01' },
      { id: 'cust_meera', name: 'Meera Deshmukh', phone: '+91 97412 88031', email: 'meera.d@example.in', primaryAddress: 'Concorde Silicon Valley, Doddathoguru, 560100', secondaryAddress: '', segment: 'Regular', membershipPlan: 'Silver Care', loyaltyPoints: 640, lifetimeValue: 11800, totalOrders: 15, preferences: 'Cold wash delicates separately', complaintsCount: 0, rating: 4.8, branchId: 'branch_ddg_01' },
      { id: 'cust_rohan', name: 'Rohan Kulkarni', phone: '+91 98867 31904', email: 'rohan.k@example.in', primaryAddress: 'Smondoville Apartments, Electronic City Ph 2, 560100', secondaryAddress: '', segment: 'At Risk', membershipPlan: 'None', loyaltyPoints: 180, lifetimeValue: 4950, totalOrders: 6, preferences: 'Weekend morning pickup slots only', complaintsCount: 1, rating: 4.1, branchId: 'branch_ec2_02' },
    ];
    for (const c of customersData) {
      upsertRecord('customers', c.id, c);
    }

    // Orders + History + Invoices + Payments
    const ordersData = [
      {
        id: 'ord_td_1001',
        orderNumber: 'TD-20261214-1001',
        branchId: 'branch_ddg_01',
        customerId: 'cust_ananya',
        customerName: 'Ananya Rao',
        customerPhone: '+91 98450 22190',
        stage: 'Washing In Progress',
        exceptionStatus: 'None',
        priority: 'Express',
        serviceSummary: 'Wash and Iron · 6.4 kg',
        weightKg: 6.4,
        garmentCount: 18,
        items: [{ serviceId: 'srv_wash_iron', serviceName: 'Wash and Iron', garmentType: 'Mixed Cotton & Formals', quantity: 18, weightKg: 6.4, unitPrice: 125, lineTotal: 800 }],
        specialInstructions: 'Use hypoallergenic softener. Extra care on white linen shirts.',
        stainNotes: 'Collar stain pre-treated on 2 white shirts',
        assignedEmployeeName: 'Suresh Gowda',
        expectedCompletionAt: '2026-12-14 19:00',
        subtotal: 1160,
        taxAmount: 208.8,
        discountAmount: 116,
        totalAmount: 1252.8,
        paidAmount: 1252.8,
        paymentStatus: 'Paid',
        sourceChannel: 'Customer App',
        externalOrderId: 'APP-88421',
        internalNotes: 'Gold Press member discount applied',
        customerVisibleTracking: true,
      },
      {
        id: 'ord_td_1002',
        orderNumber: 'TD-20261214-1002',
        branchId: 'branch_ddg_01',
        customerId: 'cust_karthik',
        customerName: 'Karthik Subramanian',
        customerPhone: '+91 99001 44512',
        stage: 'Quality Inspection',
        exceptionStatus: 'None',
        priority: 'Standard',
        serviceSummary: 'Dry Cleaning · 3 Suits + 2 Silk Kurtas',
        weightKg: 3.8,
        garmentCount: 5,
        items: [{ serviceId: 'srv_dry_clean', serviceName: 'Dry Cleaning (Suit / Silk)', garmentType: 'Wool Suit & Silk', quantity: 5, weightKg: 3.8, unitPrice: 299, lineTotal: 1495 }],
        specialInstructions: 'Return on wooden hangers with breathable garment cover.',
        stainNotes: 'No visible damage at intake',
        assignedEmployeeName: 'Kavitha Sharma',
        expectedCompletionAt: '2026-12-15 17:00',
        subtotal: 1495,
        taxAmount: 269.1,
        discountAmount: 224.25,
        totalAmount: 1539.85,
        paidAmount: 750,
        paymentStatus: 'Partial',
        sourceChannel: 'Walk-In',
        externalOrderId: '',
        internalNotes: 'Advance paid via UPI at Doddathoguru desk',
        customerVisibleTracking: true,
      },
      {
        id: 'ord_td_1003',
        orderNumber: 'TD-20261214-1003',
        branchId: 'branch_ddg_01',
        customerId: 'cust_meera',
        customerName: 'Meera Deshmukh',
        customerPhone: '+91 97412 88031',
        stage: 'Out for Delivery',
        exceptionStatus: 'None',
        priority: 'Same-Day VIP',
        serviceSummary: 'Express 6-Hour Laundry · 4.2 kg',
        weightKg: 4.2,
        garmentCount: 14,
        items: [{ serviceId: 'srv_express', serviceName: 'Express 6-Hour Laundry', garmentType: 'Daily Wear', quantity: 14, weightKg: 4.2, unitPrice: 175, lineTotal: 735 }],
        specialInstructions: 'Call 10 mins before arrival at gate.',
        stainNotes: 'None',
        assignedEmployeeName: 'Manoj Kumar',
        expectedCompletionAt: '2026-12-14 16:30',
        subtotal: 735,
        taxAmount: 132.3,
        discountAmount: 73.5,
        totalAmount: 793.8,
        paidAmount: 0,
        paymentStatus: 'Pending',
        sourceChannel: 'Customer App',
        externalOrderId: 'APP-88425',
        internalNotes: 'Collect COD / UPI QR on delivery',
        customerVisibleTracking: true,
      },
      {
        id: 'ord_td_1004',
        orderNumber: 'TD-20261213-1004',
        branchId: 'branch_ec2_02',
        customerId: 'cust_rohan',
        customerName: 'Rohan Kulkarni',
        customerPhone: '+91 98867 31904',
        stage: 'Completed',
        exceptionStatus: 'None',
        priority: 'Standard',
        serviceSummary: 'Blanket & Duvet Cleaning · 2 pcs',
        weightKg: 5.5,
        garmentCount: 2,
        items: [{ serviceId: 'srv_blanket', serviceName: 'Blanket & Duvet Cleaning', garmentType: 'King Comforter', quantity: 2, weightKg: 5.5, unitPrice: 380, lineTotal: 760 }],
        specialInstructions: 'Vacuum seal for storage.',
        stainNotes: 'Coffee spot removed',
        assignedEmployeeName: 'Deepak Verma',
        expectedCompletionAt: '2026-12-13 18:00',
        subtotal: 760,
        taxAmount: 136.8,
        discountAmount: 0,
        totalAmount: 896.8,
        paidAmount: 896.8,
        paymentStatus: 'Paid',
        sourceChannel: 'Phone',
        externalOrderId: '',
        internalNotes: 'Delivered with OTP confirmation',
        customerVisibleTracking: true,
      },
    ];

    for (const o of ordersData) {
      upsertRecord('orders', o.id, { ...o, createdByUid: actor.uid });
      insertOrderHistory({
        id: `hist_${o.id}_init`,
        orderId: o.id,
        stage: o.stage,
        exceptionStatus: o.exceptionStatus,
        note: 'Initial operational state synchronized',
        changedByUid: actor.uid,
        changedByName: actor.displayName || 'Admin',
      });
      const halfTax = Number((o.taxAmount / 2).toFixed(2));
      upsertRecord('invoices', `inv_${o.id}`, {
        invoiceNumber: `INV-${o.orderNumber.replace(/^TD-/, '')}`,
        orderId: o.id,
        orderNumber: o.orderNumber,
        branchId: o.branchId,
        customerName: o.customerName,
        subtotal: o.subtotal,
        cgst: halfTax,
        sgst: halfTax,
        discount: o.discountAmount,
        totalAmount: o.totalAmount,
        paidAmount: o.paidAmount,
        status: o.paidAmount >= o.totalAmount ? 'Paid' : o.paidAmount > 0 ? 'Partial' : 'Unpaid',
      });
      if (o.paidAmount > 0) {
        upsertRecord('payments', `pay_${o.id}`, {
          invoiceId: `inv_${o.id}`,
          orderId: o.id,
          orderNumber: o.orderNumber,
          branchId: o.branchId,
          amount: o.paidAmount,
          method: o.sourceChannel === 'Customer App' ? 'UPI' : 'Card',
          type: o.paidAmount < o.totalAmount ? 'Advance' : 'Payment',
          referenceId: `TXN-${o.orderNumber.slice(-4)}91`,
          status: 'Settled',
          recordedByUid: actor.uid,
        });
      }
    }

    // Machines & Production Batches
    const machinesData = [
      { id: 'mch_w1', code: 'W-01', name: 'Electrolux Industrial Washer 25kg', type: 'Washer', branchId: 'branch_ddg_01', capacityKg: 25, status: 'Running', currentBatchCode: 'BATCH-401', totalCycles: 1248, nextMaintenanceDate: '2026-12-28' },
      { id: 'mch_w2', code: 'W-02', name: 'IFB Commercial Extractor 18kg', type: 'Washer', branchId: 'branch_ddg_01', capacityKg: 18, status: 'Available', currentBatchCode: '', totalCycles: 984, nextMaintenanceDate: '2027-01-05' },
      { id: 'mch_d1', code: 'D-01', name: 'Alliance Tumble Dryer 30kg', type: 'Dryer', branchId: 'branch_ddg_01', capacityKg: 30, status: 'Available', currentBatchCode: '', totalCycles: 1412, nextMaintenanceDate: '2026-12-22' },
      { id: 'mch_dc1', code: 'DC-01', name: 'Hydrocarbon Dry-Clean Drum', type: 'Dry-Clean Drum', branchId: 'branch_ddg_01', capacityKg: 15, status: 'Running', currentBatchCode: 'BATCH-402', totalCycles: 615, nextMaintenanceDate: '2027-01-12' },
      { id: 'mch_sp1', code: 'SP-01', name: 'Rotary Vacuum Steam Press', type: 'Steam Press', branchId: 'branch_ec2_02', capacityKg: 20, status: 'Maintenance', currentBatchCode: '', totalCycles: 2090, nextMaintenanceDate: '2026-12-15' },
    ];
    for (const m of machinesData) {
      upsertRecord('machines', m.id, m);
    }

    upsertRecord('productionBatches', 'batch_401', {
      batchCode: 'BATCH-401',
      branchId: 'branch_ddg_01',
      machineId: 'mch_w1',
      machineName: 'Electrolux Industrial Washer 25kg',
      orderNumber: 'TD-20261214-1001',
      orderId: 'ord_td_1001',
      fabricType: 'Whites & Cotton Formals',
      cycleProgram: '40C Hygiene Gentle',
      detergentMl: 180,
      assignedStaffName: 'Suresh Gowda',
      status: 'Washing',
      qcNotes: 'Pre-wash enzyme soak complete',
    });
    upsertRecord('productionBatches', 'batch_402', {
      batchCode: 'BATCH-402',
      branchId: 'branch_ddg_01',
      machineId: 'mch_dc1',
      machineName: 'Hydrocarbon Dry-Clean Drum',
      orderNumber: 'TD-20261214-1002',
      orderId: 'ord_td_1002',
      fabricType: 'Wool Suit & Pure Silk',
      cycleProgram: 'Delicate Hydrocarbon',
      detergentMl: 110,
      assignedStaffName: 'Kavitha Sharma',
      status: 'QC Pending',
      qcNotes: 'Awaiting lint & lapel press verification',
    });

    // Logistics Tasks
    upsertRecord('logisticsTasks', 'log_dlv_1003', {
      taskType: 'Delivery',
      orderId: 'ord_td_1003',
      orderNumber: 'TD-20261214-1003',
      branchId: 'branch_ddg_01',
      customerName: 'Meera Deshmukh',
      customerPhone: '+91 97412 88031',
      address: 'Concorde Silicon Valley, Doddathoguru, Bengaluru 560100',
      timeSlot: '4:00 PM – 6:00 PM',
      driverName: 'Manoj Kumar',
      status: 'En Route',
      deliveryCharge: 40,
      otpCode: '4829',
      otpVerified: false,
      proofNote: '',
    });
    upsertRecord('logisticsTasks', 'log_pck_1002', {
      taskType: 'Pickup',
      orderId: 'ord_td_1002',
      orderNumber: 'TD-20261214-1002',
      branchId: 'branch_ddg_01',
      customerName: 'Karthik Subramanian',
      customerPhone: '+91 99001 44512',
      address: 'Ajmera Infinity, Neeladri Nagar, Doddathoguru, 560100',
      timeSlot: '11:00 AM – 1:00 PM',
      driverName: 'Manoj Kumar',
      status: 'Completed',
      deliveryCharge: 0,
      otpCode: '7310',
      otpVerified: true,
      proofNote: '5 garments tagged at doorstep',
    });

    // Inventory & PO
    upsertRecord('inventory', 'inv_det_01', {
      sku: 'CHEM-DET-20L',
      name: 'Enzymatic Liquid Detergent (20L)',
      category: 'Detergents',
      branchId: 'branch_ddg_01',
      quantity: 42,
      unit: 'Liters',
      reorderLevel: 20,
      unitCost: 210,
      supplierName: 'Diversey ProChem India',
    });
    upsertRecord('inventory', 'inv_sft_02', {
      sku: 'CHEM-SFT-10L',
      name: 'Hypoallergenic Fabric Softener',
      category: 'Fabric Softeners',
      branchId: 'branch_ddg_01',
      quantity: 8,
      unit: 'Liters',
      reorderLevel: 15,
      unitCost: 260,
      supplierName: 'Diversey ProChem India',
    });
    upsertRecord('inventory', 'inv_pkg_03', {
      sku: 'PKG-CVR-100',
      name: 'Breathable Suit Garment Covers',
      category: 'Packaging',
      branchId: 'branch_ddg_01',
      quantity: 145,
      unit: 'Units',
      reorderLevel: 50,
      unitCost: 24,
      supplierName: 'PackRight Bengaluru',
    });
    upsertRecord('purchaseOrders', 'po_101', {
      poNumber: 'PO-2026-0101',
      branchId: 'branch_ddg_01',
      itemId: 'inv_sft_02',
      itemName: 'Hypoallergenic Fabric Softener',
      supplierName: 'Diversey ProChem India',
      quantityOrdered: 40,
      totalCost: 10400,
      status: 'Ordered',
    });

    // Expenses
    upsertRecord('expenses', 'exp_01', {
      branchId: 'branch_ddg_01',
      category: 'Utilities',
      vendor: 'BESCOM Commercial Power',
      description: 'Three-phase washer & boiler electricity cycle billing',
      amount: 14800,
      paymentMethod: 'Bank Transfer',
      expenseDate: '2026-12-10',
      recordedByUid: actor.uid,
    });
    upsertRecord('expenses', 'exp_02', {
      branchId: 'branch_ddg_01',
      category: 'Fuel & Fleet',
      vendor: 'IndianOil Fleet Card',
      description: 'Doddathoguru pickup & delivery EV/van charging and fuel',
      amount: 3450,
      paymentMethod: 'Corporate Card',
      expenseDate: '2026-12-12',
      recordedByUid: actor.uid,
    });

    // Notification Templates & Integration Events
    upsertRecord('notificationTemplates', 'tpl_order_confirm', {
      eventType: 'Order Confirmation',
      title: 'Order Confirmed',
      bodyTemplate: 'Hi {{customerName}}, your Tumble Dry order {{orderNumber}} ({{garmentCount}} items) is confirmed. Track live status in the customer app.',
      channels: ['In-App', 'SMS', 'WhatsApp'],
      enabled: true,
    });
    upsertRecord('notificationTemplates', 'tpl_out_delivery', {
      eventType: 'Delivery Assigned',
      title: 'Out for Delivery',
      bodyTemplate: 'Order {{orderNumber}} is out for delivery with {{driverName}}. Share OTP {{otpCode}} at doorstep.',
      channels: ['In-App', 'Push', 'WhatsApp'],
      enabled: true,
    });
    upsertRecord('integrationEvents', 'int_evt_01', {
      source: 'Customer App API',
      eventType: 'order.created',
      externalId: 'APP-88421',
      orderNumber: 'TD-20261214-1001',
      status: 'Synced',
      summary: 'Imported customer app order with idempotency verification',
      attempts: 1,
    });

    upsertRecord('auditLogs', `aud_seed_${Date.now()}`, {
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'WORKSPACE_INITIALIZED',
      resourceType: 'settings',
      resourceId: 'seed_v1',
      summary: 'Initialized Tumble Dry enterprise workspace with Doddathoguru flagship branch and operational dataset',
    });

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
