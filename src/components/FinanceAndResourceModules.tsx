import React, { useState } from 'react';
import { Plus, AlertTriangle, Check, ShieldCheck } from 'lucide-react';
import type {
  Branch,
  Expense,
  InventoryItem,
  Invoice,
  PaymentRecord,
  PurchaseOrder,
  StaffUser,
  UserRole,
} from '../shared/types.ts';
import { ALL_ROLES } from '../lib/rbac.ts';
import { formatDateTime } from '../shared/utils.ts';
import { authFetch, getCurrentUser } from '../lib/apiClient.ts';
import { createStaffMember, makeId, recordAuditLog, saveDocument, updateStaffMember } from '../lib/workspaceService.ts';

// --- 1. EMPLOYEES & RBAC MODULE (SUPER ADMIN EXCLUSIVE) ---
export const EmployeesModule: React.FC<{
  users: StaffUser[];
  branches: Branch[];
  canManageStaff: boolean;
  actorRole: string;
  currentUserId?: string;
  onRefresh: () => Promise<void>;
}> = ({ users, branches, canManageStaff, currentUserId, onRefresh }) => {
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Admin');
  const [newBranchId, setNewBranchId] = useState(branches[0]?.id || 'branch_ddg_01');
  const [staffError, setStaffError] = useState<string | null>(null);

  if (!canManageStaff) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 text-teal-600 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Super Admin Access Only</h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Employee directory, account provisioning, role permissions, branch assignments, and account status controls are managed exclusively by Super Admin.
        </p>
      </div>
    );
  }

  const handleRoleUpdate = async (u: StaffUser, role: UserRole) => {
    await updateStaffMember(u.id, { role });
    await onRefresh();
  };

  const handleBranchUpdate = async (u: StaffUser, branchId: string) => {
    await updateStaffMember(u.id, { branchId });
    await onRefresh();
  };

  const toggleAttendance = async (u: StaffUser) => {
    const next =
      u.attendanceStatus === 'Clocked In'
        ? 'Clocked Out'
        : u.attendanceStatus === 'Clocked Out'
        ? 'On Leave'
        : 'Clocked In';
    await updateStaffMember(u.id, { attendanceStatus: next });
    await onRefresh();
  };

  const toggleActiveStatus = async (u: StaffUser) => {
    if (u.id === currentUserId) return;
    await updateStaffMember(u.id, { active: !u.active });
    await onRefresh();
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError(null);
    try {
      await createStaffMember({
        identifier: newEmail.trim(),
        displayName: newName.trim(),
        password: newPassword,
        role: newRole,
        branchId: newBranchId || branches[0]?.id || 'branch_ddg_01',
      });
      setShowAddStaff(false);
      setNewEmail('');
      setNewName('');
      setNewPassword('');
      await onRefresh();
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Unable to create account');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Employee Directory &amp; Super Admin Access Control</h3>
            <p className="text-xs text-slate-500">Full Super Admin control over accounts, roles, branch assignments, attendance, and active status</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setStaffError(null);
              setNewBranchId(branches[0]?.id || 'branch_ddg_01');
              setShowAddStaff(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Account
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">User / Account</th>
                <th className="text-left font-medium px-4 py-3">Role</th>
                <th className="text-left font-medium px-4 py-3">Branch &amp; Shift</th>
                <th className="text-left font-medium px-4 py-3">Attendance</th>
                <th className="text-right font-medium px-4 py-3">Access Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {u.displayName} {isSelf ? <span className="text-xs text-teal-600 font-normal">(You)</span> : null}
                      </p>
                      <p className="text-xs font-mono text-slate-500">{u.email}</p>
                      <p className="text-[11px] text-slate-400">Added {formatDateTime(u.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role}
                        disabled={isSelf}
                        onChange={(e) => void handleRoleUpdate(u, e.target.value as UserRole)}
                        className="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 disabled:opacity-60"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      <select
                        value={u.branchId}
                        onChange={(e) => void handleBranchUpdate(u, e.target.value)}
                        aria-label={`Assign branch for ${u.displayName}`}
                        className="text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1"
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                      <p className="text-slate-500">{u.shift || 'Day Shift'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void toggleAttendance(u)}
                        className="text-xs font-medium px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {u.attendanceStatus || 'Clocked In'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-medium">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => void toggleActiveStatus(u)}
                        className={`px-2.5 py-1 rounded border transition-colors disabled:opacity-60 ${
                          u.active
                            ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            : 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                        }`}
                      >
                        {u.active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showAddStaff && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreateStaff(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Create User Account</h3>
            {staffError && <p className="text-xs text-rose-600">{staffError}</p>}
            <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Username or Work Email" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            <input required type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Password (min 8 chars)" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={newBranchId} onChange={(e) => setNewBranchId(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddStaff(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Create Account</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- 2. INVENTORY & PURCHASE ORDERS MODULE ---
export const InventoryModule: React.FC<{
  inventory: InventoryItem[];
  purchaseOrders: PurchaseOrder[];
  branches: Branch[];
  onRefresh: () => Promise<void>;
}> = ({ inventory, purchaseOrders, branches, onRefresh }) => {
  const [showAddPO, setShowAddPO] = useState(false);
  const [selItemId, setSelItemId] = useState('');
  const [poQty, setPoQty] = useState('25');

  const adjustStock = async (item: InventoryItem, delta: number) => {
    const nextQty = Math.max(0, item.quantity + delta);
    await saveDocument('inventory', item.id, { quantity: nextQty }, false);
    await onRefresh();
  };

  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = inventory.find((i) => i.id === (selItemId || inventory[0]?.id));
    if (!item) return;
    const qty = Math.max(1, Number(poQty) || 1);
    await saveDocument(
      'purchaseOrders',
      makeId('po'),
      {
        poNumber: `PO-2026-${Math.floor(1000 + Math.random() * 8999)}`,
        branchId: item.branchId || branches[0]?.id || 'branch_ddg_01',
        itemId: item.id,
        itemName: item.name,
        supplierName: item.supplierName,
        quantityOrdered: qty,
        totalCost: qty * item.unitCost,
        status: 'Ordered',
      },
      true
    );
    setShowAddPO(false);
    await onRefresh();
  };

  const receivePO = async (po: PurchaseOrder) => {
    const item = inventory.find((i) => i.id === po.itemId);
    await saveDocument('purchaseOrders', po.id, { status: 'Received' }, false);
    if (item) {
      await saveDocument('inventory', item.id, { quantity: item.quantity + po.quantityOrdered }, false);
    }
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Consumables, Chemicals & Packaging Stock</h3>
            <p className="text-xs text-slate-500">Real-time low-stock threshold alerts and consumption tracking</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelItemId(inventory[0]?.id || '');
              setShowAddPO(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            New Purchase Order
          </button>
        </div>

        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-3">Item & SKU</th>
              <th className="text-left font-medium px-4 py-3">Category & Supplier</th>
              <th className="text-right font-medium px-4 py-3">On Hand</th>
              <th className="text-right font-medium px-4 py-3">Reorder Level</th>
              <th className="text-right font-medium px-4 py-3">Adjust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {inventory.map((item) => {
              const isLow = item.quantity <= item.reorderLevel;
              return (
                <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{item.name}</p>
                    <p className="text-xs font-mono text-slate-500">{item.sku}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p>{item.category}</p>
                    <p className="text-slate-500">{item.supplierName}</p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    <span className={isLow ? 'text-amber-600 font-semibold inline-flex items-center gap-1' : ''}>
                      {isLow && <AlertTriangle className="w-3.5 h-3.5" />}
                      {item.quantity} {item.unit}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-500">
                    {item.reorderLevel} {item.unit}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    <button type="button" onClick={() => void adjustStock(item, -1)} className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded">-1</button>
                    <button type="button" onClick={() => void adjustStock(item, 5)} className="px-2 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded">+5</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Purchase Orders */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h4 className="text-sm font-semibold">Purchase Orders</h4>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-2.5">PO Number</th>
              <th className="text-left font-medium px-4 py-2.5">Item & Supplier</th>
              <th className="text-right font-medium px-4 py-2.5">Qty & Cost</th>
              <th className="text-right font-medium px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {purchaseOrders.map((po) => (
              <tr key={po.id}>
                <td className="px-4 py-2.5 font-mono">{po.poNumber}</td>
                <td className="px-4 py-2.5">{po.itemName} · <span className="text-xs text-slate-500">{po.supplierName}</span></td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{po.quantityOrdered} · ₹{po.totalCost.toLocaleString('en-IN')}</td>
                <td className="px-4 py-2.5 text-right">
                  {po.status === 'Ordered' ? (
                    <button type="button" onClick={() => void receivePO(po)} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-teal-600 text-white rounded">
                      <Check className="w-3 h-3" /> Mark Received
                    </button>
                  ) : (
                    <span className="text-xs text-emerald-600 font-medium">{po.status}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAddPO && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreatePO(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Create Supplier Purchase Order</h3>
            <select value={selItemId} onChange={(e) => setSelItemId(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {inventory.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.supplierName})</option>)}
            </select>
            <input type="number" min="1" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="Quantity Ordered" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddPO(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Submit PO</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- 3. PAYMENTS & GST BILLING MODULE ---
export const BillingModule: React.FC<{
  invoices: Invoice[];
  payments: PaymentRecord[];
  actorRole: string;
  onRefresh: () => Promise<void>;
}> = ({ invoices, payments, actorRole, onRefresh }) => {
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentRecord['method']>('UPI');
  const [payType, setPayType] = useState<PaymentRecord['type']>('Payment');
  const [payRef, setPayRef] = useState('');
  const [gatewayStatus, setGatewayStatus] = useState<string | null>(null);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!payInvoice || !user) return;
    const amt = Math.max(1, Number(payAmount) || 0);
    const id = makeId('pay');
    await saveDocument(
      'payments',
      id,
      {
        invoiceId: payInvoice.id,
        orderId: payInvoice.orderId,
        orderNumber: payInvoice.orderNumber,
        branchId: payInvoice.branchId,
        amount: amt,
        method: payMethod,
        type: payType,
        referenceId: payRef.trim() || `TXN-${Date.now().toString().slice(-6)}`,
        status: payType === 'Refund' ? 'Refunded' : 'Settled',
        recordedByUid: user.uid,
      },
      true
    );

    const newPaid = payType === 'Refund' ? Math.max(0, payInvoice.paidAmount - amt) : payInvoice.paidAmount + amt;
    const newStatus = payType === 'Refund' ? 'Refunded' : newPaid >= payInvoice.totalAmount ? 'Paid' : 'Partial';
    await saveDocument('invoices', payInvoice.id, { paidAmount: Number(newPaid.toFixed(2)), status: newStatus }, false);
    await saveDocument('orders', payInvoice.orderId, {
      paidAmount: Number(newPaid.toFixed(2)),
      paymentStatus: newStatus === 'Paid' ? 'Paid' : newStatus === 'Refunded' ? 'Refunded' : 'Partial',
    }, false);
    await recordAuditLog({
      actorRole,
      action: payType === 'Refund' ? 'REFUND_PROCESSED' : 'PAYMENT_RECORDED',
      resourceType: 'invoices',
      resourceId: payInvoice.id,
      summary: `${payType} of ₹${amt} via ${payMethod} for ${payInvoice.invoiceNumber}`,
    });

    setPayInvoice(null);
    setPayAmount('');
    setPayRef('');
    await onRefresh();
  };

  const testRazorpayVerify = async () => {
    setGatewayStatus('Checking server-side payment verification configuration...');
    try {
      const res = await authFetch('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          razorpayOrderId: 'order_sample_123',
          razorpayPaymentId: 'pay_sample_456',
          razorpaySignature: '0123456789abcdef0123456789abcdef',
        }),
      });
      const data = (await res.json()) as { configured?: boolean; error?: string };
      if (!data.configured) {
        setGatewayStatus(data.error || 'Razorpay secret not configured.');
      } else {
        setGatewayStatus('Razorpay HMAC-SHA256 server verification is active.');
      }
    } catch {
      setGatewayStatus('Unable to reach payment verification endpoint.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">GST Invoices & Payment Reconciliation</h3>
          <p className="text-xs text-slate-500">CGST/SGST tax breakdown, UPI/Cash collections, refunds, and gateway verification</p>
        </div>
        <button
          type="button"
          onClick={() => void testRazorpayVerify()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
          Check Gateway Verification
        </button>
      </div>

      {gatewayStatus && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {gatewayStatus}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-3">Invoice & Order</th>
              <th className="text-left font-medium px-4 py-3">Customer</th>
              <th className="text-right font-medium px-4 py-3">Subtotal + GST</th>
              <th className="text-right font-medium px-4 py-3">Total / Paid</th>
              <th className="text-right font-medium px-4 py-3">Status & Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {invoices.map((inv) => (
              <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3">
                  <p className="font-mono font-medium">{inv.invoiceNumber}</p>
                  <p className="text-xs font-mono text-slate-500">{inv.orderNumber}</p>
                </td>
                <td className="px-4 py-3">{inv.customerName}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                  ₹{inv.subtotal.toFixed(0)} + ₹{(inv.cgst + inv.sgst).toFixed(0)} GST
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  <p className="font-medium">₹{inv.totalAmount.toFixed(2)}</p>
                  <p className="text-xs text-teal-600">Paid ₹{inv.paidAmount.toFixed(2)}</p>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{inv.status}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPayInvoice(inv);
                      setPayAmount(String(Math.max(0, Number((inv.totalAmount - inv.paidAmount).toFixed(2)))));
                    }}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded"
                  >
                    Record Txn
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Transaction History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <h4 className="text-sm font-semibold">Recent Payment & Refund Ledger</h4>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-2.5">Reference</th>
              <th className="text-left font-medium px-4 py-2.5">Order</th>
              <th className="text-left font-medium px-4 py-2.5">Method & Type</th>
              <th className="text-right font-medium px-4 py-2.5">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-mono text-xs">{p.referenceId}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{p.orderNumber}</td>
                <td className="px-4 py-2.5 text-xs">{p.method} · {p.type}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">₹{p.amount.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {payInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleRecordPayment(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Record Transaction for {payInvoice.invoiceNumber}</h3>
            <select value={payType} onChange={(e) => setPayType(e.target.value as PaymentRecord['type'])} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              <option value="Payment">Payment</option>
              <option value="Advance">Advance</option>
              <option value="Refund">Refund</option>
            </select>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentRecord['method'])} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {['UPI', 'Cash', 'Card', 'Online Gateway', 'Bank Transfer'].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <input required type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount (INR)" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI Ref / Receipt #" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayInvoice(null)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Post Transaction</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- 4. EXPENSES MODULE ---
export const ExpensesModule: React.FC<{
  expenses: Expense[];
  branches: Branch[];
  actorRole: string;
  onRefresh: () => Promise<void>;
}> = ({ expenses, branches, actorRole, onRefresh }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [category, setCategory] = useState<Expense['category']>('Utilities');
  const [vendor, setVendor] = useState('');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Expense['paymentMethod']>('UPI');
  const [branchId, setBranchId] = useState(branches[0]?.id || 'branch_ddg_01');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (!user) return;
    const id = makeId('exp');
    await saveDocument(
      'expenses',
      id,
      {
        branchId: branchId || branches[0]?.id || 'branch_ddg_01',
        category,
        vendor: vendor.trim(),
        description: desc.trim(),
        amount: Math.max(1, Number(amount) || 0),
        paymentMethod: method,
        expenseDate: new Date().toISOString().slice(0, 10),
        recordedByUid: user.uid,
      },
      true
    );
    await recordAuditLog({
      actorRole,
      action: 'EXPENSE_RECORDED',
      resourceType: 'expenses',
      resourceId: id,
      summary: `Logged ${category} expense ₹${amount} (${vendor.trim()})`,
    });
    setShowAdd(false);
    setVendor('');
    setDesc('');
    setAmount('');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h3 className="text-sm font-semibold">Operational Expenses Ledger</h3>
          <p className="text-xs text-slate-500">Total recorded expenses: <span className="font-mono font-medium">₹{expenses.reduce((s, e) => s + e.amount, 0).toLocaleString('en-IN')}</span></p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          Record Expense
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-3">Date</th>
              <th className="text-left font-medium px-4 py-3">Category & Vendor</th>
              <th className="text-left font-medium px-4 py-3">Description</th>
              <th className="text-left font-medium px-4 py-3">Method</th>
              <th className="text-right font-medium px-4 py-3">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {expenses.map((ex) => (
              <tr key={ex.id}>
                <td className="px-4 py-3 font-mono text-xs">{ex.expenseDate}</td>
                <td className="px-4 py-3">
                  <p className="font-medium">{ex.category}</p>
                  <p className="text-xs text-slate-500">{ex.vendor}</p>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{ex.description}</td>
                <td className="px-4 py-3 text-xs">{ex.paymentMethod}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">₹{ex.amount.toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreate(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Record Expense</h3>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value as Expense['category'])} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {['Utilities', 'Chemicals & Supplies', 'Payroll', 'Maintenance', 'Fuel & Fleet', 'Rent', 'Marketing'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input required value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Vendor Name" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input required value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <input required type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (INR)" className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
              <select value={method} onChange={(e) => setMethod(e.target.value as Expense['paymentMethod'])} className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                {['UPI', 'Bank Transfer', 'Cash', 'Corporate Card'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Save Expense</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
