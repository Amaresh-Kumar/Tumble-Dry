import React, { useMemo, useState } from 'react';
import { Plus, QrCode, Search, ArrowRight, X, Printer, AlertCircle } from 'lucide-react';
import { ORDER_STAGES, type Branch, type Customer, type LaundryService, type Order, type OrderExceptionStatus, type OrderHistoryEntry, type OrderPriority } from '../shared/types.ts';
import { formatDateTime } from '../shared/utils.ts';
import { createOrderWithInvoice, fetchOrderHistory, updateOrderStage } from '../lib/workspaceService.ts';
import { QrCodeSvg } from './QrCodeSvg.tsx';

interface Props {
  orders: Order[];
  customers: Customer[];
  branches: Branch[];
  services: LaundryService[];
  actorName: string;
  actorRole: string;
  canCreateOrder: boolean;
  isCustomerView?: boolean;
  onRefresh: () => Promise<void>;
  onBroadcast: (event: string, payload: Record<string, unknown>) => Promise<void>;
}

export const OrdersModule: React.FC<Props> = ({
  orders,
  customers,
  branches,
  services,
  actorName,
  canCreateOrder,
  isCustomerView = false,
  onRefresh,
  onBroadcast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderHistory, setOrderHistory] = useState<OrderHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Create Order Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const [qrError, setQrError] = useState('');

  const [newCustomerId, setNewCustomerId] = useState('');
  const [newBranchId, setNewBranchId] = useState('');
  const [newServiceId, setNewServiceId] = useState('');
  const [newPriority, setNewPriority] = useState<OrderPriority>('Standard');
  const [newWeightKg, setNewWeightKg] = useState('4.5');
  const [newGarmentCount, setNewGarmentCount] = useState('12');
  const [newGarmentType, setNewGarmentType] = useState('Mixed Cotton & Formals');
  const [newSpecialInstructions, setNewSpecialInstructions] = useState('');
  const [newStainNotes, setNewStainNotes] = useState('');
  const [newAdvancePaid, setNewAdvancePaid] = useState('0');
  const [saving, setSaving] = useState(false);

  // Stage transition state
  const [transitionNote, setTransitionNote] = useState('');
  const [customStage, setCustomStage] = useState('');
  const [customException, setCustomException] = useState<OrderExceptionStatus>('None');

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (stageFilter !== 'all' && o.stage !== stageFilter) return false;
      if (priorityFilter !== 'all' && o.priority !== priorityFilter) return false;
      if (q) {
        const matches =
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.serviceSummary.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [orders, searchQuery, stageFilter, priorityFilter]);

  const openOrderDetail = async (order: Order) => {
    setSelectedOrder(order);
    setCustomStage(order.stage);
    setCustomException(order.exceptionStatus);
    setTransitionNote('');
    setHistoryLoading(true);
    try {
      const hist = await fetchOrderHistory(order.id);
      setOrderHistory(hist);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleQrLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = qrInput.trim().toUpperCase();
    const match = orders.find((o) => o.orderNumber.toUpperCase() === cleaned || o.id.toUpperCase() === cleaned);
    if (!match) {
      setQrError(`No active order matched QR code "${cleaned}".`);
      return;
    }
    setQrError('');
    setShowQrModal(false);
    setQrInput('');
    void openOrderDetail(match);
  };

  const activeServices = useMemo(() => services.filter((s) => s.active), [services]);

  const selectedServiceObj = useMemo(
    () => activeServices.find((s) => s.id === (newServiceId || activeServices[0]?.id)) || activeServices[0],
    [activeServices, newServiceId]
  );

  const pricingPreview = useMemo(() => {
    if (!selectedServiceObj) return { subtotal: 0, tax: 0, total: 0 };
    const weight = Math.max(0.5, Number(newWeightKg) || 1);
    const qty = Math.max(1, Number(newGarmentCount) || 1);
    const units = selectedServiceObj.pricingModel === 'per_kg' ? weight : qty;
    let base = units * selectedServiceObj.basePrice;
    if (newPriority === 'Express') base *= 1 + selectedServiceObj.expressSurchargePct / 100;
    if (newPriority === 'Same-Day VIP') base *= 1 + (selectedServiceObj.expressSurchargePct + 15) / 100;
    const subtotal = Number(base.toFixed(2));
    const tax = Number(((subtotal * selectedServiceObj.taxRatePct) / 100).toFixed(2));
    return { subtotal, tax, total: Number((subtotal + tax).toFixed(2)) };
  }, [selectedServiceObj, newWeightKg, newGarmentCount, newPriority]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = isCustomerView
      ? { id: 'self', name: actorName, phone: '+91 90000 00000' }
      : customers.find((c) => c.id === (newCustomerId || customers[0]?.id));
    const br = branches.find((b) => b.id === (newBranchId || branches[0]?.id));
    if (!cust || !br || !selectedServiceObj) return;

    setSaving(true);
    try {
      const dateCode = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const seq = Math.floor(1000 + Math.random() * 9000);
      const orderNumber = `TD-${dateCode}-${seq}`;
      const weight = Math.max(0.5, Number(newWeightKg) || 1);
      const qty = Math.max(1, Number(newGarmentCount) || 1);
      const paid = isCustomerView ? 0 : Math.min(pricingPreview.total, Math.max(0, Number(newAdvancePaid) || 0));
      const expectedDate = formatDateTime(Date.now() + (selectedServiceObj.turnaroundHours || 48) * 3600_000);

      const { orderId } = await createOrderWithInvoice({
        order: {
          orderNumber,
          branchId: br.id,
          customerId: cust.id,
          customerName: cust.name,
          customerPhone: cust.phone,
          stage: 'Order Created',
          exceptionStatus: 'None',
          priority: newPriority,
          serviceSummary: `${selectedServiceObj.name} · ${selectedServiceObj.pricingModel === 'per_kg' ? `${weight} kg` : `${qty} pcs`}`,
          weightKg: weight,
          garmentCount: qty,
          items: [
            {
              serviceId: selectedServiceObj.id,
              serviceName: selectedServiceObj.name,
              garmentType: newGarmentType.trim() || 'Standard Garments',
              quantity: qty,
              weightKg: weight,
              unitPrice: selectedServiceObj.basePrice,
              lineTotal: pricingPreview.subtotal,
            },
          ],
          specialInstructions: newSpecialInstructions.trim(),
          stainNotes: newStainNotes.trim(),
          assignedEmployeeName: isCustomerView ? 'Store Team' : actorName,
          expectedCompletionAt: expectedDate,
          subtotal: pricingPreview.subtotal,
          taxAmount: pricingPreview.tax,
          discountAmount: 0,
          totalAmount: pricingPreview.total,
          paidAmount: paid,
          paymentStatus: paid >= pricingPreview.total ? 'Paid' : paid > 0 ? 'Partial' : 'Pending',
          sourceChannel: isCustomerView ? 'Customer App' : 'Walk-In',
          externalOrderId: '',
          internalNotes: '',
          customerVisibleTracking: true,
        },
      });

      if (!isCustomerView) {
        await onBroadcast('order:created', { orderId, orderNumber, customerName: cust.name });
      }
      setShowCreateModal(false);
      setNewSpecialInstructions('');
      setNewStainNotes('');
      setNewAdvancePaid('0');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceNextStage = async (order: Order) => {
    const idx = ORDER_STAGES.indexOf(order.stage as (typeof ORDER_STAGES)[number]);
    const nextStage = idx >= 0 && idx < ORDER_STAGES.length - 1 ? ORDER_STAGES[idx + 1] : order.stage;
    setSaving(true);
    try {
      await updateOrderStage({
        order,
        newStage: nextStage,
        exceptionStatus: order.exceptionStatus,
        note: transitionNote.trim() || `Advanced stage to ${nextStage}`,
      });
      await onBroadcast('order:updated', { orderId: order.id, orderNumber: order.orderNumber, stage: nextStage });
      await onRefresh();
      const updated = { ...order, stage: nextStage };
      await openOrderDetail(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleManualStageSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    try {
      await updateOrderStage({
        order: selectedOrder,
        newStage: customStage || selectedOrder.stage,
        exceptionStatus: customException,
        note: transitionNote.trim() || `Status updated (${customStage} / ${customException})`,
      });
      await onBroadcast('order:updated', { orderId: selectedOrder.id, orderNumber: selectedOrder.orderNumber, stage: customStage });
      await onRefresh();
      await openOrderDetail({ ...selectedOrder, stage: customStage, exceptionStatus: customException });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, customer, phone..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filter orders by stage"
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All 17 Lifecycle Stages</option>
            {ORDER_STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter orders by priority"
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All Priorities</option>
            <option value="Standard">Standard</option>
            <option value="Express">Express</option>
            <option value="Same-Day VIP">Same-Day VIP</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setQrError('');
              setShowQrModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <QrCode className="w-3.5 h-3.5" />
            Scan Order QR
          </button>

          {canCreateOrder && (
            <button
              type="button"
              onClick={() => {
                setNewCustomerId(customers[0]?.id || '');
                setNewBranchId(branches[0]?.id || '');
                setNewServiceId(activeServices[0]?.id || '');
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 rounded-lg transition-opacity whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {isCustomerView ? 'Book Laundry Pickup' : 'New Order'}
            </button>
          )}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-4 py-3">Order & Channel</th>
                <th className="text-left font-medium px-4 py-3">Customer</th>
                <th className="text-left font-medium px-4 py-3">Service & Load</th>
                <th className="text-left font-medium px-4 py-3">Current Stage</th>
                <th className="text-right font-medium px-4 py-3">Amount</th>
                <th className="text-right font-medium px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOrders.map((order) => (
                <tr
                  key={order.id}
                  onClick={() => void openOrderDetail(order)}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{order.orderNumber}</p>
                    <p className="text-xs text-slate-500">
                      {order.sourceChannel} · {order.priority}
                    </p>
                    {order.createdAt ? (
                      <p className="text-[11px] text-slate-400">{formatDateTime(order.createdAt)}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{order.customerName}</p>
                    <p className="text-xs font-mono text-slate-500">{order.customerPhone}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-800 dark:text-slate-200">{order.serviceSummary}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {order.garmentCount} garments · {order.weightKg} kg
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{order.stage}</p>
                    <p className={`text-xs ${order.exceptionStatus !== 'None' ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-slate-500'}`}>
                      {order.exceptionStatus !== 'None' ? `Flag: ${order.exceptionStatus}` : `Due ${order.expectedCompletionAt || 'Scheduled'}`}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    <p className="font-medium text-slate-900 dark:text-slate-100">₹{order.totalAmount.toFixed(0)}</p>
                    <p className="text-xs text-slate-500">{order.paymentStatus}</p>
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => void openOrderDetail(order)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 rounded-md transition-colors"
                    >
                      Manage
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    No orders match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 h-full overflow-y-auto border-l border-slate-200 dark:border-slate-800 p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <p className="text-xs text-slate-500 font-mono">
                  {selectedOrder.sourceChannel} · {selectedOrder.priority} · {selectedOrder.paymentStatus}
                </p>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100 font-mono">
                  {selectedOrder.orderNumber}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {selectedOrder.customerName} · {selectedOrder.customerPhone}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <QrCodeSvg value={selectedOrder.orderNumber} size={84} />
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  aria-label="Close order details"
                  className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* 17-Stage Progress & Quick Advance */}
            <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Current Stage ({ORDER_STAGES.indexOf(selectedOrder.stage as (typeof ORDER_STAGES)[number]) + 1} of 17)</p>
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedOrder.stage}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Tag
                  </button>
                  {!isCustomerView && selectedOrder.stage !== 'Completed' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleAdvanceNextStage(selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-teal-600 text-white hover:bg-teal-700 rounded-lg transition-colors"
                    >
                      Advance Next Stage
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-2">
                {ORDER_STAGES.map((st, idx) => {
                  const activeIdx = ORDER_STAGES.indexOf(selectedOrder.stage as (typeof ORDER_STAGES)[number]);
                  const isDone = idx <= activeIdx;
                  return (
                    <div
                      key={st}
                      title={st}
                      className={`px-2 py-1 rounded text-[10px] truncate font-medium border ${
                        isDone
                          ? 'bg-teal-600/10 border-teal-600/40 text-teal-800 dark:text-teal-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400'
                      }`}
                    >
                      {idx + 1}. {st}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Manual Stage / Exception Form (Admin Only) */}
            {!isCustomerView && (
              <form onSubmit={(e) => void handleManualStageSave(e)} className="space-y-3 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Update Stage or Exception Status</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={customStage}
                    onChange={(e) => setCustomStage(e.target.value)}
                    className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                  >
                    {ORDER_STAGES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <select
                    value={customException}
                    onChange={(e) => setCustomException(e.target.value as OrderExceptionStatus)}
                    className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                  >
                    {['None', 'On Hold', 'Delayed', 'Cancelled', 'Reprocessing Required', 'Refund Requested'].map((ex) => (
                      <option key={ex} value={ex}>{ex === 'None' ? 'No Exception' : ex}</option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={transitionNote}
                    onChange={(e) => setTransitionNote(e.target.value)}
                    placeholder="Inspection / washing / exception note..."
                    className="flex-1 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg whitespace-nowrap"
                  >
                    Save Status
                  </button>
                </div>
              </form>
            )}

            {/* Garment & Care Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-slate-100">Garments & Care Notes</h4>
                <p className="text-slate-700 dark:text-slate-300">{selectedOrder.serviceSummary}</p>
                <p className="text-xs text-slate-500">Stain / Damage: {selectedOrder.stainNotes || 'None recorded'}</p>
                <p className="text-xs text-slate-500">Instructions: {selectedOrder.specialInstructions || 'Standard wash protocol'}</p>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5 font-mono text-xs tabular-nums">
                <h4 className="font-sans text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">Invoice Summary</h4>
                <div className="flex justify-between"><span>Subtotal</span><span>₹{selectedOrder.subtotal.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>GST (CGST + SGST)</span><span>₹{selectedOrder.taxAmount.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Discount</span><span>-₹{selectedOrder.discountAmount.toFixed(2)}</span></div>
                <div className="flex justify-between font-semibold text-sm pt-1 border-t border-slate-200 dark:border-slate-700">
                  <span>Total</span><span>₹{selectedOrder.totalAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-teal-600 dark:text-teal-400">
                  <span>Paid</span><span>₹{selectedOrder.paidAmount.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Immutable Audit History */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Order Status History</h3>
              {historyLoading ? (
                <p className="text-xs text-slate-500">Loading status history...</p>
              ) : (
                <div className="space-y-2">
                  {orderHistory.map((h) => (
                    <div key={h.id} className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 text-xs flex justify-between gap-4">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{h.stage}</p>
                        <p className="text-slate-600 dark:text-slate-400">{h.note}</p>
                      </div>
                      <span className="text-slate-500 shrink-0">{h.changedByName}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* QR Scan Lookup Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleQrLookup} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Scan or Enter Order QR</h3>
              <button type="button" onClick={() => setShowQrModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Scan a garment tag barcode/QR with a handheld scanner or enter the order number (e.g., <code className="font-mono">TD-20261214-1001</code>).
            </p>
            <input
              type="text"
              autoFocus
              required
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="TD-20261214-1001"
              className="w-full font-mono text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
            />
            {qrError && (
              <p className="text-xs text-rose-600 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" />
                {qrError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowQrModal(false)} className="px-3 py-1.5 text-xs text-slate-600">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">
                Locate Order
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Order Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={(e) => void handleCreateOrder(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Create New Laundry Order</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {!isCustomerView && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Customer</label>
                  <select
                    value={newCustomerId}
                    onChange={(e) => setNewCustomerId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-500 mb-1">Branch</label>
                <select
                  value={newBranchId}
                  onChange={(e) => setNewBranchId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Service Category</label>
                <select
                  value={newServiceId}
                  onChange={(e) => setNewServiceId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                >
                  {activeServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (₹{s.basePrice}/{s.pricingModel.replace('per_', '')})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Priority</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as OrderPriority)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                >
                  <option value="Standard">Standard</option>
                  <option value="Express">Express</option>
                  <option value="Same-Day VIP">Same-Day VIP</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Weight (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  value={newWeightKg}
                  onChange={(e) => setNewWeightKg(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Garment Count</label>
                <input
                  type="number"
                  min="1"
                  value={newGarmentCount}
                  onChange={(e) => setNewGarmentCount(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Garment Breakdown</label>
                <input
                  type="text"
                  value={newGarmentType}
                  onChange={(e) => setNewGarmentType(e.target.value)}
                  placeholder="e.g., 6 Cotton Shirts, 4 Trousers, 2 Silk Kurtas"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Stain / Intake Notes</label>
                <input
                  type="text"
                  value={newStainNotes}
                  onChange={(e) => setNewStainNotes(e.target.value)}
                  placeholder="Collar spot, button loose..."
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
              {!isCustomerView && (
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Advance Payment (INR)</label>
                  <input
                    type="number"
                    min="0"
                    value={newAdvancePaid}
                    onChange={(e) => setNewAdvancePaid(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Washing Instructions</label>
                <input
                  type="text"
                  value={newSpecialInstructions}
                  onChange={(e) => setNewSpecialInstructions(e.target.value)}
                  placeholder="Cold wash only, zero starch..."
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/50 rounded-lg p-3 flex items-center justify-between text-xs font-mono tabular-nums">
              <span>Subtotal: ₹{pricingPreview.subtotal.toFixed(2)} · GST: ₹{pricingPreview.tax.toFixed(2)}</span>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Total: ₹{pricingPreview.total.toFixed(2)}</span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 text-xs text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || (!isCustomerView && customers.length === 0)}
                className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
              >
                {saving ? 'Creating...' : 'Create Order & Invoice'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
