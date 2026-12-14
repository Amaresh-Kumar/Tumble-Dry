import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Download, Printer, Filter } from 'lucide-react';
import { authFetch } from '../lib/apiClient.ts';
import { parseTimestampMs } from '../shared/utils.ts';
import type {
  Branch,
  Customer,
  Expense,
  Invoice,
  LogisticsTask,
  Order,
  ProductionBatch,
} from '../shared/types.ts';

interface Props {
  mode: 'overview' | 'analytics';
  orders: Order[];
  customers: Customer[];
  branches: Branch[];
  invoices: Invoice[];
  expenses: Expense[];
  logisticsTasks: LogisticsTask[];
  batches: ProductionBatch[];
  onNavigateOrders: () => void;
}

const CHART_COLORS = ['#0d9488', '#2563eb', '#0f172a', '#d97706', '#64748b'];

function formatINR(val: number): string {
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export const OverviewAndAnalytics: React.FC<Props> = ({
  mode,
  orders,
  customers,
  branches,
  invoices,
  expenses,
  logisticsTasks,
  onNavigateOrders,
}) => {
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [serviceFilter, setServiceFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [exporting, setExporting] = useState(false);

  const filteredOrders = useMemo(() => {
    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return orders.filter((o) => {
      if (branchFilter !== 'all' && o.branchId !== branchFilter) return false;
      if (serviceFilter !== 'all' && !o.serviceSummary.toLowerCase().includes(serviceFilter.toLowerCase())) return false;
      if (dateRange !== 'all') {
        const ts = parseTimestampMs(o.createdAt) ?? now;
        if (dateRange === 'today') {
          if (ts < todayStart.getTime()) return false;
        } else {
          const diffDays = (now - ts) / 86_400_000;
          if (dateRange === '7d' && diffDays > 7) return false;
          if (dateRange === '30d' && diffDays > 30) return false;
        }
      }
      return true;
    });
  }, [orders, branchFilter, serviceFilter, dateRange]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => branchFilter === 'all' || e.branchId === branchFilter);
  }, [expenses, branchFilter]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((i) => branchFilter === 'all' || i.branchId === branchFilter);
  }, [invoices, branchFilter]);

  const kpis = useMemo(() => {
    const nowDate = new Date();
    const localTodayStamp = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, '0')}${String(nowDate.getDate()).padStart(2, '0')}`;
    const todayStartMs = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
    const totalOrders = filteredOrders.length;
    const todaysOrders = filteredOrders.filter((o) => {
      const ts = parseTimestampMs(o.createdAt);
      return (ts !== null && ts >= todayStartMs) || o.orderNumber.includes(localTodayStamp);
    }).length;
    const completedOrders = filteredOrders.filter((o) => o.stage === 'Completed' || o.stage === 'Delivered').length;
    const delayedOrders = filteredOrders.filter((o) => o.exceptionStatus === 'Delayed').length;
    const inProgressOrders = filteredOrders.filter((o) => o.stage !== 'Completed' && o.exceptionStatus !== 'Cancelled').length;
    const pendingDeliveries = logisticsTasks.filter(
      (t) => t.taskType === 'Delivery' && t.status !== 'Completed' && (branchFilter === 'all' || t.branchId === branchFilter)
    ).length;

    const totalRevenue = filteredOrders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);
    const totalPaid = filteredInvoices.reduce((acc, inv) => acc + (inv.paidAmount || 0), 0);
    const outstandingPayments = Math.max(0, totalRevenue - totalPaid);
    const totalExpenses = filteredExpenses.reduce((acc, ex) => acc + (ex.amount || 0), 0);
    const netPerformance = totalRevenue - totalExpenses;

    return {
      totalOrders,
      todaysOrders,
      completedOrders,
      delayedOrders,
      inProgressOrders,
      pendingDeliveries,
      totalCustomers: customers.filter((c) => branchFilter === 'all' || c.branchId === branchFilter).length,
      totalRevenue,
      outstandingPayments,
      totalExpenses,
      netPerformance,
    };
  }, [filteredOrders, filteredInvoices, filteredExpenses, logisticsTasks, customers, branchFilter]);

  const stageChartData = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of filteredOrders) {
      counts[o.stage] = (counts[o.stage] || 0) + 1;
    }
    return Object.entries(counts).map(([stage, count]) => ({
      stage: stage.length > 16 ? `${stage.slice(0, 15)}…` : stage,
      count,
    }));
  }, [filteredOrders]);

  const serviceRevenueData = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const o of filteredOrders) {
      const key = o.serviceSummary.split('·')[0].trim() || 'Standard Laundry';
      totals[key] = (totals[key] || 0) + (o.totalAmount || 0);
    }
    return Object.entries(totals).map(([name, revenue]) => ({
      name,
      revenue: Math.round(revenue),
    }));
  }, [filteredOrders]);

  const branchPerformanceData = useMemo(() => {
    return branches.map((b) => {
      const bOrders = orders.filter((o) => o.branchId === b.id);
      const rev = bOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
      const exp = expenses.filter((e) => e.branchId === b.id).reduce((s, e) => s + (e.amount || 0), 0);
      return {
        branch: b.code,
        name: b.name,
        orders: bOrders.length,
        revenue: Math.round(rev),
        expenses: Math.round(exp),
        net: Math.round(rev - exp),
      };
    });
  }, [branches, orders, expenses]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const headers = ['Order Number', 'Customer', 'Branch', 'Stage', 'Priority', 'Weight (kg)', 'Total (INR)', 'Paid (INR)', 'Payment Status'];
      const rows = filteredOrders.map((o) => [
        o.orderNumber,
        o.customerName,
        branches.find((b) => b.id === o.branchId)?.code || o.branchId,
        o.stage,
        o.priority,
        o.weightKg,
        o.totalAmount,
        o.paidAmount,
        o.paymentStatus,
      ]);
      const res = await authFetch('/api/reports/export-csv', {
        method: 'POST',
        body: JSON.stringify({
          filename: `tumble_dry_${mode}_${new Date().toISOString().slice(0, 10)}`,
          headers,
          rows,
        }),
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tumble_dry_${mode}_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter & Export Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            aria-label="Filter by branch"
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as 'all' | 'today' | '7d' | '30d')}
            aria-label="Filter by date range"
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>

          <input
            type="text"
            value={serviceFilter === 'all' ? '' : serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value || 'all')}
            placeholder="Filter by service..."
            className="text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export Excel / CSV'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-teal-600 text-white hover:opacity-90 rounded-lg transition-opacity whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF Report
          </button>
        </div>
      </div>

      {/* Primary KPI Grid (100% Calculated from Firestore Records) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[
          { label: 'Total Orders', value: kpis.totalOrders, sub: `${kpis.todaysOrders} today` },
          { label: 'In Progress', value: kpis.inProgressOrders, sub: `${kpis.delayedOrders} delayed` },
          { label: 'Completed', value: kpis.completedOrders, sub: `${kpis.pendingDeliveries} pending delivery` },
          { label: 'Gross Revenue', value: formatINR(kpis.totalRevenue), sub: `${formatINR(kpis.outstandingPayments)} outstanding` },
          { label: 'Operating Expenses', value: formatINR(kpis.totalExpenses), sub: 'Verified ledger' },
          { label: 'Net Performance', value: formatINR(kpis.netPerformance), sub: `${kpis.totalCustomers} customers` },
        ].map((item) => (
          <div
            key={item.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className="text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums font-mono">
              {item.value}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{item.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Branch Revenue vs Expenses</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Live comparison from database invoices and expense entries</p>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branchPerformanceData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="branch" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="revenue" name="Revenue (INR)" fill="#0d9488" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses (INR)" fill="#0f172a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Orders by Lifecycle Stage</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Real-time distribution across washing, QC, and dispatch</p>
            </div>
            <button
              type="button"
              onClick={onNavigateOrders}
              className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Open Orders
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stageChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Area type="monotone" dataKey="count" name="Orders" stroke="#2563eb" fill="#2563eb" fillOpacity={0.18} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Service-Wise Revenue & Branch Performance Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Service Revenue Mix</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Share by laundry category</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={serviceRevenueData} dataKey="revenue" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={3}>
                  {serviceRevenueData.map((entry, idx) => (
                    <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1.5 mt-2">
            {serviceRevenueData.map((s, idx) => (
              <div key={s.name} className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300 truncate">{idx + 1}. {s.name}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(s.revenue)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Branch Operating Ledger</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Active orders, revenue, expenses, and net operating margin per store</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Branch</th>
                  <th className="text-right font-medium px-4 py-2.5">Orders</th>
                  <th className="text-right font-medium px-4 py-2.5">Revenue</th>
                  <th className="text-right font-medium px-4 py-2.5">Expenses</th>
                  <th className="text-right font-medium px-4 py-2.5">Net Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {branchPerformanceData.map((row) => (
                  <tr key={row.branch} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{row.name}</p>
                      <p className="text-xs font-mono text-slate-500">{row.branch}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{row.orders}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(row.revenue)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(row.expenses)}</td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${row.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {formatINR(row.net)}
                    </td>
                  </tr>
                ))}
                {branchPerformanceData.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                      No branch data recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
