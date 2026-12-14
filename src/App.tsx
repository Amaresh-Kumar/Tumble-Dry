import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  Clock,
  CreditCard,
  Factory,
  Layers,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings as SettingsIcon,
  Smartphone,
  Sun,
  Tag,
  Truck,
  Users,
  UserCheck,
  Webhook,
  X,
} from 'lucide-react';
import {
  fetchAuthStatus,
  loginWithCredentials,
  logOut,
  registerCustomerAccount,
  setupInitialAdmin,
  type AuthStatusResponse,
} from './lib/apiClient.ts';
import { fetchAllWorkspaceData, seedEnterpriseWorkspace } from './lib/workspaceService.ts';
import { ALL_ROLES, getPermissionsForRole } from './lib/rbac.ts';
import { formatLiveClock } from './shared/utils.ts';
import { useRealtimeSocket } from './lib/useRealtimeSocket.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OverviewAndAnalytics } from './components/OverviewAndAnalytics.tsx';
import { OrdersModule } from './components/OrdersModule.tsx';
import { CustomersModule, LogisticsModule, ProductionModule, ServicesModule } from './components/OperationsModules.tsx';
import { BillingModule, EmployeesModule, ExpensesModule, InventoryModule } from './components/FinanceAndResourceModules.tsx';
import {
  BranchesModule,
  IntegrationsModule,
  MobileStaffCompanion,
  NotificationsModule,
  SettingsModule,
} from './components/AdminAndIntegrationModules.tsx';
import type {
  AuditLogEntry,
  Branch,
  BusinessSettings,
  Customer,
  Expense,
  IntegrationEvent,
  InventoryItem,
  Invoice,
  LaundryService,
  LogisticsTask,
  Machine,
  NavSection,
  NotificationItem,
  NotificationTemplate,
  Order,
  PaymentRecord,
  ProductionBatch,
  PurchaseOrder,
  StaffUser,
  UserRole,
} from './shared/types.ts';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'services', label: 'Services and Pricing', icon: Tag },
  { id: 'production', label: 'Production', icon: Factory },
  { id: 'logistics', label: 'Pickup and Delivery', icon: Truck },
  { id: 'employees', label: 'Employees', icon: UserCheck },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'billing', label: 'Payments and Billing', icon: CreditCard },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'branches', label: 'Branches', icon: Building2 },
  { id: 'integrations', label: 'Integrations', icon: Webhook },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authView, setAuthView] = useState<'setup' | 'login' | 'register-customer'>('login');
  const [staffProfile, setStaffProfile] = useState<StaffUser | null>(null);
  const [rolePreview, setRolePreview] = useState<UserRole | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMode, setMobileMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());

  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [isSeeded, setIsSeeded] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [identifierInput, setIdentifierInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Domain State
  const [branches, setBranches] = useState<Branch[]>([]);
  const [services, setServices] = useState<LaundryService[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [batches, setBatches] = useState<ProductionBatch[]>([]);
  const [logisticsTasks, setLogisticsTasks] = useState<LogisticsTask[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [integrationEvents, setIntegrationEvents] = useState<IntegrationEvent[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [businessSettings, setBusinessSettings] = useState<BusinessSettings | null>(null);

  // Real-time live clock (updates every second)
  useEffect(() => {
    const timer = window.setInterval(() => setLiveNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { dateLabel, timeLabel } = useMemo(() => formatLiveClock(liveNow), [liveNow]);

  // Theme sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Google Maps Quota listener
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const effectiveRole: UserRole = rolePreview || staffProfile?.role || 'Customer';
  const permissions = useMemo(() => getPermissionsForRole(effectiveRole), [effectiveRole]);

  const loadWorkspace = useCallback(async (roleToLoad: UserRole) => {
    setLoadingData(true);
    try {
      const data = await fetchAllWorkspaceData(roleToLoad);
      setBranches(data.branches);
      setServices(data.services);
      setCustomers(data.customers);
      setOrders(data.orders);
      setMachines(data.machines);
      setBatches(data.productionBatches);
      setLogisticsTasks(data.logisticsTasks);
      setInventory(data.inventory);
      setPurchaseOrders(data.purchaseOrders);
      setInvoices(data.invoices);
      setPayments(data.payments);
      setExpenses(data.expenses);
      setNotifications(data.notifications);
      setTemplates(data.notificationTemplates);
      setIntegrationEvents(data.integrationEvents);
      setUsers(data.users);
      setAuditLogs(data.auditLogs);
      setBusinessSettings(data.businessSettings);
      setIsSeeded(data.isSeeded);
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
      if (status.adminSetupRequired) {
        setAuthView('setup');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reach authentication server.');
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const { connected: wsConnected, broadcast } = useRealtimeSocket(
    Boolean(staffProfile),
    effectiveRole,
    (msg) => {
      if (msg.event !== 'ws:connected' && staffProfile) {
        void loadWorkspace(effectiveRole);
      }
    }
  );

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!nameInput.trim() || !identifierInput.trim() || passwordInput.length < 8) {
      setAuthError('Enter a display name, username/email, and a password of at least 8 characters.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const { user } = await setupInitialAdmin({
        displayName: nameInput.trim(),
        identifier: identifierInput.trim(),
        password: passwordInput,
      });
      setStaffProfile(user);
      setPasswordInput('');
      await refreshAuthStatus();
      await loadWorkspace(user.role);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Super Admin setup failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!identifierInput.trim() || !passwordInput) {
      setAuthError('Enter your username or email and password.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const { user } = await loginWithCredentials(identifierInput.trim(), passwordInput);
      setStaffProfile(user);
      setPasswordInput('');
      await loadWorkspace(user.role);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid username/email or password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCustomerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!nameInput.trim() || !identifierInput.trim() || passwordInput.length < 8) {
      setAuthError('Enter your full name, username or email, and a password of at least 8 characters.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const { user } = await registerCustomerAccount({
        displayName: nameInput.trim(),
        identifier: identifierInput.trim(),
        password: passwordInput,
        phone: phoneInput.trim() || undefined,
        address: addressInput.trim() || undefined,
      });
      setStaffProfile(user);
      setPasswordInput('');
      await loadWorkspace(user.role);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Customer registration failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setStaffProfile(null);
    setRolePreview(null);
    setBranches([]);
    setOrders([]);
    setCustomers([]);
    setInvoices([]);
    setExpenses([]);
    setUsers([]);
    setAuditLogs([]);
    await refreshAuthStatus();
  };

  const handleSeedWorkspace = async () => {
    if (!staffProfile) return;
    setSeeding(true);
    try {
      await seedEnterpriseWorkspace();
      await loadWorkspace(effectiveRole);
    } finally {
      setSeeding(false);
    }
  };

  const handleExportSnapshot = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      branches,
      services,
      customers,
      orders,
      inventory,
      invoices,
      expenses,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tumble_dry_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => permissions.allowedSections.includes(item.id)),
    [permissions]
  );

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  // Ensure active section stays valid when switching role views
  useEffect(() => {
    if (!permissions.allowedSections.includes(activeSection)) {
      setActiveSection(permissions.defaultSection);
    }
  }, [permissions, activeSection]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading Tumble Dry Enterprise...
      </div>
    );
  }

  if (!staffProfile) {
    const activeView = authView === 'setup' && !authStatus?.adminSetupRequired ? 'login' : authView;

    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-mono">
              <span className="text-teal-400">TUMBLE DRY ENTERPRISE</span>
              <span className="inline-flex items-center gap-1.5 text-slate-300 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-teal-400" />
                {dateLabel} · {timeLabel}
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {activeView === 'register-customer' ? 'Customer Account Registration' : 'Tumble Dry Platform Sign In'}
            </h1>
            <p className="text-sm text-slate-400">
              {activeView === 'setup'
                ? 'First-run setup: create the Super Admin account to unlock the management platform.'
                : activeView === 'register-customer'
                ? 'Create a Customer account to schedule laundry pickups and track orders.'
                : 'Sign in with your Super Admin, Admin, or Customer username or email.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAuthView(authStatus?.adminSetupRequired ? 'setup' : 'login');
              }}
              className={`py-2 rounded-lg transition-colors ${
                activeView !== 'register-customer' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setAuthView('register-customer');
              }}
              className={`py-2 rounded-lg transition-colors ${
                activeView === 'register-customer' ? 'bg-teal-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Customer Sign Up
            </button>
          </div>

          {authError && (
            <div className="bg-rose-950/50 border border-rose-800 text-rose-200 text-xs rounded-lg p-3">
              {authError}
            </div>
          )}

          {activeView === 'setup' ? (
            <form onSubmit={(e) => void handleSetupAdmin(e)} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Super Admin Name</label>
                <input
                  required
                  type="text"
                  placeholder="e.g., Store Administrator"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Username or Work Email</label>
                <input
                  required
                  type="text"
                  autoComplete="username"
                  placeholder="e.g., admin or owner@tumbledry.in"
                  value={identifierInput}
                  onChange={(e) => setIdentifierInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Password (min 8 characters)</label>
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  placeholder="Choose a strong password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-4 bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors"
              >
                {authSubmitting ? 'Creating Super Admin...' : 'Claim Super Admin & Enter Console'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthView('login');
                }}
                className="w-full text-xs text-slate-400 hover:text-slate-200 pt-1"
              >
                Already have an account? Sign in instead
              </button>
            </form>
          ) : activeView === 'register-customer' ? (
            <form onSubmit={(e) => void handleCustomerRegister(e)} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Full Name</label>
                <input
                  required
                  type="text"
                  placeholder="e.g., Ananya Rao"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Username or Email</label>
                <input
                  required
                  type="text"
                  autoComplete="username"
                  placeholder="e.g., ananya or ananya@example.com"
                  value={identifierInput}
                  onChange={(e) => setIdentifierInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Mobile Phone</label>
                  <input
                    type="tel"
                    placeholder="+91 98450 00000"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Pickup Locality</label>
                  <input
                    type="text"
                    placeholder="Doddathoguru, Bengaluru"
                    value={addressInput}
                    onChange={(e) => setAddressInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Password (min 8 characters)</label>
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  placeholder="Choose a password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-4 bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors"
              >
                {authSubmitting ? 'Creating Customer Account...' : 'Create Customer Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Username or Email</label>
                <input
                  required
                  type="text"
                  autoComplete="username"
                  placeholder="Username or email"
                  value={identifierInput}
                  onChange={(e) => setIdentifierInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Password</label>
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 px-4 bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors"
              >
                {authSubmitting ? 'Signing In...' : 'Sign In'}
              </button>
              {authStatus?.passcodeConfigured && (
                <p className="text-xs text-teal-400/90">
                  Admin passcode configured in environment — sign in as <span className="font-mono">admin</span> using your configured <span className="font-mono">ADMIN_PASSCODE</span>.
                </p>
              )}
              {authStatus?.adminSetupRequired && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setAuthView('setup');
                  }}
                  className="w-full text-xs text-teal-400 hover:text-teal-300 pt-1"
                >
                  First time here? Create initial Super Admin account
                </button>
              )}
            </form>
          )}

          <p className="text-xs text-slate-500">
            Access roles: Super Admin (full system), Admin (store operations), and Customer (self-service pickup &amp; order tracking).
          </p>
        </div>
      </div>
    );
  }

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];
  const isOperatorAccount = staffProfile?.role === 'Super Admin' || staffProfile?.role === 'Admin';
  const isAdminUser = effectiveRole === 'Super Admin' || effectiveRole === 'Admin';
  const previewableRoles: UserRole[] =
    staffProfile?.role === 'Super Admin' ? ALL_ROLES : ['Admin', 'Customer'];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Sidebar Navigation (15 Modules) */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-100 border-r border-slate-800 flex flex-col transition-transform lg:static lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between shrink-0">
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap">Tumble Dry</span>
            <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400">
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMode(false);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span className="font-mono text-[11px] text-teal-300">{unreadCount}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between text-slate-400">
              <span className="truncate">{staffProfile?.displayName}</span>
              <span className="flex items-center gap-1.5 font-mono text-[11px]">
                <Activity className={`w-3 h-3 ${wsConnected ? 'text-emerald-400' : 'text-slate-500'}`} />
                {wsConnected ? 'Live' : 'Sync'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">{effectiveRole}</p>
            <p className="text-[11px] font-mono text-slate-400 tabular-nums">{dateLabel} · {timeLabel}</p>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Header */}
          <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation"
                className="lg:hidden p-2 text-slate-600 dark:text-slate-300"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-slate-500 truncate">
                  {businessSettings?.businessName || 'Tumble Dry Enterprise'} / {effectiveRole === 'Customer' ? `Customer Portal · ${activeNavMeta.label}` : mobileMode ? 'Mobile Field Companion' : activeNavMeta.label}
                </p>
                <p className="text-[11px] font-mono text-slate-400 tabular-nums flex items-center gap-1.5 sm:hidden">
                  <Clock className="w-3 h-3 text-teal-600" />
                  <span>{dateLabel} · {timeLabel}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div
                aria-label="Current local date and time"
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap"
              >
                <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>{dateLabel}</span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span>{timeLabel}</span>
              </div>

              {isOperatorAccount && (
                <select
                  value={rolePreview || staffProfile?.role || 'Super Admin'}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setRolePreview(nextRole);
                    if (nextRole === 'Customer') {
                      setMobileMode(false);
                    }
                  }}
                  aria-label="Preview role view"
                  className="hidden md:block text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5"
                >
                  {previewableRoles.map((r) => (
                    <option key={r} value={r}>View: {r}</option>
                  ))}
                </select>
              )}

              {isAdminUser && (
                <button
                  type="button"
                  onClick={() => setMobileMode(!mobileMode)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    mobileMode
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{mobileMode ? 'Desktop Console' : 'Mobile Staff App'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                aria-label="Toggle dark mode"
                className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                className="p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:text-rose-600"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Main Workspace Viewport */}
          <main className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-6">
            {!isSeeded && isAdminUser && (
              <div className="bg-white dark:bg-slate-900 border border-teal-500/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Initialize Tumble Dry Flagship Store & Operational Dataset
                  </h2>
                  <p className="text-xs text-slate-500 max-w-2xl">
                    Populate Doddathoguru flagship branch (Shop No 251/5&6, Govindaraj Building, Bettadasanapura Main Rd, 560100), all 11 laundry service categories, sample orders, machines, logistics tasks, inventory, and GST invoices in the local database.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedWorkspace()}
                  className="px-4 py-2 text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white rounded-lg whitespace-nowrap"
                >
                  {seeding ? 'Initializing Database...' : 'Initialize Enterprise Workspace'}
                </button>
              </div>
            )}

            {loadingData && orders.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
                ))}
              </div>
            ) : mobileMode ? (
              <MobileStaffCompanion
                role={effectiveRole}
                orders={orders}
                batches={batches}
                tasks={logisticsTasks}
                actorName={staffProfile?.displayName || 'Staff'}
                onRefresh={() => loadWorkspace(effectiveRole)}
                onExitMobile={() => setMobileMode(false)}
              />
            ) : (
              <>
                {(activeSection === 'overview' || activeSection === 'analytics') && (
                  <OverviewAndAnalytics
                    mode={activeSection}
                    orders={orders}
                    customers={customers}
                    branches={branches}
                    invoices={invoices}
                    expenses={expenses}
                    logisticsTasks={logisticsTasks}
                    batches={batches}
                    onNavigateOrders={() => setActiveSection('orders')}
                  />
                )}
                {activeSection === 'orders' && (
                  <OrdersModule
                    orders={orders}
                    customers={customers}
                    branches={branches}
                    services={services}
                    actorName={staffProfile?.displayName || 'Customer'}
                    actorRole={effectiveRole}
                    canCreateOrder={permissions.canCreateOrder}
                    isCustomerView={effectiveRole === 'Customer'}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                    onBroadcast={broadcast}
                  />
                )}
                {activeSection === 'customers' && (
                  <CustomersModule
                    customers={customers}
                    orders={orders}
                    branches={branches}
                    actorRole={effectiveRole}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'services' && (
                  <ServicesModule
                    services={services}
                    canEdit={isAdminUser}
                    actorRole={effectiveRole}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'production' && (
                  <ProductionModule
                    machines={machines}
                    batches={batches}
                    orders={orders}
                    actorName={staffProfile?.displayName || 'Admin'}
                    actorRole={effectiveRole}
                    canApproveQC={permissions.canApproveQC}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                    onBroadcast={broadcast}
                  />
                )}
                {activeSection === 'logistics' && (
                  <LogisticsModule
                    tasks={logisticsTasks}
                    branches={branches}
                    orders={orders}
                    actorName={staffProfile?.displayName || 'Admin'}
                    actorRole={effectiveRole}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                    onBroadcast={broadcast}
                  />
                )}
                {activeSection === 'employees' && (
                  <EmployeesModule
                    users={users}
                    branches={branches}
                    canManageStaff={permissions.canManageStaff}
                    actorRole={effectiveRole}
                    currentUserId={staffProfile?.id}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'inventory' && (
                  <InventoryModule
                    inventory={inventory}
                    purchaseOrders={purchaseOrders}
                    branches={branches}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'billing' && (
                  <BillingModule
                    invoices={invoices}
                    payments={payments}
                    actorRole={effectiveRole}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'expenses' && (
                  <ExpensesModule
                    expenses={expenses}
                    branches={branches}
                    actorRole={effectiveRole}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'notifications' && (
                  <NotificationsModule
                    notifications={notifications}
                    templates={templates}
                    canEdit={isAdminUser}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'branches' && (
                  <BranchesModule
                    branches={branches}
                    orders={orders}
                    canEdit={isAdminUser}
                    actorRole={effectiveRole}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'integrations' && (
                  <IntegrationsModule
                    events={integrationEvents}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
                {activeSection === 'settings' && (
                  <SettingsModule
                    settings={businessSettings}
                    auditLogs={auditLogs}
                    darkMode={darkMode}
                    onToggleDark={() => setDarkMode(!darkMode)}
                    exportSnapshot={handleExportSnapshot}
                    canConfigure={permissions.canConfigureSystem}
                    onRefresh={() => loadWorkspace(effectiveRole)}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
