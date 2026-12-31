import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  Film,
  Flag,
  FolderTree,
  Inbox,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareWarning,
  Scale,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
  Zap,
  AlertTriangle,
  type LucideIcon,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
import { AdminMyQueue, AdminWorkloadPanel } from '@/components/admin/AdminMyQueue';
import { AdminMetric, AdminPage, AdminPanel } from '@/components/admin/AdminPage';
import { useAuth } from '@/context/AuthContext';
import { adminBackofficeAPI, adminCollabAPI, adminCRMAPI } from '@/services/apiService';
import type { StaffNotificationItem } from '@/types/adminTypes';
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
  { id: 'my-queue', label: 'My Queue', group: 'OPERATIONS', icon: Inbox },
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
  { id: 'workload', label: 'Workload & SLAs', group: 'ADMINISTRATION', icon: Activity },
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
    () => staffRole
      ? NAVIGATION.filter(item => {
          if (!hasAdminPermission(staffRole, ADMIN_TAB_PERMISSIONS[item.id])) return false;
          if (item.id === 'workload') {
            return ['superadmin', 'operations', 'compliance', 'fraud_analyst'].includes(staffRole);
          }
          return true;
        })
      : [],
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
  const [availability, setAvailability] = useState<'online' | 'busy' | 'away' | 'off_shift'>('online');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifications, setNotifications] = useState<StaffNotificationItem[]>([]);
  const [platformBanner, setPlatformBanner] = useState<{
    message: string;
    severity: 'info' | 'warning' | 'critical';
    audience: 'all' | 'sellers' | 'staff';
    readOnlyMode: boolean;
  } | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('admin_collapsed_groups') || '{}') || {};
    } catch {
      return {};
    }
  });
  const toggleGroup = (group: string) => {
    setCollapsedGroups(prev => {
      const next = { ...prev, [group]: !prev[group] };
      try { localStorage.setItem('admin_collapsed_groups', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const [isLoadingKpis, setIsLoadingKpis] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const [searchResults, setSearchResults] = useState<Array<{
    type: string;
    id: string;
    label: string;
    detail?: string;
    href: string;
  }>>([]);
  const [searchError, setSearchError] = useState('');
  const mainContentRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const notifBoxRef = useRef<HTMLDivElement>(null);
  const profileBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (event.key === 'Escape') {
        setSearchFocused(false);
        setNotifOpen(false);
        setProfileMenuOpen(false);
        setMobileNavOpen(false);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (notifBoxRef.current && !notifBoxRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileBoxRef.current && !profileBoxRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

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

    const fetchNotifications = async () => {
      try {
        const res = await adminCollabAPI.getNotifications();
        if (active && res.success && Array.isArray(res.notifications)) {
          setNotifications(res.notifications);
        }
      } catch {
        // Keep last known notifications
      }
    };

    const fetchBanner = async () => {
      try {
        const res = await adminCollabAPI.getPublicBanner();
        if (active && res.success) {
          const b = res.banner ?? null;
          setPlatformBanner(b && (b.audience === 'all' || b.audience === 'staff') ? b : null);
        }
      } catch {
        // Non-critical
      }
    };

    void fetchBadges();
    void fetchNotifications();
    void fetchBanner();

    const socket = getSocket();
    const joinOps = () => {
      socket.emit('join-admin-ops');
    };
    const handleQueueUpdated = (payload: { module?: string; action?: string; id?: string }) => {
      void fetchBadges();
      if (payload?.module === 'notifications') void fetchNotifications();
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

  const handleAvailabilityChange = async (next: 'online' | 'busy' | 'away' | 'off_shift') => {
    setAvailability(next);
    try {
      await adminCollabAPI.updateAvailability(next);
      toast.success(`Status set to ${next.replace('_', ' ')}`);
    } catch {
      toast.error('Could not update availability');
    }
  };

  const unreadNotifCount = badges.notifications ?? notifications.filter(n => !n.read).length;

  const openNotification = async (n: StaffNotificationItem) => {
    if (!n.read) {
      try {
        await adminCollabAPI.markNotificationRead(n.id);
        setNotifications(prev => prev.map(item => item.id === n.id ? { ...item, read: true } : item));
        setBadges(prev => ({ ...prev, notifications: Math.max(0, (prev.notifications ?? 1) - 1) }));
      } catch {
        // Ignore transient failure
      }
    }
    setNotifOpen(false);
    if (n.href) {
      openSearchResult(n.href);
    }
  };

  const markAllNotificationsRead = async () => {
    try {
      await adminCollabAPI.markAllNotificationsRead();
      setNotifications(prev => prev.map(item => ({ ...item, read: true })));
      setBadges(prev => ({ ...prev, notifications: 0 }));
    } catch {
      toast.error('Could not mark notifications read');
    }
  };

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
    setSearchFocused(false);
    setActiveSearchIdx(0);
    setMobileNavOpen(false);
  };

  const selectTab = (tab: AdminTab) => {
    if (!allowedNavigation.some(item => item.id === tab)) return;
    setMobileNavOpen(false);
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

  const AVAILABILITY_META: Record<'online' | 'busy' | 'away' | 'off_shift', { label: string; dot: string }> = {
    online: { label: 'Online', dot: 'bg-emerald-500' },
    busy: { label: 'Busy', dot: 'bg-rose-500' },
    away: { label: 'Away', dot: 'bg-amber-400' },
    off_shift: { label: 'Off shift', dot: 'bg-slate-400' },
  };
  const currentAvail = AVAILABILITY_META[availability];

  const renderNavContent = () => (
    <nav aria-label="Back-office modules" className="space-y-3">
      {sections.map(section => {
        const isCollapsed = Boolean(collapsedGroups[section.group]);
        const groupBadgeTotal = section.items.reduce((sum, item) => {
          const badgeMap: Partial<Record<AdminTab, number | undefined>> = {
            'my-queue': badges.myQueue,
            moderation: badges.moderation,
            support: badges.support ?? kpis.openTickets,
            reports: badges.reports,
            orders: badges.orders,
            verification: badges.verification,
            approvals: badges.approvals,
            compliance: badges.compliance,
          };
          return sum + (badgeMap[item.id] ?? 0);
        }, 0);
        return (
          <div key={section.group} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(section.group)}
              aria-expanded={!isCollapsed}
              className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-left text-[11px] font-semibold tracking-[0.06em] text-[#5E6D7E] hover:bg-[#F8FAFC] hover:text-[#334155]"
            >
              <span className="truncate">{section.group}</span>
              <span className="flex items-center gap-1.5">
                {isCollapsed && groupBadgeTotal > 0 && (
                  <span className="rounded-full bg-[#FFF3D7] px-1.5 py-0.5 text-[11px] font-semibold text-[#78350F] tabular-nums">
                    {groupBadgeTotal}
                  </span>
                )}
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              </span>
            </button>
            {!isCollapsed && section.items.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badgeMap: Partial<Record<AdminTab, number | undefined>> = {
                'my-queue': badges.myQueue,
                moderation: badges.moderation,
                support: badges.support ?? kpis.openTickets,
                reports: badges.reports,
                orders: badges.orders,
                verification: badges.verification,
                approvals: badges.approvals,
                compliance: badges.compliance,
              };
              const count = badgeMap[item.id] ?? 0;
              const isUrgent = item.id === 'approvals' || item.id === 'compliance' || item.id === 'reports' || item.id === 'my-queue';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EAF4F2] font-semibold text-[#1F5C55]'
                      : 'text-[#3F4F61] hover:bg-[#F1F5F9] hover:text-[#1E293B]'
                  }`}
                >
                  <Icon size={16} className={`shrink-0 ${isActive ? 'text-[#2F756D]' : 'text-[#64748B]'}`} />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {count > 0 && (
                    <span
                      className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                        isUrgent ? 'bg-[#FCECE9] text-[#9A3412]' : 'bg-[#FFF3D7] text-[#78350F]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  const attentionItems = [
    {
      label: 'My Queue items',
      count: badges.myQueue ?? 0,
      tab: 'my-queue' as AdminTab,
      tone: 'text-[#9A3412] bg-[#FFF7ED] border-[#FED7AA]',
    },
    {
      label: 'Pending approvals',
      count: badges.approvals ?? 0,
      tab: 'approvals' as AdminTab,
      tone: 'text-[#9A3412] bg-[#FEF2F2] border-[#FECACA]',
    },
    {
      label: 'Customer reports',
      count: badges.reports ?? 0,
      tab: 'reports' as AdminTab,
      tone: 'text-[#854D0E] bg-[#FEFCE8] border-[#FEF08A]',
    },
    {
      label: 'Tickets older than 72h',
      count: kpis.ticketsAging72h ?? 0,
      tab: 'support' as AdminTab,
      tone: 'text-[#9A3412] bg-[#FEF2F2] border-[#FECACA]',
    },
  ].filter(item => item.count > 0 && allowedNavigation.some(nav => nav.id === item.tab));

  return (
      <div className="admin-shell min-h-screen overflow-x-hidden bg-[#F5F7FA] text-[#1E293B] lg:h-dvh lg:min-h-0 lg:overflow-hidden">
        <header className="sticky top-0 z-40 border-b border-[#DCE4EC] bg-white px-3 py-2 sm:px-4 lg:px-6">
          <div className="flex h-11 items-center justify-between gap-2 sm:gap-4">
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4EC] bg-white text-[#334155] hover:bg-[#F8FAFC] lg:hidden"
              >
                <Menu size={18} />
              </button>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D6E8E5] bg-[#EAF4F2] text-xs font-black text-[#1F5C55]">BZ</div>
              <span className="hidden text-sm font-bold tracking-[0.02em] text-[#1E293B] whitespace-nowrap sm:inline">
                Buzzer Operations
              </span>
            </div>

            <div ref={searchBoxRef} className="relative min-w-0 flex-1 max-w-xl">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5E6D7E]" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={globalSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={event => {
                    setGlobalSearch(event.target.value);
                    setActiveSearchIdx(0);
                    setSearchFocused(true);
                  }}
                  onKeyDown={event => {
                    if (!searchResults.length) return;
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      setActiveSearchIdx(idx => (idx + 1) % searchResults.length);
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      setActiveSearchIdx(idx => (idx - 1 + searchResults.length) % searchResults.length);
                    } else if (event.key === 'Enter' && searchResults[activeSearchIdx]) {
                      event.preventDefault();
                      openSearchResult(searchResults[activeSearchIdx].href);
                    }
                  }}
                  placeholder="Search users, listings, tickets…"
                  aria-label="Search back-office records"
                  className="h-9 w-full rounded-lg border border-[#DCE4EC] bg-[#F8FAFC] pl-9 pr-14 text-[13px] text-[#1E293B] outline-none transition placeholder:text-[#64748B] focus:border-[#2F756D] focus:bg-white focus:ring-2 focus:ring-[#2F756D]/15"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#5E6D7E] sm:inline-block">
                  ⌘K
                </kbd>
              </div>
              {searchFocused && globalSearch.trim().length >= 2 && (
                <div className="admin-scrollbar absolute left-0 right-0 top-full z-50 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-[#DCE4EC] bg-white p-1.5 shadow-lg">
                  {searchError ? (
                    <p className="p-3 text-xs text-red-600">{searchError}</p>
                  ) : searchResults.length ? searchResults.map((result, idx) => (
                    <button
                      key={`${result.type}-${result.id}`}
                      type="button"
                      onClick={() => openSearchResult(result.href)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition ${
                        idx === activeSearchIdx ? 'bg-[#EAF4F2]' : 'hover:bg-[#F5F8F9]'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-[#1E293B]">{result.label}</span>
                        <span className="block truncate text-xs text-[#526273]">{result.type} · {result.detail || result.id}</span>
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-[#2F756D]">Open</span>
                    </button>
                  )) : (
                    <p className="p-3 text-xs text-[#526273]">No matching records.</p>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div ref={notifBoxRef} className="relative">
                <button
                  type="button"
                  onClick={() => { setNotifOpen(v => !v); setProfileMenuOpen(false); }}
                  aria-label="Staff notifications"
                  aria-expanded={notifOpen}
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4EC] bg-white text-[#334155] transition hover:bg-[#F8FAFC]"
                >
                  <Bell size={16} />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white tabular-nums">
                      {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="fixed left-3 right-3 top-14 z-50 overflow-hidden rounded-xl border border-[#DCE4EC] bg-white shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
                    <div className="flex items-center justify-between border-b border-[#E8EDF2] px-3.5 py-2.5">
                      <span className="text-xs font-bold text-[#1E293B]">Staff Notifications</span>
                      {unreadNotifCount > 0 && (
                        <button type="button" onClick={() => void markAllNotificationsRead()} className="text-xs font-medium text-[#1F5C55] hover:underline">
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 divide-y divide-[#F1F5F9] overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-center text-xs text-[#526273]">You&apos;re all caught up.</p>
                      ) : notifications.slice(0, 15).map(n => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => void openNotification(n)}
                          className={`block w-full px-3.5 py-2.5 text-left transition hover:bg-[#F8FAFC] ${!n.read ? 'bg-[#F0F7F6]' : ''}`}
                        >
                          <p className="text-xs font-semibold text-[#0F172A]">{n.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-[#475569]">{n.body}</p>
                          <p className="mt-1 text-[11px] text-[#5E6D7E] tabular-nums">{new Date(n.createdAt).toLocaleString()}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div ref={profileBoxRef} className="relative">
                <button
                  type="button"
                  onClick={() => { setProfileMenuOpen(v => !v); setNotifOpen(false); }}
                  aria-expanded={profileMenuOpen}
                  aria-label="Account and availability menu"
                  className="flex h-9 items-center gap-2 rounded-lg border border-[#DCE4EC] bg-white px-2 text-left transition hover:bg-[#F8FAFC]"
                >
                  <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[#EAF4F2] text-xs font-bold text-[#1F5C55]">
                    {(user?.name || 'S').charAt(0)}
                    <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${currentAvail.dot}`} />
                  </span>
                  <span className="hidden max-w-[120px] truncate text-xs font-semibold text-[#1E293B] md:inline">
                    {user?.name || 'Staff member'}
                  </span>
                  <ChevronDown size={14} className="hidden text-[#5E6D7E] md:inline" />
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-[#DCE4EC] bg-white shadow-xl">
                    <div className="border-b border-[#E8EDF2] px-3.5 py-2.5">
                      <p className="truncate text-xs font-bold text-[#1E293B]">{user?.name || 'Staff member'}</p>
                      <p className="truncate text-[11px] text-[#526273]">{user?.staffTitle || staffProfile.title}</p>
                    </div>
                    <div className="border-b border-[#E8EDF2] p-2">
                      <p className="px-2 pb-1.5 text-[11px] font-semibold text-[#5E6D7E]">Availability</p>
                      <div className="grid grid-cols-2 gap-1">
                        {(['online', 'busy', 'away', 'off_shift'] as const).map(status => {
                          const meta = AVAILABILITY_META[status];
                          const active = availability === status;
                          return (
                            <button
                              key={status}
                              type="button"
                              onClick={() => void handleAvailabilityChange(status)}
                              className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                                active ? 'bg-[#EAF4F2] text-[#1F5C55]' : 'text-[#334155] hover:bg-[#F1F5F9]'
                              }`}
                            >
                              <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                              {meta.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {canRevealPii && (
                      <div className="border-b border-[#E8EDF2] p-2">
                        <button
                          type="button"
                          onClick={() => setPiiMasked(value => !value)}
                          aria-pressed={!piiMasked}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9]"
                        >
                          {piiMasked ? <EyeOff size={14} className="text-[#5E6D7E]" /> : <Eye size={14} className="text-[#2F756D]" />}
                          {piiMasked ? 'Customer PII masked' : 'Customer PII visible'}
                        </button>
                      </div>
                    )}
                    <div className="p-2">
                      <button
                        type="button"
                        onClick={() => void signOut()}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <LogOut size={14} />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Mobile/tablet slide-over navigation drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Back-office navigation">
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={() => setMobileNavOpen(false)} />
            <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#E8EDF2] px-4 py-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#EAF4F2] text-xs font-black text-[#1F5C55]">BZ</div>
                  <span className="text-sm font-bold text-[#1E293B]">Modules</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#526273] hover:bg-[#F1F5F9]"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                {renderNavContent()}
              </div>
            </div>
          </div>
        )}

        <div className="grid min-h-[calc(100vh-61px)] w-full lg:h-[calc(100dvh-61px)] lg:min-h-0 lg:overflow-hidden lg:grid-cols-[248px_minmax(0,1fr)]">
          <aside className="hidden border-r border-[#DCE4EC] bg-white p-3 text-[#3F4F61] lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-y-auto">
            {renderNavContent()}
            <div className="mt-auto pt-4">
              <div className="rounded-lg border border-[#E2E8EE] bg-[#F8FAFC] p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1E293B]">
                  <Activity size={14} className="text-[#2F756D]" />
                  {staffProfile.badge}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#526273]">
                  Modules and actions reflect your role permissions.
                </p>
              </div>
            </div>
          </aside>

          <main ref={mainContentRef} className="min-w-0 bg-[#F5F7FA] p-3 sm:p-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:p-6 xl:p-8">
            {platformBanner && (
              <div
                role="status"
                className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
                  platformBanner.severity === 'critical'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : platformBanner.severity === 'warning'
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-[#CFE5E1] bg-[#EAF4F2] text-[#1F5C55]'
                }`}
              >
                <span>
                  {platformBanner.readOnlyMode ? 'Read-only mode active · ' : ''}
                  {platformBanner.message}
                </span>
                <button
                  type="button"
                  onClick={() => setPlatformBanner(null)}
                  className="text-[11px] font-semibold underline opacity-80 hover:opacity-100"
                >
                  Dismiss
                </button>
              </div>
            )}
            {!accountProfileId && activeTab !== 'overview' && (() => {
              const activeNav = allowedNavigation.find(n => n.id === activeTab);
              if (!activeNav) return null;
              return (
                <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-[11px] font-medium text-[#5E6D7E]">
                  <button type="button" onClick={() => selectTab('overview')} className="hover:text-[#1F5C55] hover:underline">
                    Overview
                  </button>
                  <ChevronRight size={12} />
                  <span className="capitalize">{activeNav.group.toLowerCase()}</span>
                  <ChevronRight size={12} />
                  <span className="font-semibold text-[#1E293B]">{activeNav.label}</span>
                </nav>
              );
            })()}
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
                {attentionItems.length > 0 && (
                  <div className="rounded-xl border border-[#DCE4EC] bg-white p-3.5">
                    <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-[#1E293B]">
                      <AlertTriangle size={14} className="text-[#B45309]" />
                      Needs attention
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {attentionItems.map(item => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => selectTab(item.tab)}
                          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition hover:opacity-90 ${item.tone}`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="ml-2 text-base font-bold tabular-nums">{item.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 min-[2400px]:grid-cols-6">
                  {summaryCards.map(card => {
                    const tab = card.tab;
                    const isActionable = tab !== undefined && allowedNavigation.some(item => item.id === tab);
                    const metric = (
                      <AdminMetric
                        label={card.label}
                        value={isLoadingKpis ? '—' : card.value?.toLocaleString() ?? '—'}
                        detail={isActionable ? 'Open module →' : undefined}
                        className="h-full transition group-hover:border-[#99C2BC]"
                      />
                    );

                    return isActionable && tab ? (
                      <button
                        key={card.label}
                        type="button"
                        onClick={() => selectTab(tab)}
                        className="group rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F756D] focus-visible:ring-offset-2"
                      >
                        <div className="relative">
                          {metric}
                          <card.icon size={16} aria-hidden="true" className="absolute right-4 top-3.5 text-[#2F756D]" />
                        </div>
                      </button>
                    ) : (
                      <div key={card.label} className="relative">
                        {metric}
                        <card.icon size={16} aria-hidden="true" className="absolute right-4 top-3.5 text-[#5E6D7E]" />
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
                        className="flex items-center gap-2.5 rounded-lg border border-[#E2E8EE] px-3 py-2.5 text-left text-xs font-semibold text-[#334155] transition hover:border-[#99C2BC] hover:bg-[#F4F9F8] hover:text-[#1F5C55]"
                      >
                        <item.icon size={15} className="text-[#2F756D]" />
                        {item.label}
                      </button>
                    ))}
                  </div>
                </AdminPanel>
                {staffRole === 'superadmin' && <AdminPanel
                  title="Recorded usage"
                  description="Daily page views and tracked actions over the last 7 recorded days. Hover bars for exact counts."
                >
                  {dailyUsage.length ? (
                    <div className="h-64 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={dailyUsage.slice(-7).map(day => ({
                            label: new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
                            pageViews: day.pageViews,
                            actions: day.actions,
                          }))}
                          margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E8EDF2" vertical={false} />
                          <XAxis dataKey="label" tick={{ fill: '#526273', fontSize: 12 }} axisLine={{ stroke: '#DCE4EC' }} tickLine={false} />
                          <YAxis tick={{ fill: '#526273', fontSize: 12 }} axisLine={false} tickLine={false} allowDecimals={false} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#FFFFFF',
                              border: '1px solid #DCE4EC',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: '#1E293B',
                            }}
                          />
                          <Bar dataKey="pageViews" name="Page views" fill="#2F756D" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="actions" name="Actions" fill="#94C5BF" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="text-xs text-[#526273]">No daily event records yet. Page-view and action instrumentation must be enabled before usage trends can be reported.</p>
                  )}
                  {kpis.health && (
                    <p className="mt-4 border-t border-[#E8EDF2] pt-3 text-xs text-[#526273] tabular-nums">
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
            {activeTab === 'my-queue' && <AdminMyQueue />}
            {activeTab === 'workload' && <AdminWorkloadPanel />}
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
