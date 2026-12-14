export type MobileRole = 'Super Admin' | 'Admin' | 'Customer';

export interface MobileStaffProfile {
  uid: string;
  email: string;
  displayName: string;
  role: MobileRole;
  branchId: string;
}

export interface MobileOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  stage: string;
  priority: 'Standard' | 'Express' | 'Same-Day VIP';
  garmentCount: number;
  weightKg: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: 'Pending' | 'Partial' | 'Paid' | 'Refunded';
}

export interface MobileLogisticsTask {
  id: string;
  taskType: 'Pickup' | 'Delivery';
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  address: string;
  timeSlot: string;
  status: 'Scheduled' | 'Assigned' | 'En Route' | 'Completed' | 'Failed' | 'Rescheduled';
  otpCode: string;
  otpVerified: boolean;
  deliveryCharge: number;
}

export interface QueuedOfflineAction {
  id: string;
  type: 'STAGE_UPDATE' | 'DELIVERY_COMPLETE' | 'DAMAGE_REPORT';
  payload: Record<string, unknown>;
  createdAt: string;
}
