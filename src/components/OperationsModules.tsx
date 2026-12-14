import React, { useState } from 'react';
import { Plus, CheckCircle2, RotateCcw, KeyRound, Wrench, Play } from 'lucide-react';
import {
  SERVICE_CATEGORIES,
  type Branch,
  type Customer,
  type LaundryService,
  type LogisticsTask,
  type Machine,
  type Order,
  type PricingModel,
  type ProductionBatch,
} from '../shared/types.ts';
import { makeId, recordAuditLog, saveDocument, updateOrderStage } from '../lib/workspaceService.ts';
import { LogisticsMapView } from './LogisticsMapView.tsx';

// --- 1. CUSTOMERS CRM MODULE ---
export const CustomersModule: React.FC<{
  customers: Customer[];
  orders: Order[];
  branches: Branch[];
  actorRole: string;
  onRefresh: () => Promise<void>;
}> = ({ customers, orders, branches, actorRole, onRefresh }) => {
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [segment, setSegment] = useState<Customer['segment']>('Regular');
  const [plan, setPlan] = useState<Customer['membershipPlan']>('None');
  const [preferences, setPreferences] = useState('');

  const filtered = customers.filter((c) => {
    if (segmentFilter !== 'all' && c.segment !== segmentFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q);
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeId('cust');
    await saveDocument(
      'customers',
      id,
      {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        primaryAddress: address.trim(),
        secondaryAddress: '',
        segment,
        membershipPlan: plan,
        loyaltyPoints: 100,
        lifetimeValue: 0,
        totalOrders: 0,
        preferences: preferences.trim(),
        complaintsCount: 0,
        rating: 5,
        branchId: branches[0]?.id || 'branch_ddg_01',
      },
      true
    );
    await recordAuditLog({
      actorRole,
      action: 'CUSTOMER_CREATED',
      resourceType: 'customers',
      resourceId: id,
      summary: `Registered customer ${name.trim()}`,
    });
    setShowAdd(false);
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setPreferences('');
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name, phone, email..."
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 w-64"
          />
          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5"
          >
            <option value="all">All Segments</option>
            {['VIP', 'Corporate', 'Regular', 'New', 'At Risk'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Customer
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Customer</th>
                <th className="text-left font-medium px-4 py-3">Segment & Plan</th>
                <th className="text-right font-medium px-4 py-3">Orders</th>
                <th className="text-right font-medium px-4 py-3">LTV</th>
                <th className="text-right font-medium px-4 py-3">Loyalty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedCustomer(c)}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{c.name}</p>
                    <p className="text-xs font-mono text-slate-500">{c.phone}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {c.segment} · {c.membershipPlan}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.totalOrders}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">₹{c.lifetimeValue.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{c.loyaltyPoints} pts</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          {selectedCustomer ? (
            <>
              <div>
                <p className="text-xs text-slate-500">{selectedCustomer.segment} · {selectedCustomer.membershipPlan}</p>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedCustomer.name}</h3>
                <p className="text-xs font-mono text-slate-500">{selectedCustomer.phone} · {selectedCustomer.email || 'No email'}</p>
              </div>
              <div className="text-xs space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                <p className="font-medium text-slate-800 dark:text-slate-200">Primary Address</p>
                <p className="text-slate-600 dark:text-slate-400">{selectedCustomer.primaryAddress}</p>
                <p className="font-medium text-slate-800 dark:text-slate-200 pt-2">Garment Preferences</p>
                <p className="text-slate-600 dark:text-slate-400">{selectedCustomer.preferences || 'No special care instructions'}</p>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Order History</p>
                {orders.filter((o) => o.customerId === selectedCustomer.id).map((o) => (
                  <div key={o.id} className="flex justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800/60">
                    <span className="font-mono">{o.orderNumber}</span>
                    <span>{o.stage}</span>
                    <span className="font-mono">₹{o.totalAmount.toFixed(0)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select a customer row to inspect addresses, care preferences, and order history.</p>
          )}
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreate(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Register Customer</h3>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (+91 ...)" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Primary Address" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <select value={segment} onChange={(e) => setSegment(e.target.value as Customer['segment'])} className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                {['New', 'Regular', 'VIP', 'Corporate', 'At Risk'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={plan} onChange={(e) => setPlan(e.target.value as Customer['membershipPlan'])} className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                {['None', 'Silver Care', 'Gold Press', 'Enterprise Linen'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <input value={preferences} onChange={(e) => setPreferences(e.target.value)} placeholder="Special garment instructions" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Save Customer</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- 2. SERVICES & PRICING MODULE ---
export const ServicesModule: React.FC<{
  services: LaundryService[];
  canEdit: boolean;
  actorRole: string;
  onRefresh: () => Promise<void>;
}> = ({ services, canEdit, actorRole, onRefresh }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(SERVICE_CATEGORIES[0]);
  const [pricingModel, setPricingModel] = useState<PricingModel>('per_kg');
  const [basePrice, setBasePrice] = useState('99');
  const [expressPct, setExpressPct] = useState('40');
  const [taxPct, setTaxPct] = useState('18');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeId('srv');
    await saveDocument(
      'services',
      id,
      {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        category,
        pricingModel,
        basePrice: Number(basePrice) || 0,
        expressSurchargePct: Number(expressPct) || 0,
        taxRatePct: Number(taxPct) || 18,
        promoDiscountPct: 0,
        membershipDiscountPct: 10,
        turnaroundHours: 48,
        active: true,
      },
      true
    );
    await recordAuditLog({
      actorRole,
      action: 'SERVICE_CREATED',
      resourceType: 'services',
      resourceId: id,
      summary: `Added service ${name.trim()} (₹${basePrice})`,
    });
    setShowAdd(false);
    setCode('');
    setName('');
    await onRefresh();
  };

  const toggleActive = async (srv: LaundryService) => {
    await saveDocument('services', srv.id, { active: !srv.active }, false);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dynamic Service & Pricing Catalog</h3>
          <p className="text-xs text-slate-500">Shared with the Customer App via <code className="font-mono">/api/v1/integration/catalog</code></p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Service
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
            <tr>
              <th className="text-left font-medium px-4 py-3">Code & Service</th>
              <th className="text-left font-medium px-4 py-3">Category</th>
              <th className="text-left font-medium px-4 py-3">Model</th>
              <th className="text-right font-medium px-4 py-3">Base Price</th>
              <th className="text-right font-medium px-4 py-3">Express + GST</th>
              <th className="text-right font-medium px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {services.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900 dark:text-slate-100">{s.name}</p>
                  <p className="text-xs font-mono text-slate-500">{s.code} · {s.turnaroundHours || 48}h SLA</p>
                </td>
                <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s.category}</td>
                <td className="px-4 py-3 font-mono text-xs">{s.pricingModel}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">₹{s.basePrice}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-500">
                  +{s.expressSurchargePct}% · GST {s.taxRatePct}%
                </td>
                <td className="px-4 py-3 text-right">
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => void toggleActive(s)}
                      className={`text-xs font-medium px-2.5 py-1 rounded-md border ${
                        s.active
                          ? 'border-teal-600/30 text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/30'
                          : 'border-slate-300 text-slate-500'
                      }`}
                    >
                      {s.active ? 'Active' : 'Disabled'}
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">{s.active ? 'Active' : 'Disabled'}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleSave(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Add Service Tier</h3>
            <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code (e.g., DC-SILK)" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Service Name" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={pricingModel} onChange={(e) => setPricingModel(e.target.value as PricingModel)} className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
                <option value="per_kg">Per Kilogram</option>
                <option value="per_garment">Per Garment</option>
                <option value="per_piece">Per Piece</option>
              </select>
              <input required type="number" value={basePrice} onChange={(e) => setBasePrice(e.target.value)} placeholder="Base Price" className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" value={expressPct} onChange={(e) => setExpressPct(e.target.value)} placeholder="Express %" className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
              <input type="number" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} placeholder="GST %" className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Save Service</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- 3. PRODUCTION & QUALITY CONTROL MODULE ---
export const ProductionModule: React.FC<{
  machines: Machine[];
  batches: ProductionBatch[];
  orders: Order[];
  actorName: string;
  actorRole: string;
  canApproveQC: boolean;
  onRefresh: () => Promise<void>;
  onBroadcast: (event: string, payload: Record<string, unknown>) => Promise<void>;
}> = ({ machines, batches, orders, actorName, actorRole, canApproveQC, onRefresh, onBroadcast }) => {
  const [showNewBatch, setShowNewBatch] = useState(false);
  const [selOrderId, setSelOrderId] = useState('');
  const [selMachineId, setSelMachineId] = useState('');
  const [fabricType, setFabricType] = useState('Cotton & Linen');
  const [cycleProgram, setCycleProgram] = useState('40C Standard Hygiene');
  const [detergentMl, setDetergentMl] = useState('150');

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === (selOrderId || orders[0]?.id));
    const machine = machines.find((m) => m.id === (selMachineId || machines[0]?.id));
    if (!order || !machine) return;
    const id = makeId('batch');
    const batchCode = `BATCH-${Math.floor(500 + Math.random() * 499)}`;

    await saveDocument(
      'productionBatches',
      id,
      {
        batchCode,
        branchId: order.branchId,
        machineId: machine.id,
        machineName: machine.name,
        orderNumber: order.orderNumber,
        orderId: order.id,
        fabricType,
        cycleProgram,
        detergentMl: Number(detergentMl) || 120,
        assignedStaffName: actorName,
        status: 'Washing',
        qcNotes: '',
      },
      true
    );
    await saveDocument('machines', machine.id, { status: 'Running', currentBatchCode: batchCode, totalCycles: machine.totalCycles + 1 }, false);
    await updateOrderStage({
      order,
      newStage: 'Washing In Progress',
      note: `Allocated to ${machine.name} (${batchCode})`,
    });
    await onBroadcast('production:updated', { batchCode, orderNumber: order.orderNumber });
    setShowNewBatch(false);
    await onRefresh();
  };

  const advanceBatch = async (b: ProductionBatch, nextStatus: ProductionBatch['status'], qcNotes?: string) => {
    await saveDocument('productionBatches', b.id, { status: nextStatus, qcNotes: qcNotes ?? b.qcNotes ?? '' }, false);
    const linkedOrder = orders.find((o) => o.id === b.orderId);
    if (linkedOrder) {
      const stageMap: Partial<Record<ProductionBatch['status'], string>> = {
        Drying: 'Drying In Progress',
        Finishing: 'Ironing / Finishing',
        'QC Pending': 'Quality Inspection',
        'QC Approved': 'Packaging',
        Reprocessing: 'Washing Pending',
      };
      const nextStage = stageMap[nextStatus];
      if (nextStage) {
        await updateOrderStage({
          order: linkedOrder,
          newStage: nextStage,
          exceptionStatus: nextStatus === 'Reprocessing' ? 'Reprocessing Required' : 'None',
          note: qcNotes || `Production batch ${b.batchCode} moved to ${nextStatus}`,
        });
      }
    }
    if (nextStatus === 'QC Approved') {
      const m = machines.find((x) => x.id === b.machineId);
      if (m) {
        await saveDocument('machines', m.id, { status: 'Available', currentBatchCode: '' }, false);
      }
    }
    await onBroadcast('production:updated', { batchCode: b.batchCode, status: nextStatus });
    await onRefresh();
  };

  const toggleMachineMaintenance = async (m: Machine) => {
    const next = m.status === 'Maintenance' ? 'Available' : 'Maintenance';
    await saveDocument('machines', m.id, { status: next, currentBatchCode: '' }, false);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Machine Fleet */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Machine Allocation & Maintenance</h3>
            <p className="text-xs text-slate-500">Manual floor updates with capacity tracking across washers, dryers, and steam presses</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelOrderId(orders[0]?.id || '');
              setSelMachineId(machines.find((m) => m.status === 'Available')?.id || machines[0]?.id || '');
              setShowNewBatch(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
          >
            <Play className="w-3.5 h-3.5" />
            Allocate New Batch
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {machines.map((m) => (
            <div key={m.id} className="border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold">{m.code}</span>
                <span className={`font-medium ${m.status === 'Available' ? 'text-emerald-600' : m.status === 'Running' ? 'text-blue-600' : 'text-amber-600'}`}>
                  {m.status}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{m.name}</p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {m.capacityKg} kg · {m.totalCycles} cycles
              </p>
              {m.currentBatchCode && (
                <p className="text-[11px] font-mono text-teal-600 dark:text-teal-400">Active: {m.currentBatchCode}</p>
              )}
              <button
                type="button"
                onClick={() => void toggleMachineMaintenance(m)}
                className="w-full inline-flex items-center justify-center gap-1 text-[11px] py-1 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Wrench className="w-3 h-3" />
                {m.status === 'Maintenance' ? 'Mark Available' : 'Maintenance'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Active Production & QC Inspection Queue */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Production Batches & Quality Control Queue</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Batch & Order</th>
                <th className="text-left font-medium px-4 py-3">Machine & Program</th>
                <th className="text-left font-medium px-4 py-3">Operator</th>
                <th className="text-left font-medium px-4 py-3">Stage</th>
                <th className="text-right font-medium px-4 py-3">Workflow Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {batches.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{b.batchCode}</p>
                    <p className="text-xs font-mono text-slate-500">{b.orderNumber}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-slate-800 dark:text-slate-200">{b.machineName}</p>
                    <p className="text-xs text-slate-500">{b.fabricType} · {b.cycleProgram} · {b.detergentMl}ml</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{b.assignedStaffName}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{b.status}</p>
                    {b.qcNotes && <p className="text-xs text-slate-500">{b.qcNotes}</p>}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {b.status === 'Washing' && (
                      <button type="button" onClick={() => void advanceBatch(b, 'Drying')} className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 rounded">
                        Move to Drying
                      </button>
                    )}
                    {b.status === 'Drying' && (
                      <button type="button" onClick={() => void advanceBatch(b, 'Finishing')} className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 rounded">
                        Move to Finishing
                      </button>
                    )}
                    {b.status === 'Finishing' && (
                      <button type="button" onClick={() => void advanceBatch(b, 'QC Pending')} className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 rounded">
                        Send to QC
                      </button>
                    )}
                    {b.status === 'QC Pending' && canApproveQC && (
                      <>
                        <button
                          type="button"
                          onClick={() => void advanceBatch(b, 'QC Approved', 'Passed garment stain & press inspection')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-teal-600 text-white rounded"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Approve QC
                        </button>
                        <button
                          type="button"
                          onClick={() => void advanceBatch(b, 'Reprocessing', 'Failed QC: residual collar mark')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-amber-600 text-white rounded"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reprocess
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showNewBatch && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreateBatch(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Allocate Production Batch</h3>
            <select value={selOrderId} onChange={(e) => setSelOrderId(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} — {o.customerName}</option>)}
            </select>
            <select value={selMachineId} onChange={(e) => setSelMachineId(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {machines.map((m) => <option key={m.id} value={m.id}>{m.code} — {m.name} ({m.status})</option>)}
            </select>
            <input value={fabricType} onChange={(e) => setFabricType(e.target.value)} placeholder="Fabric Classification" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input value={cycleProgram} onChange={(e) => setCycleProgram(e.target.value)} placeholder="Wash Cycle Program" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input type="number" value={detergentMl} onChange={(e) => setDetergentMl(e.target.value)} placeholder="Detergent (ml)" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 font-mono" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewBatch(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Start Batch</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- 4. PICKUP & DELIVERY LOGISTICS MODULE ---
export const LogisticsModule: React.FC<{
  tasks: LogisticsTask[];
  branches: Branch[];
  orders: Order[];
  actorName: string;
  actorRole: string;
  onRefresh: () => Promise<void>;
  onBroadcast: (event: string, payload: Record<string, unknown>) => Promise<void>;
}> = ({ tasks, branches, orders, actorName, actorRole, onRefresh, onBroadcast }) => {
  const [selectedTask, setSelectedTask] = useState<LogisticsTask | null>(tasks[0] || null);
  const [otpModalTask, setOtpModalTask] = useState<LogisticsTask | null>(null);
  const [enteredOtp, setEnteredOtp] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [otpError, setOtpError] = useState('');
  const [showAddTask, setShowAddTask] = useState(false);

  const [newTaskType, setNewTaskType] = useState<'Pickup' | 'Delivery'>('Delivery');
  const [newOrderId, setNewOrderId] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newSlot, setNewSlot] = useState('5:00 PM – 7:00 PM');
  const [newDriver, setNewDriver] = useState('Manoj Kumar');

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpModalTask) return;
    if (enteredOtp.trim() !== otpModalTask.otpCode) {
      setOtpError(`OTP mismatch. Expected 4-digit customer code (${otpModalTask.otpCode} for demo verification).`);
      return;
    }
    await saveDocument('logisticsTasks', otpModalTask.id, {
      status: 'Completed',
      otpVerified: true,
      proofNote: proofNote.trim() || 'Delivered with OTP verification',
    }, false);
    const linked = orders.find((o) => o.id === otpModalTask.orderId);
    if (linked) {
      await updateOrderStage({
        order: linked,
        newStage: otpModalTask.taskType === 'Delivery' ? 'Delivered' : 'Order Received',
        note: `${otpModalTask.taskType} verified via OTP`,
      });
    }
    await onBroadcast('logistics:updated', { orderNumber: otpModalTask.orderNumber, status: 'Completed' });
    setOtpModalTask(null);
    setEnteredOtp('');
    setProofNote('');
    setOtpError('');
    await onRefresh();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === (newOrderId || orders[0]?.id));
    if (!order) return;
    const id = makeId('log');
    const otp = String(Math.floor(1000 + Math.random() * 9000));
    await saveDocument(
      'logisticsTasks',
      id,
      {
        taskType: newTaskType,
        orderId: order.id,
        orderNumber: order.orderNumber,
        branchId: order.branchId,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        address: newAddress.trim(),
        timeSlot: newSlot,
        driverName: newDriver,
        status: 'Assigned',
        deliveryCharge: newTaskType === 'Delivery' ? 40 : 0,
        otpCode: otp,
        otpVerified: false,
        proofNote: '',
      },
      true
    );
    await onBroadcast('logistics:updated', { orderNumber: order.orderNumber, taskType: newTaskType });
    setShowAddTask(false);
    setNewAddress('');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <LogisticsMapView branches={branches} selectedTask={selectedTask} />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Pickup & Delivery Dispatch Queue</h3>
            <p className="text-xs text-slate-500">Click any task row to compute driving distance and route polyline on the map</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewOrderId(orders[0]?.id || '');
              setShowAddTask(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Schedule Dispatch
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="text-left font-medium px-4 py-3">Type & Order</th>
                <th className="text-left font-medium px-4 py-3">Customer & Address</th>
                <th className="text-left font-medium px-4 py-3">Driver & Slot</th>
                <th className="text-left font-medium px-4 py-3">Status</th>
                <th className="text-right font-medium px-4 py-3">OTP & Proof</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {tasks.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => setSelectedTask(t)}
                  className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 ${selectedTask?.id === t.id ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''}`}
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{t.taskType}</p>
                    <p className="text-xs font-mono text-slate-500">{t.orderNumber}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{t.customerName}</p>
                    <p className="text-xs text-slate-500 max-w-xs truncate">{t.address}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="text-slate-800 dark:text-slate-200">{t.driverName || 'Unassigned'}</p>
                    <p className="text-slate-500">{t.timeSlot}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-medium ${t.status === 'Completed' ? 'text-emerald-600' : t.status === 'Failed' ? 'text-rose-600' : 'text-blue-600'}`}>
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {t.status !== 'Completed' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOtpModalTask(t);
                          setOtpError('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-teal-600 text-white rounded-md"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Verify OTP
                      </button>
                    ) : (
                      <span className="text-xs font-mono text-slate-500">OTP Verified</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {otpModalTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleConfirmOtp(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 text-sm">
            <h3 className="text-base font-semibold">Confirm {otpModalTask.taskType} via Customer OTP</h3>
            <p className="text-xs text-slate-500">
              Order <span className="font-mono">{otpModalTask.orderNumber}</span> · Customer OTP code: <span className="font-mono font-semibold">{otpModalTask.otpCode}</span>
            </p>
            <input
              required
              value={enteredOtp}
              onChange={(e) => setEnteredOtp(e.target.value)}
              placeholder="Enter 4-digit OTP"
              className="w-full font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
            />
            <input
              value={proofNote}
              onChange={(e) => setProofNote(e.target.value)}
              placeholder="Proof of delivery / garment count note"
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2"
            />
            {otpError && <p className="text-xs text-rose-600">{otpError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOtpModalTask(null)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-teal-600 text-white rounded-lg">Complete Task</button>
            </div>
          </form>
        </div>
      )}

      {showAddTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={(e) => void handleCreateTask(e)} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-3 text-sm">
            <h3 className="text-base font-semibold">Schedule Pickup / Delivery</h3>
            <select value={newTaskType} onChange={(e) => setNewTaskType(e.target.value as 'Pickup' | 'Delivery')} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              <option value="Delivery">Delivery</option>
              <option value="Pickup">Pickup</option>
            </select>
            <select value={newOrderId} onChange={(e) => setNewOrderId(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2">
              {orders.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} — {o.customerName}</option>)}
            </select>
            <input required value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="Customer Street Address (e.g., Neeladri Nagar, Doddathoguru, Bengaluru 560100)" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input value={newSlot} onChange={(e) => setNewSlot(e.target.value)} placeholder="Time Slot" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <input value={newDriver} onChange={(e) => setNewDriver(e.target.value)} placeholder="Assigned Driver" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddTask(false)} className="px-3 py-1.5 text-xs text-slate-500">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white rounded-lg">Schedule Task</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
