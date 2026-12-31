import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  CheckSquare,
  CircleHelp,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  Film,
  Flag,
  FolderTree,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  MessageSquareWarning,
  Scale,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import AdminUsers from '@/components/admin/AdminUsers';
import AdminFeatures from '@/components/admin/AdminFeatures';
import AdminUserActivity from '@/components/admin/AdminUserActivity';
import AdminRestrictions from '@/components/admin/AdminRestrictions';
import AdminSupport from '@/components/admin/AdminSupport';
import AdminMessages from '@/components/admin/AdminMessages';
import { AdminModerationQueue } from '@/components/admin/AdminModerationQueue';
import { AdminListingReports } from '@/components/admin/AdminListingReports';
import { AdminVerificationDesk } from '@/components/admin/AdminVerificationDesk';
import { AdminMerchantPortal } from '@/components/admin/AdminMerchantPortal';
import AdminAllListings from '@/components/admin/AdminAllListings';
import AdminOrdersDisputes from '@/components/admin/AdminOrdersDisputes';
import AdminUgcModeration from '@/components/admin/AdminUgcModeration';
import AdminCatalogManager from '@/components/admin/AdminCatalogManager';
import AdminRiskCenter from '@/components/admin/AdminRiskCenter';
import AdminCmsCenter from '@/components/admin/AdminCmsCenter';
import AdminApprovals from '@/components/admin/AdminApprovals';
import AdminCompliance from '@/components/admin/AdminCompliance';
import AdminTeam from '@/components/admin/AdminTeam';
import AdminAccountProfilePage from '@/components/admin/AdminAccountProfilePage';
import { AdminMetric, AdminPage, AdminPanel } from '@/components/admin/AdminPage';
import { useAuth } from '@/context/AuthContext';
import { adminBackofficeAPI, adminCRMAPI } from '@/services/apiService';
import { getSocket } from '@/services/socketService';
import {
  ADMIN_TAB_PERMISSIONS,
  hasAdminPermission,
  isStaffRole,
  STAFF_OVERVIEW_METRICS,
  STAFF_ROLE_DETAILS,
  type AdminTab,
  type StaffOverviewMetric,
  type StaffRole,
} from '@/config/adminAccess';

type AdminKpis = Partial<Record<StaffOverviewMetric, number>> & {
  health?: {
    status: 'healthy' | 'degraded';
    database: 'supabase' | 'local';
    authConfigured: boolean;
    sockets: string;
    uptimeSeconds: number;
    checkedAt: string;
  } | null;
  totalAuditLogs?: number;
  dailyUsage?: Array<{ date: string; pageViews: number; actions: number }>;
};

type NavigationItem = {
  id: AdminTab;
  label: string;
  group: 'OPERATIONS' | 'CATALOG & CONTENT' | 'TRUST & COMPLIANCE' | 'ADMINISTRATION';
  icon: LucideIcon;
};

type OverviewCard = {
  metric: StaffOverviewMetric;
  label: string;
  value?: number;
  icon: LucideIcon;
  tab?: AdminTab;
};

const NAVIGATION: NavigationItem[] = [
  { id: 'overview', label: 'Overview', group: 'OPERATIONS', icon: LayoutDashboard },
  { id: 'users', label: 'Account directory', group: 'OPERATIONS', icon: Users },
  { id: 'orders', label: 'Orders & Disputes', group: 'OPERATIONS', icon: ClipboardList },
  { id: 'support', label: 'Help Desk & Support', group: 'OPERATIONS', icon: CircleHelp },
  { id: 'catalog', label: 'All Listings', group: 'CATALOG & CONTENT', icon: BriefcaseBusiness },
  { id: 'moderation', label: 'Moderation Queue', group: 'CATALOG & CONTENT', icon: Zap },
  { id: 'categories', label: 'Categories & Schemas', group: 'CATALOG & CONTENT', icon: FolderTree },
  { id: 'ugc', label: 'UGC Moderation', group: 'CATALOG & CONTENT', icon: Film },
  { id: 'reports', label: 'Customer Reports', group: 'CATALOG & CONTENT', icon: Flag },
  { id: 'merchants', label: 'Business & Campaigns', group: 'CATALOG & CONTENT', icon: Megaphone },
  { id: 'cms', label: 'CMS & Templates', group: 'CATALOG & CONTENT', icon: FileText },
  { id: 'verification', label: 'Verification Desk', group: 'TRUST & COMPLIANCE', icon: ShieldCheck },
  { id: 'risk', label: 'Risk & Fraud Center', group: 'TRUST & COMPLIANCE', icon: ShieldAlert },
  { id: 'messaging', label: 'Messaging Safety', group: 'TRUST & COMPLIANCE', icon: MessageSquareWarning },
  { id: 'restrictions', label: 'Trust, Safety & Bans', group: 'TRUST & COMPLIANCE', icon: LockKeyhole },
  { id: 'approvals', label: 'Four-Eyes Approvals', group: 'TRUST & COMPLIANCE', icon: CheckSquare },
  { id: 'compliance', label: 'Privacy & GDPR', group: 'TRUST & COMPLIANCE', icon: Scale },
  { id: 'analytics', label: 'Audit & BI Analytics', group: 'ADMINISTRATION', icon: BarChart3 },
  { id: 'team', label: 'Staff Accounts & Access', group: 'ADMINISTRATION', icon: Shield },
  { id: 'features', label: 'System Configuration', group: 'ADMINISTRATION', icon: Settings2 },
];

const EMPTY_KPIS: AdminKpis = {
  health: null,
  dailyUsage: [],
};

const isAdminTab = (value: string | null): value is AdminTab =>
  value !== null && Object.prototype.hasOwnProperty.call(ADMIN_TAB_PERMISSIONS, value);

const Admin = () => {
  const { user, signOut, isAccountView } = useAuth();
  const { id: accountProfileId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const staffRole: StaffRole | null = isStaffRole(user?.staffRole) ? user.staffRole : null;
  const staffProfile = staffRole ? STAFF_ROLE_DETAILS[staffRole] : { title: 'No assigned role', badge: 'Unassigned' };
  const allowedNavigation = useMemo(
    () => staffRole ? NAVIGATION.filter(item => hasAdminPermission(staffRole, ADMIN_TAB_PERMISSIONS[item.id])) : [],
    [staffRole],
  );
  const requestedTab = searchParams.get('tab');
  const activeTab = isAdminTab(requestedTab) &&
    allowedNavigation.some(item => item.id === requestedTab)
    ? requestedTab
    : allowedNavigation[0]?.id ?? 'overview';
  const [piiMasked, setPiiMasked] = useState(true);
  const [kpis, setKpis] = useState<AdminKpis>(EMPTY_KPIS);
  const [badges, setBadges] = useState<Record<string, number>>({});
  const [isLoadingKpis, setIsLoadingKpis] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{
    type: string;
    id: string;
    label: string;
    detail?: string;
    href: string;
  }>>([]);
  const [searchError, setSearchError] = useState('');
  const mainContentRef = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.classList.add('admin-body');
    return () => document.documentElement.classList.remove('admin-body');
  }, []);

  useEffect(() => {
    if (!isAdminTab(requestedTab) || !allowedNavigation.some(item => item.id === requestedTab)) {
      setSearchParams({ tab: accountProfileId ? 'users' : activeTab }, { replace: true });
    }
  }, [accountProfileId, activeTab, allowedNavigation, requestedTab, setSearchParams]);

  useEffect(() => {
    mainContentRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchOverview = async () => {
      try {
        setIsLoadingKpis(true);
        const data = await adminCRMAPI.getOverview(controller.signal);
        if (data.success && data.kpis) setKpis(data.kpis);
      } catch (error) {
        if (controller.signal.aborted) return;
        toast.error(error instanceof Error ? error.message : 'Could not load operations overview');
        console.error('Failed to load admin overview:', error);
      } finally {
        if (!controller.signal.aborted) setIsLoadingKpis(false);
      }
    };

    void fetchOverview();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    const fetchBadges = async () => {
      try {
        const res = await adminBackofficeAPI.getBadgeCounts();
        if (active && res.success && res.badges && typeof res.badges === 'object') {
          setBadges(res.badges as Record<string, number>);
        }
      } catch {
        // Keep last known badge counts on transient errors.
      }
    };

    void fetchBadges();

    const socket = getSocket();
    const joinOps = () => {
      socket.emit('join-admin-ops');
    };
    const handleQueueUpdated = (payload: { module?: string; action?: string; id?: string }) => {
      void fetchBadges();
      window.dispatchEvent(new CustomEvent('admin:queue_updated', { detail: payload }));
    };

    if (socket.connected) joinOps();
    socket.on('connect', joinOps);
    socket.on('admin:queue_updated', handleQueueUpdated);

    return () => {
      active = false;
      socket.emit('leave-admin-ops');
      socket.off('connect', joinOps);
      socket.off('admin:queue_updated', handleQueueUpdated);
    };
  }, []);

  useEffect(() => {
    const query = globalSearch.trim();
    if (query.length < 2) {
      setSearchResults([]);
      setSearchError('');
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        setSearchError('');
        const data = await adminCRMAPI.search(query, controller.signal);
        setSearchResults(data.results || []);
      } catch (error) {
        if (controller.signal.aborted) return;
        setSearchError(error instanceof Error ? error.message : 'Search failed');
        setSearchResults([]);
      }
    }, 250);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [globalSearch]);

  const openSearchResult = (href: string) => {
    const url = new URL(href, window.location.origin);
    if (accountProfileId) {
      navigate(`${url.pathname}${url.search}${url.hash}`);
    } else {
      setSearchParams(Object.fromEntries(url.searchParams.entries()));
    }
    setGlobalSearch('');
    setSearchResults([]);
  };

  const selectTab = (tab: AdminTab) => {
    if (!allowedNavigation.some(item => item.id === tab)) return;
    if (accountProfileId) {
      navigate(`/admin?tab=${tab}`);
    } else {
      setSearchParams({ tab });
    }
  };

  const canRevealPii = staffRole ? hasAdminPermission(staffRole, 'users:pii') : false;
  const canManageUsers = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'users:write');
  const canDeactivateUsers = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'users:deactivate');
  const canManageStaff = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'staff:manage');
  const canViewStaff = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'staff:read');
  const canRestrictUsers = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'users:ban');
  const canManageCrm = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'users:crm');
  const canExport = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'system:export');
  const canOutreach = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'users:outreach');
  const canDeleteListings = !isAccountView && !!staffRole && hasAdminPermission(staffRole, 'listings:delete');
  const sections = (['OPERATIONS', 'CATALOG & CONTENT', 'TRUST & COMPLIANCE', 'ADMINISTRATION'] as const).map(group => ({
    group,
    items: allowedNavigation.filter(item => item.group === group),
  })).filter(section => section.items.length > 0);

  const overviewMetrics = staffRole ? STAFF_OVERVIEW_METRICS[staffRole] : [];
  const summaryCards = ([
    { metric: 'totalUsers', label: 'Platform members', value: kpis.totalUsers, icon: Users },
    { metric: 'activeListings', label: 'Live listings', value: kpis.activeListings, icon: BriefcaseBusiness },
    { metric: 'pendingModeration', label: 'Awaiting review', value: kpis.pendingModeration, icon: Zap, tab: 'moderation' as const },
    { metric: 'pendingVerifications', label: 'Verifications', value: kpis.pendingVerifications, icon: ShieldCheck, tab: 'verification' as const },
    { metric: 'openTickets', label: 'Open support tickets', value: kpis.openTickets, icon: CircleHelp, tab: 'support' as const },
    { metric: 'ticketsAging24h', label: 'Tickets older than 24h', value: kpis.ticketsAging24h, icon: CircleHelp, tab: 'support' as const },
    { metric: 'ticketsAging72h', label: 'Tickets older than 72h', value: kpis.ticketsAging72h, icon: CircleHelp, tab: 'support' as const },
    { metric: 'overdueFollowUps', label: 'Overdue CRM follow-ups', value: kpis.overdueFollowUps, icon: Activity, tab: 'users' as const },
    { metric: 'sponsoredBusinesses', label: 'Promoted businesses', value: kpis.sponsoredBusinesses, icon: Megaphone, tab: 'merchants' as const },
  ] satisfies OverviewCard[]).filter(card => overviewMetrics.includes(card.metric));
  const dailyUsage = kpis.dailyUsage ?? [];
  const maxRecordedPageViews = Math.max(1, ...dailyUsage.map(item => item.pageViews));

  return (
      <div className="admin-shell min-h-screen overflow-x-hidden bg-[#F5F7FA] text-[#243447] lg:h-dvh lg:min-h-0 lg:overflow-hidden">
        <header className="sticky top-0 z-40 border-b border-[#E4E9EF] bg-white px-4 py-2.5 lg:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6E8E5] bg-[#EAF4F2] text-sm font-black text-[#286C65]">BZ</div>
              <div>
                <h1 className="text-[13px] font-bold tracking-[0.04em] text-[#243447]">BUZZER OPERATIONS</h1>
                <p className="text-[11px] text-[#778596]">Back-office workspace</p>
              </div>
            </div>
            <div className="relative order-3 w-full max-w-lg lg:order-none lg:flex-1 lg:px-6">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8391A0]" />
                <input
                  type="search"
                  value={globalSearch}
                  onChange={event => setGlobalSearch(event.target.value)}
                  placeholder="Search users, listings, businesses, tickets…"
                  aria-label="Search CRM records"
                  className="h-10 w-full rounded-lg border border-[#E1E7ED] bg-[#F8FAFB] pl-9 pr-3 text-[13px] outline-none transition placeholder:text-[#99A4B1] focus:border-[#6FA49E] focus:ring-2 focus:ring-[#4D8D85]/10"
                />
              </div>
              {globalSearch.trim().length >= 2 && (
                <div className="admin-scrollbar absolute left-0 right-0 top-full z-50 mt-1.5 max-h-80 overflow-y-auto rounded-lg border border-[#E1E7ED] bg-white p-1.5 shadow-lg lg:left-6">
                  {searchError ? (
                    <p className="p-3 text-xs text-red-600">{searchError}</p>
                  ) : searchResults.length ? searchResults.map(result => (
                    <button
                      key={`${result.type}-${result.id}`}
                      type="button"
                      onClick={() => openSearchResult(result.href)}
                      className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-[#F5F8F9]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-[#243447]">{result.label}</span>
                        <span className="block truncate text-[11px] text-[#778596]">{result.type} · {result.detail || result.id}</span>
                      </span>
                      <span className="text-[11px] text-[#778596]">Open</span>
                    </button>
                  )) : (
                    <p className="p-3 text-xs text-[#6E7A8A]">No matching records.</p>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canRevealPii && activeTab === 'users' && (
                <button
                  type="button"
                  onClick={() => setPiiMasked(value => !value)}
                  className="flex items-center gap-1.5 rounded-lg border border-[#E1E7ED] bg-white px-2.5 py-2 text-xs font-semibold text-[#526273] transition hover:bg-[#F5F8F9]"
                  aria-pressed={!piiMasked}
                >
                  {piiMasked ? <EyeOff size={14} /> : <Eye size={14} />}
                  {piiMasked ? 'PII masked' : 'PII visible'}
                </button>
              )}
              <div className="hidden text-right sm:block">
                <div className="text-xs font-bold">{user?.name || 'Staff member'}</div>
                <div className="text-[10px] text-[#778596]">{user?.staffTitle || staffProfile.title}</div>
              </div>
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#DCE7E5] bg-[#EFF5F4] text-xs font-bold text-[#286C65]" aria-hidden="true">
                {(user?.name || 'S').charAt(0)}
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex items-center gap-1.5 rounded-lg border border-[#E1E7ED] bg-white px-2.5 py-2 text-xs font-semibold text-[#607086] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut size={14} />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </header>

        <div className="grid min-h-[calc(100vh-61px)] w-full lg:h-[calc(100dvh-61px)] lg:min-h-0 lg:overflow-hidden lg:grid-cols-[232px_minmax(0,1fr)]">
          <aside className="border-b border-[#E4E9EF] bg-white p-2.5 text-[#4C5C6D] lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r lg:border-[#E4E9EF] lg:p-3">
            <nav aria-label="Back-office modules" className="grid grid-cols-2 gap-1.5 lg:block lg:space-y-4">
              {sections.map(section => (
                <div key={section.group} className="contents lg:block lg:space-y-1.5">
                  <div className="hidden px-3 pb-1 text-[10px] font-bold tracking-[0.12em] text-[#94A0AC] lg:block">
                    {section.group}
                  </div>
                  {section.items.map(item => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg border-l-2 px-2 py-2 text-left text-[11px] font-semibold transition-colors sm:text-[12px] lg:px-2.5 ${
                          isActive
                            ? 'border-[#43877F] bg-[#EAF4F2] text-[#246D65]'
                            : 'border-transparent text-[#59697A] hover:bg-[#F4F7F9] hover:text-[#243447]'
                        }`}
                      >
                        <Icon size={15} className={`shrink-0 ${isActive ? 'text-[#43877F]' : 'text-[#8996A4]'}`} />
                        <span className="min-w-0 truncate">{item.label}</span>
                        {(() => {
                          const badgeMap: Partial<Record<AdminTab, number | undefined>> = {
                            moderation: badges.moderation,
                            support: badges.support ?? kpis.openTickets,
                            reports: badges.reports,
                            orders: badges.orders,
                            verification: badges.verification,
                            approvals: badges.approvals,
                            compliance: badges.compliance,
                          };
                          const count = badgeMap[item.id] ?? 0;
                          if (count <= 0) return null;
                          const isUrgent = item.id === 'approvals' || item.id === 'compliance' || item.id === 'reports';
                          return (
                            <span
                              className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                isUrgent ? 'bg-[#FCECE9] text-[#A14635]' : 'bg-[#FFF3D7] text-[#806221]'
                              }`}
                            >
                              {count}
                            </span>
                          );
                        })()}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="mt-5 hidden rounded-lg border border-[#E7EBF0] bg-[#FAFBFC] p-3 lg:mt-auto lg:block">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#425467]">
                <Activity size={14} className="text-[#43877F]" />
                Staff access active
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#778596]">
                Your role controls which modules and actions are available.
              </p>
            </div>
          </aside>

          <main ref={mainContentRef} className="min-w-0 bg-[#F5F7FA] p-3 sm:p-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:p-6 xl:p-8">
            {accountProfileId ? (
              <AdminAccountProfilePage
                accountId={accountProfileId}
                includePii={!piiMasked}
                canEnterCustomerSellerAccounts={staffRole === 'superadmin' || user?.accountViewAccess === 'customers-sellers'}
                canEnterStaffAccounts={staffRole === 'superadmin'}
                canManageUsers={canManageUsers}
                canDeactivateUsers={canDeactivateUsers}
                canManageStaff={canManageStaff}
                canRestrictUsers={canRestrictUsers}
                canManageCrm={canManageCrm}
              />
            ) : <>
            {activeTab === 'overview' && (
              <AdminPage
                eyebrow={staffRole === 'superadmin' ? 'Operations center' : 'Operations overview'}
                title={staffRole === 'superadmin' ? 'Executive overview' : 'Role overview'}
                description="Metrics and work queues relevant to your role."
                actions={staffRole === 'superadmin' ? (
                  <div className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                    isLoadingKpis || !kpis.health
                      ? 'border-[#E1E7ED] bg-[#F8FAFB] text-[#66798D]'
                      : kpis.health.status === 'healthy'
                        ? 'border-[#D8EAE5] bg-[#EFF7F4] text-[#327264]'
                        : 'border-[#F2D1C9] bg-[#FFF2EF] text-[#A14635]'
                  }`}>
                  {isLoadingKpis
                    ? 'Checking services…'
                    : !kpis.health
                      ? 'Health status unavailable'
                      : `${kpis.health.status === 'healthy' ? 'Ready' : 'Degraded'} · ${kpis.health.database === 'supabase' ? 'Supabase' : 'Local store'}`}
                  </div>
                ) : undefined}
              >
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 min-[2400px]:grid-cols-6">
                  {summaryCards.map(card => {
                    const tab = card.tab;
                    const isActionable = tab !== undefined && allowedNavigation.some(item => item.id === tab);
                    const metric = (
                      <AdminMetric
                        label={card.label}
                        value={isLoadingKpis ? '—' : card.value?.toLocaleString() ?? '—'}
                        detail={isActionable ? 'Open module →' : undefined}
                        className="h-full transition group-hover:border-[#C6DAD6] group-hover:shadow-md"
                      />
                    );

                    return isActionable && tab ? (
                      <button
                        key={card.label}
                        type="button"
                        onClick={() => selectTab(tab)}
                        className="group rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#43877F] focus-visible:ring-offset-2"
                      >
                        <div className="relative">
                          {metric}
                          <card.icon size={16} aria-hidden="true" className="absolute right-4 top-3 text-[#43877F]" />
                        </div>
                      </button>
                    ) : (
                      <div key={card.label} className="relative">
                        {metric}
                        <card.icon size={16} aria-hidden="true" className="absolute right-4 top-3 text-[#66798D]" />
                      </div>
                    );
                  })}
                </div>
                <AdminPanel title="Your operational modules" description="Jump directly to a module available to your staff role.">
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {allowedNavigation.filter(item => item.id !== 'overview').map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        className="flex items-center gap-2 rounded-lg border border-[#E5EAF0] px-3 py-2.5 text-left text-xs font-semibold text-[#526273] transition hover:border-[#C6DAD6] hover:bg-[#F7FAF9] hover:text-[#286C65]"
                      >
                        <item.icon size={15} className="text-[#43877F]" />
                        {item.label}
                      </button>
                    ))}
                  </div>
                </AdminPanel>
                {staffRole === 'superadmin' && <AdminPanel
                  title="Recorded usage"
                  description="Daily page views and tracked actions. These are event counts, not unique visitors or conversion attribution."
                >
                  {dailyUsage.length ? (
                    <div className="space-y-2" role="list" aria-label="Daily recorded platform usage">
                      {dailyUsage.slice(-7).map(day => (
                        <div key={day.date} role="listitem" className="grid grid-cols-[5.5rem_minmax(0,1fr)_5rem] items-center gap-3 text-xs">
                          <span className="text-[#66798D]">{new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                          <div className="h-2 overflow-hidden rounded-full bg-[#EDF1F4]" aria-label={`${day.pageViews} page views`}>
                            <div className="h-full rounded-full bg-[#43877F]" style={{ width: `${Math.min(100, (day.pageViews / maxRecordedPageViews) * 100)}%` }} />
                          </div>
                          <span className="text-right font-medium text-[#425467]">{day.pageViews} views · {day.actions} actions</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#778596]">No daily event records yet. Page-view and action instrumentation must be enabled before usage trends can be reported.</p>
                  )}
                  {kpis.health && (
                    <p className="mt-4 border-t border-[#E8EDF2] pt-3 text-[11px] text-[#778596]">
                      Last readiness check {new Date(kpis.health.checkedAt).toLocaleTimeString()} · uptime {Math.floor(kpis.health.uptimeSeconds / 3600)}h · realtime {kpis.health.sockets}
                    </p>
                  )}
                </AdminPanel>}
              </AdminPage>
            )}
            {activeTab === 'users' && <AdminUsers
              piiMasked={piiMasked}
              canDeactivateUsers={canDeactivateUsers}
              canRestrictUsers={canRestrictUsers}
              canViewStaff={canViewStaff}
              canManageCrm={canManageCrm}
              canExport={canExport}
              canOutreach={canOutreach}
            />}
            {activeTab === 'orders' && <AdminOrdersDisputes />}
            {activeTab === 'catalog' && <AdminAllListings canDeleteListings={canDeleteListings} />}
            {activeTab === 'moderation' && <AdminModerationQueue />}
            {activeTab === 'categories' && <AdminCatalogManager />}
            {activeTab === 'ugc' && <AdminUgcModeration />}
            {activeTab === 'reports' && <AdminListingReports />}
            {activeTab === 'merchants' && <AdminMerchantPortal />}
            {activeTab === 'cms' && <AdminCmsCenter />}
            {activeTab === 'verification' && <AdminVerificationDesk />}
            {activeTab === 'risk' && <AdminRiskCenter />}
            {activeTab === 'messaging' && <AdminMessages />}
            {activeTab === 'restrictions' && <AdminRestrictions />}
            {activeTab === 'approvals' && <AdminApprovals />}
            {activeTab === 'compliance' && <AdminCompliance />}
            {activeTab === 'support' && <AdminSupport />}
            {activeTab === 'team' && <AdminTeam canManageStaff={canManageStaff} />}
            {activeTab === 'features' && <AdminFeatures />}
            {activeTab === 'analytics' && <AdminUserActivity />}
            </>}
          </main>
        </div>
      </div>
  );
};

export default Admin;
