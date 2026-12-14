import type { NavSection, UserRole } from '../shared/types.ts';

export const ALL_ROLES: UserRole[] = ['Super Admin', 'Admin', 'Customer'];

export interface RolePermissions {
  allowedSections: NavSection[];
  canCreateOrder: boolean;
  canAdvanceProduction: boolean;
  canApproveQC: boolean;
  canManageLogistics: boolean;
  canManageBilling: boolean;
  canManageExpenses: boolean;
  canManageStaff: boolean;
  canConfigureSystem: boolean;
  defaultSection: NavSection;
}

export const ROLE_MATRIX: Record<UserRole, RolePermissions> = {
  'Super Admin': {
    allowedSections: [
      'overview', 'orders', 'customers', 'services', 'production', 'logistics',
      'employees', 'inventory', 'billing', 'expenses', 'analytics',
      'notifications', 'branches', 'integrations', 'settings',
    ],
    canCreateOrder: true,
    canAdvanceProduction: true,
    canApproveQC: true,
    canManageLogistics: true,
    canManageBilling: true,
    canManageExpenses: true,
    canManageStaff: true,
    canConfigureSystem: true,
    defaultSection: 'overview',
  },
  Admin: {
    allowedSections: [
      'overview', 'orders', 'customers', 'services', 'production', 'logistics',
      'employees', 'inventory', 'billing', 'expenses', 'analytics',
      'notifications', 'branches', 'integrations',
    ],
    canCreateOrder: true,
    canAdvanceProduction: true,
    canApproveQC: true,
    canManageLogistics: true,
    canManageBilling: true,
    canManageExpenses: true,
    canManageStaff: true,
    canConfigureSystem: false,
    defaultSection: 'overview',
  },
  Customer: {
    allowedSections: ['orders', 'services', 'branches', 'notifications'],
    canCreateOrder: true,
    canAdvanceProduction: false,
    canApproveQC: false,
    canManageLogistics: false,
    canManageBilling: false,
    canManageExpenses: false,
    canManageStaff: false,
    canConfigureSystem: false,
    defaultSection: 'orders',
  },
};

export function getPermissionsForRole(role: UserRole): RolePermissions {
  return ROLE_MATRIX[role] || ROLE_MATRIX.Customer;
}
