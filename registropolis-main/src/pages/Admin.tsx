import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  BriefcaseBusiness,
  CheckCircle,
  CircleHelp,
  Eye,
  EyeOff,
  Flag,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  Search,
  Settings2,
  Shield,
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
import { AdminModerationQueue } from '@/components/admin/AdminModerationQueue';
import { AdminListingReports } from '@/components/admin/AdminListingReports';
import { AdminVerificationDesk } from '@/components/admin/AdminVerificationDesk';
import { AdminMerchantPortal } from '@/components/admin/AdminMerchantPortal';
import AdminTeam from '@/components/admin/AdminTeam';
import { useAuth } from '@/context/AuthContext';
import { adminCRMAPI } from '@/services/apiService';
import {
  ADMIN_TAB_PERMISSIONS,
  hasAdminPermission,
  isStaffRole,
  STAFF_ROLE_DETAILS,
  type AdminTab,
  type StaffRole,
} from '@/config/adminAccess';

type AdminKpis = {
  totalUsers: number;
  activeListings: number;
  pendingModeration: number;
  pendingVerifications: number;
  openTickets: number;
  sponsoredBusinesses: number;
};

type NavigationItem = {
  id: AdminTab;
  label: string;
  group: 'OPERATIONS' | 'ADMINISTRATION';
  icon: LucideIcon;
};

const NAVIGATION: NavigationItem[] = [
  { id: 'overview', label: 'Executive Overview', group: 'OPERATIONS', icon: LayoutDashboard },
  { id: 'users', label: 'User & Merchant CRM', group: 'OPERATIONS', icon: Users },
  { id: 'moderation', label: 'Catalog & Moderation', group: 'OPERATIONS', icon: BriefcaseBusiness },
  { id: 'reports', label: 'Customer Reports', group: 'OPERATIONS', icon: Flag },
  { id: 'merchants', label: 'Business & Advertising', group: 'OPERATIONS', icon: Megaphone },
  { id: 'verification', label: 'Verification Desk', group: 'OPERATIONS', icon: ShieldCheck },
  { id: 'restrictions', label: 'Trust, Safety & Bans', group: 'OPERATIONS', icon: LockKeyhole },
  { id: 'support', label: 'Help Desk & Support', group: 'OPERATIONS', icon: CircleHelp },
  { id: 'analytics', label: 'Audit & Analytics', group: 'ADMINISTRATION', icon: BarChart3 },
  { id: 'team', label: 'Staff & Access', group: 'ADMINISTRATION', icon: Shield },
  { id: 'features', label: 'System Configuration', group: 'ADMINISTRATION', icon: Settings2 },
];

const EMPTY_KPIS: AdminKpis = {
  totalUsers: 0,
  activeListings: 0,
  pendingModeration: 0,
  pendingVerifications: 0,
  openTickets: 0,
  sponsoredBusinesses: 0,
};

const isAdminTab = (value: string | null): value is AdminTab =>
  value !== null && Object.prototype.hasOwnProperty.call(ADMIN_TAB_PERMISSIONS, value);

const Admin = () => {
  const { user, signOut } = useAuth();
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

  useEffect(() => {
    document.documentElement.classList.add('admin-body');
    return () => document.documentElement.classList.remove('admin-body');
  }, []);

  useEffect(() => {
    if (!isAdminTab(requestedTab) || !allowedNavigation.some(item => item.id === requestedTab)) {
      setSearchParams({ tab: activeTab }, { replace: true });
    }
  }, [activeTab, allowedNavigation, requestedTab, setSearchParams]);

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
    setSearchParams(Object.fromEntries(url.searchParams.entries()));
    setGlobalSearch('');
    setSearchResults([]);
  };

  const selectTab = (tab: AdminTab) => {
    if (!allowedNavigation.some(item => item.id === tab)) return;
    setSearchParams({ tab });
  };

  const canRevealPii = staffRole ? hasAdminPermission(staffRole, 'users:pii') : false;
  const sections = (['OPERATIONS', 'ADMINISTRATION'] as const).map(group => ({
    group,
    items: allowedNavigation.filter(item => item.group === group),
  })).filter(section => section.items.length > 0);

  const summaryCards = [
    { label: 'Platform members', value: kpis.totalUsers, icon: Users, tone: 'navy' },
    { label: 'Live listings', value: kpis.activeListings, icon: BriefcaseBusiness, tone: 'navy' },
    { label: 'Awaiting review', value: kpis.pendingModeration, icon: Zap, tone: 'gold', tab: 'moderation' as const },
    { label: 'Verifications', value: kpis.pendingVerifications, icon: ShieldCheck, tone: 'gold', tab: 'verification' as const },
    { label: 'Open support tickets', value: kpis.openTickets, icon: CircleHelp, tone: 'navy', tab: 'support' as const },
    { label: 'Promoted businesses', value: kpis.sponsoredBusinesses, icon: Megaphone, tone: 'green', tab: 'merchants' as const },
  ];

  return (
      <div className="admin-shell min-h-screen overflow-x-hidden bg-[#F5F7FA] text-[#243447]">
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

        <div className="mx-auto grid min-h-[calc(100vh-61px)] max-w-[1920px] lg:grid-cols-[232px_minmax(0,1fr)]">
          <aside className="border-b border-[#E4E9EF] bg-white p-2.5 text-[#4C5C6D] lg:sticky lg:top-[61px] lg:h-[calc(100vh-61px)] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:border-[#E4E9EF] lg:p-3">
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
                        {item.id === 'support' && kpis.openTickets > 0 && (
                          <span className="ml-auto rounded-full bg-[#FFF3D7] px-1.5 py-0.5 text-[10px] font-bold text-[#806221]">{kpis.openTickets}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="mt-5 hidden rounded-lg border border-[#E7EBF0] bg-[#FAFBFC] p-3 lg:block">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#425467]">
                <Activity size={14} className="text-[#43877F]" />
                Staff access active
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#778596]">
                Your role controls which modules and actions are available.
              </p>
            </div>
          </aside>

          <main className="min-w-0 bg-[#F5F7FA] p-3 sm:p-5 lg:p-6 xl:p-8">
            {activeTab === 'overview' && (
              <div className="mx-auto max-w-[1560px] space-y-5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#43877F]">Operations center</p>
                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#243447]">Executive overview</h2>
                    <p className="mt-1 text-[13px] text-[#778596]">Platform activity and the work that needs attention.</p>
                  </div>
                  <div className="rounded-md border border-[#D8EAE5] bg-[#EFF7F4] px-2.5 py-1 text-[11px] font-semibold text-[#327264]">
                    Workspace operational
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {summaryCards.map(card => {
                    const Icon = card.icon;
                    const isActionable = card.tab && allowedNavigation.some(item => item.id === card.tab);
                    return (
                      <button
                        key={card.label}
                        type="button"
                        disabled={!isActionable}
                        onClick={() => card.tab && selectTab(card.tab)}
                        className={`rounded-xl border border-[#E2E8EE] bg-white p-4 text-left shadow-sm ${isActionable ? 'transition hover:border-[#C6DAD6] hover:shadow-md' : 'cursor-default'}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#718092]">{card.label}</span>
                          <Icon size={16} className={card.tone === 'gold' ? 'text-[#A47A2B]' : card.tone === 'green' ? 'text-[#43877F]' : 'text-[#66798D]'} />
                        </div>
                        <div className="mt-2.5 text-2xl font-bold text-[#243447]">
                          {isLoadingKpis ? <span className="text-[#AAB1B9]">—</span> : card.value.toLocaleString()}
                        </div>
                        {isActionable && <div className="mt-2 text-[11px] font-semibold text-[#43877F]">Open module →</div>}
                      </button>
                    );
                  })}
                </div>
                <div className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex items-center gap-2">
                    <CheckCircle size={17} className="text-[#43877F]" />
                    <h3 className="font-semibold">Your operational modules</h3>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {allowedNavigation.filter(item => item.id !== 'overview').map(item => (
                      <button
                        key={item.id}
                        onClick={() => selectTab(item.id)}
                        className="flex items-center gap-2 rounded-lg border border-[#E5EAF0] px-3 py-2.5 text-left text-xs font-semibold text-[#526273] transition hover:border-[#C6DAD6] hover:bg-[#F7FAF9] hover:text-[#286C65]"
                      >
                        <item.icon size={15} className="text-[#43877F]" />
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {activeTab === 'users' && <AdminUsers piiMasked={piiMasked} canManageUsers={!!staffRole && hasAdminPermission(staffRole, 'users:write')} canRestrictUsers={!!staffRole && hasAdminPermission(staffRole, 'users:ban')} />}
            {activeTab === 'moderation' && <AdminModerationQueue />}
            {activeTab === 'reports' && <AdminListingReports />}
            {activeTab === 'merchants' && <AdminMerchantPortal />}
            {activeTab === 'verification' && <AdminVerificationDesk />}
            {activeTab === 'restrictions' && <AdminRestrictions />}
            {activeTab === 'support' && <AdminSupport />}
            {activeTab === 'team' && <AdminTeam />}
            {activeTab === 'features' && <AdminFeatures />}
            {activeTab === 'analytics' && <AdminUserActivity />}
          </main>
        </div>
      </div>
  );
};

export default Admin;
