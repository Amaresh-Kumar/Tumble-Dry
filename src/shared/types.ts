export type UserRole = 'Super Admin' | 'Admin' | 'Customer';

export const ORDER_STAGES = [
  'Order Created',
  'Pickup Scheduled / Customer Drop-off',
  'Order Received',
  'Garments Counted',
  'Weight Recorded',
  'Garment Inspection',
  'Order Tagged',
  'Washing Pending',
  'Washing In Progress',
  'Drying In Progress',
  'Ironing / Finishing',
  'Quality Inspection',
  'Packaging',
  'Ready for Delivery / Collection',
  'Out for Delivery',
  'Delivered',
  'Completed',
] as const;

export type OrderStage = (typeof ORDER_STAGES)[number];

export type OrderExceptionStatus =
  | 'None'
  | 'On Hold'
  | 'Delayed'
  | 'Cancelled'
  | 'Reprocessing Required'
  | 'Refund Requested';

export type OrderPriority = 'Standard' | 'Express' | 'Same-Day VIP';

export type PricingModel = 'per_kg' | 'per_garment' | 'per_piece';

export const SERVICE_CATEGORIES = [
  'Regular Wash',
  'Wash and Fold',
  'Wash and Iron',
  'Steam Ironing',
  'Dry Cleaning',
  'Premium Garment Care',
  'Shoe Cleaning',
  'Curtain Cleaning',
  'Blanket Cleaning',
  'Express Laundry',
  'Special Fabric Treatment',
] as const;

export interface OrderLineItem {
  serviceId: string;
  serviceName: string;
  garmentType: string;
  quantity: number;
  weightKg: number;
  unitPrice: number;
  lineTotal: number;
  fabricNotes?: string;
}

export interface StaffUser {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  branchId: string;
  phone?: string;
  shift?: string;
  attendanceStatus?: 'Clocked In' | 'Clocked Out' | 'On Leave';
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  hours: string;
  managerName?: string;
  capacityKgPerDay: number;
  lat?: number;
  lng?: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LaundryService {
  id: string;
  code: string;
  name: string;
  category: string;
  pricingModel: PricingModel;
  basePrice: number;
  expressSurchargePct: number;
  taxRatePct: number;
  promoDiscountPct?: number;
  membershipDiscountPct?: number;
  turnaroundHours?: number;
  active: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  primaryAddress: string;
  secondaryAddress?: string;
  segment: 'VIP' | 'Corporate' | 'Regular' | 'New' | 'At Risk';
  membershipPlan: 'None' | 'Silver Care' | 'Gold Press' | 'Enterprise Linen';
  loyaltyPoints: number;
  lifetimeValue: number;
  totalOrders: number;
  preferences?: string;
  complaintsCount?: number;
  rating?: number;
  branchId: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  branchId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  stage: string;
  exceptionStatus: OrderExceptionStatus;
  priority: OrderPriority;
  serviceSummary: string;
  weightKg: number;
  garmentCount: number;
  items: OrderLineItem[];
  specialInstructions?: string;
  stainNotes?: string;
  assignedEmployeeName?: string;
  expectedCompletionAt?: string;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: 'Pending' | 'Partial' | 'Paid' | 'Refunded';
  sourceChannel: 'Walk-In' | 'Customer App' | 'Phone' | 'Corporate';
  externalOrderId?: string;
  internalNotes?: string;
  customerVisibleTracking: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderHistoryEntry {
  id: string;
  stage: string;
  exceptionStatus?: string;
  note: string;
  changedByUid: string;
  changedByName: string;
  createdAt?: unknown;
}

export interface Machine {
  id: string;
  code: string;
  name: string;
  type: 'Washer' | 'Dryer' | 'Dry-Clean Drum' | 'Steam Press';
  branchId: string;
  capacityKg: number;
  status: 'Available' | 'Running' | 'Maintenance';
  currentBatchCode?: string;
  totalCycles: number;
  nextMaintenanceDate?: string;
}

export interface ProductionBatch {
  id: string;
  batchCode: string;
  branchId: string;
  machineId: string;
  machineName: string;
  orderNumber: string;
  orderId: string;
  fabricType: string;
  cycleProgram: string;
  detergentMl: number;
  assignedStaffName: string;
  status: 'Queued' | 'Washing' | 'Drying' | 'Finishing' | 'QC Pending' | 'QC Approved' | 'Reprocessing';
  qcNotes?: string;
}

export interface LogisticsTask {
  id: string;
  taskType: 'Pickup' | 'Delivery';
  orderId: string;
  orderNumber: string;
  branchId: string;
  customerName: string;
  customerPhone: string;
  address: string;
  timeSlot: string;
  driverName?: string;
  status: 'Scheduled' | 'Assigned' | 'En Route' | 'Completed' | 'Failed' | 'Rescheduled';
  deliveryCharge: number;
  otpCode: string;
  otpVerified: boolean;
  proofNote?: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category:
    | 'Detergents'
    | 'Fabric Softeners'
    | 'Chemicals'
    | 'Packaging'
    | 'Laundry Bags'
    | 'Tags & Labels'
    | 'Equipment & Spares';
  branchId: string;
  quantity: number;
  unit: string;
  reorderLevel: number;
  unitCost: number;
  supplierName: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  branchId: string;
  itemId: string;
  itemName: string;
  supplierName: string;
  quantityOrdered: number;
  totalCost: number;
  status: 'Ordered' | 'Received' | 'Cancelled';
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  branchId: string;
  customerName: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  status: 'Unpaid' | 'Partial' | 'Paid' | 'Refunded';
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  orderId: string;
  orderNumber: string;
  branchId: string;
  amount: number;
  method: 'UPI' | 'Cash' | 'Card' | 'Online Gateway' | 'Bank Transfer';
  type: 'Payment' | 'Advance' | 'Refund';
  referenceId: string;
  status: 'Settled' | 'Pending' | 'Refunded';
  recordedByUid: string;
  createdAt?: unknown;
}

export interface Expense {
  id: string;
  branchId: string;
  category:
    | 'Utilities'
    | 'Chemicals & Supplies'
    | 'Payroll'
    | 'Maintenance'
    | 'Fuel & Fleet'
    | 'Rent'
    | 'Marketing';
  vendor: string;
  description: string;
  amount: number;
  paymentMethod: 'UPI' | 'Bank Transfer' | 'Cash' | 'Corporate Card';
  expenseDate: string;
  recordedByUid: string;
}

export interface NotificationItem {
  id: string;
  eventType: string;
  channel: 'In-App' | 'Push' | 'SMS' | 'Email' | 'WhatsApp';
  recipient: string;
  title: string;
  message: string;
  orderNumber?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface NotificationTemplate {
  id: string;
  eventType: string;
  title: string;
  bodyTemplate: string;
  channels: string[];
  enabled: boolean;
}

export interface IntegrationEvent {
  id: string;
  source: string;
  eventType: string;
  externalId: string;
  orderNumber?: string;
  status: 'Synced' | 'Retrying' | 'Failed' | 'Duplicate Ignored';
  summary: string;
  attempts: number;
  createdAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  createdAt?: unknown;
}

export interface BusinessSettings {
  businessName: string;
  gstin: string;
  currencyCode: string;
  defaultTaxPct: number;
  invoicePrefix: string;
  seeded?: boolean;
}

export type NavSection =
  | 'overview'
  | 'orders'
  | 'customers'
  | 'services'
  | 'production'
  | 'logistics'
  | 'employees'
  | 'inventory'
  | 'billing'
  | 'expenses'
  | 'analytics'
  | 'notifications'
  | 'branches'
  | 'integrations'
  | 'settings';
