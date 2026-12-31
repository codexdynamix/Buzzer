
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { adminAPI } from '@/services/apiService';
import { userManagementService } from '@/services/admin';
import { useToast } from '@/components/ui/use-toast';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { Trash2, Edit, RefreshCw, Ban, Clock3, Search, Users, ChevronLeft, ChevronRight, X, RotateCcw, UserRound, Download, Send, CheckSquare, LoaderCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { 
  AlertDialog, 
  AlertDialogAction, 
  AlertDialogCancel, 
  AlertDialogContent, 
  AlertDialogDescription, 
  AlertDialogFooter, 
  AlertDialogHeader, 
  AlertDialogTitle 
} from '@/components/ui/alert-dialog';
import { isStaffRole, type StaffRole } from '@/config/adminAccess';
import { AdminPage, AdminPanel } from './AdminPage';
import AdminCrmAccountDialog from './AdminCrmAccountDialog';

interface CrmDirectoryProfile {
  segment: string;
  tags: string[];
  assignedTo?: string;
  assignedToOtherStaff?: boolean;
  marketingConsent: 'unknown' | 'opted-in' | 'opted-out';
  consentEvidence?: string;
}
interface User {
  id: string;
  name: string;
  email?: string;
  phoneNumber: string;
  role?: string;
  staffRole?: StaffRole;
  createdAt?: string;
  deletedAt?: string;
  crmProfile?: CrmDirectoryProfile;
}

interface AdminUsersProps {
  piiMasked?: boolean;
  canDeactivateUsers?: boolean;
  canRestrictUsers?: boolean;
  canViewStaff?: boolean;
  canManageCrm?: boolean;
  canExport?: boolean;
  canOutreach?: boolean;
}

type UserTimeline = {
  account: { id: string; name: string; email?: string; role: string; createdAt: string };
  timeline: Array<{ id: string; type: string; timestamp: string; summary: string; status: string }>;
  page: number;
  pageCount: number;
};

type CrmInsights = {
  newAccounts30d: number;
  activeAccounts30d: number;
  repeatBuyers: number;
  inquiryToOrderRate: number | null;
  openFollowUps: number;
  overdueFollowUps: number;
  optedInAccounts: number;
  segmentCounts: Record<string, number>;
  monthlyRegistrations: Array<{ month: string; count: number }>;
};

type AccountFilter = 'all' | 'customers' | 'sellers' | 'staff' | 'needs-attention' | 'deactivated' | 'other';
type AccountSort = 'newest' | 'oldest' | 'name';
type AccountCounts = Record<Exclude<AccountFilter, 'all'>, number>;

const EMPTY_ACCOUNT_COUNTS: AccountCounts = {
  customers: 0,
  sellers: 0,
  staff: 0,
  'needs-attention': 0,
  deactivated: 0,
  other: 0,
};

const ACCOUNT_DIRECTORY_TABS: Array<{ id: Exclude<AccountFilter, 'all'>; label: string }> = [
  { id: 'customers', label: 'Customers' },
  { id: 'sellers', label: 'Sellers' },
  { id: 'staff', label: 'Staff' },
  { id: 'needs-attention', label: 'Needs setup' },
  { id: 'deactivated', label: 'Deactivated' },
  { id: 'other', label: 'Other roles' },
];

const ROLE_LABELS: Record<StaffRole, string> = {
  superadmin: 'Super Admin',
  operations: 'Operations & CRM',
  moderator: 'Trust Moderator',
  support: 'Support Specialist',
  it: 'IT Department',
  fraud_analyst: 'Fraud Analyst',
  catalog_manager: 'Catalog Manager',
  marketing: 'Marketing & Growth',
  compliance: 'Compliance / DPO',
};

const AdminUsers: React.FC<AdminUsersProps> = ({
  piiMasked = true,
  canDeactivateUsers = false,
  canRestrictUsers = true,
  canViewStaff = false,
  canManageCrm = true,
  canExport = false,
  canOutreach = false,
}) => {
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [accessFilter, setAccessFilter] = useState<AccountFilter>('customers');
  const [sortBy, setSortBy] = useState<AccountSort>('newest');
  const [segmentFilter, setSegmentFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [joinedFrom, setJoinedFrom] = useState('');
  const [joinedTo, setJoinedTo] = useState('');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [filteredCount, setFilteredCount] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [accountCounts, setAccountCounts] = useState<AccountCounts>(EMPTY_ACCOUNT_COUNTS);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState<boolean>(false);
  const [timelineUser, setTimelineUser] = useState<User | null>(null);
  const [timeline, setTimeline] = useState<UserTimeline | null>(null);
  const [isTimelineLoading, setIsTimelineLoading] = useState(false);
  const [isTimelineMoreLoading, setIsTimelineMoreLoading] = useState(false);
  const [crmAccount, setCrmAccount] = useState<User | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [insights, setInsights] = useState<CrmInsights | null>(null);
  const [crmStaff, setCrmStaff] = useState<Array<{ id: string; name: string; staffRole: string }>>([]);
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [bulkSegment, setBulkSegment] = useState('');
  const [bulkTag, setBulkTag] = useState('');
  const [bulkTagAction, setBulkTagAction] = useState('');
  const [bulkOwner, setBulkOwner] = useState('');
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isOutreachOpen, setIsOutreachOpen] = useState(false);
  const [outreachDraft, setOutreachDraft] = useState('');
  const [outreachCampaignId, setOutreachCampaignId] = useState('');
  const [isOutreachRetry, setIsOutreachRetry] = useState(false);
  const [isOutreachSending, setIsOutreachSending] = useState(false);
  const { toast: uiToast } = useToast();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  
  const fetchUsers = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await adminAPI.getUsers({
        page: currentPage,
        pageSize,
        search: searchQuery,
        filter: accessFilter,
        sort: sortBy,
        segment: segmentFilter,
        tag: tagFilter,
        assignedTo: assignedToFilter,
        joinedFrom,
        joinedTo,
        includePii: !piiMasked,
      });
      setUsers(response.data || []);
      setFilteredCount(response.filteredTotal || 0);
      setPageCount(response.pageCount || 1);
      setAccountCounts(response.counts || EMPTY_ACCOUNT_COUNTS);
      if (response.page && response.page !== currentPage) setCurrentPage(response.page);
    } catch (error) {
      uiToast({
        variant: "destructive",
        title: "Error fetching users",
        description: error instanceof Error ? error.message : "Could not load users list."
      });
      console.error("Error fetching users:", error);
    } finally {
      setIsLoading(false);
    }
  }, [accessFilter, assignedToFilter, currentPage, joinedFrom, joinedTo, pageSize, piiMasked, searchQuery, segmentFilter, sortBy, tagFilter, uiToast]);
  
  useEffect(() => {
    const timer = window.setTimeout(() => { void fetchUsers(); }, searchQuery ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchUsers, searchQuery]);

  useEffect(() => {
    if (!canManageCrm) return;
    let active = true;
    void adminAPI.getCrmInsights()
      .then(response => {
        if (!active) return;
        setInsights(response.insights ?? null);
        setCrmStaff(response.staff ?? []);
      })
      .catch(error => {
        if (active) console.error('Could not load CRM insights:', error);
      });
    return () => { active = false; };
  }, [canManageCrm]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [accessFilter, assignedToFilter, currentPage, joinedFrom, joinedTo, searchQuery, segmentFilter, tagFilter]);

  useEffect(() => {
    if (!canViewStaff && accessFilter === 'staff') {
      setAccessFilter('customers');
      setCurrentPage(1);
    }
  }, [accessFilter, canViewStaff]);
  
  const handleAccountStatusChange = async () => {
    if (!selectedUser || !canDeactivateUsers) return;
    
    try {
      if (selectedUser.deletedAt) {
        await userManagementService.restoreUser(selectedUser.id);
        toast.success(`${selectedUser.name || selectedUser.id} has been restored`);
      } else {
        await userManagementService.deactivateUser(selectedUser.id);
        toast.success(`${selectedUser.name || selectedUser.id} has been deactivated`);
      }
      setIsDeleteConfirmOpen(false);
      await fetchUsers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update account status');
      console.error('Error updating account status:', error);
    }
  };
  
  const handleRestrictUser = (user: User) => {
    setSearchParams({ tab: 'restrictions', user: user.id });
  };

  const openTimeline = async (target: User) => {
    setTimelineUser(target);
    setTimeline(null);
    setIsTimelineLoading(true);
    try {
      const response = await adminAPI.getUserTimeline(target.id);
      setTimeline({
        account: response.account,
        timeline: response.timeline || [],
        page: response.page || 1,
        pageCount: response.pageCount || 1,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load account history');
    } finally {
      setIsTimelineLoading(false);
    }
  };

  const loadOlderTimeline = async () => {
    if (!timelineUser || !timeline || timeline.page >= timeline.pageCount || isTimelineMoreLoading) return;
    setIsTimelineMoreLoading(true);
    try {
      const response = await adminAPI.getUserTimeline(timelineUser.id, timeline.page + 1);
      setTimeline(current => current ? {
        ...current,
        timeline: [...current.timeline, ...(response.timeline || [])],
        page: response.page || current.page + 1,
        pageCount: response.pageCount || current.pageCount,
      } : current);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load older account history');
    } finally {
      setIsTimelineMoreLoading(false);
    }
  };

  useEffect(() => {
    const userId = searchParams.get('user');
    if (!userId || isLoading) return;
    const target = users.find(candidate => candidate.id === userId) ?? {
      id: userId,
      name: 'Account',
      phoneNumber: '',
    };
    void openTimeline(target);
    setSearchParams({ tab: 'users' }, { replace: true });
  }, [isLoading, searchParams, setSearchParams, users]);
  
  const firstVisible = filteredCount ? (currentPage - 1) * pageSize + 1 : 0;
  const lastVisible = Math.min(currentPage * pageSize, filteredCount);
  const visibleDirectoryTabs = canViewStaff
    ? ACCOUNT_DIRECTORY_TABS
    : ACCOUNT_DIRECTORY_TABS.filter(tab => tab.id !== 'staff');
  const activeTab = visibleDirectoryTabs.find(tab => tab.id === accessFilter) ?? visibleDirectoryTabs[0];
  const canSelectAccounts = canManageCrm || canOutreach;
  const isStaffAccount = (account: User) =>
    isStaffRole(account.staffRole) || account.role === 'admin' || account.role === 'moderator';
  const canSelectAccount = (account: User) =>
    canSelectAccounts && !(currentUser?.staffRole === 'it' && isStaffAccount(account));
  const selectableUsers = users.filter(canSelectAccount);
  const allVisibleSelected = selectableUsers.length > 0 && selectableUsers.every(account => selectedIds.has(account.id));
  const activateDirectoryTab = (index: number) => {
    const tab = visibleDirectoryTabs[index];
    if (!tab) return;
    setAccessFilter(tab.id);
    setCurrentPage(1);
    tabButtonsRef.current[index]?.focus();
  };
  const toggleAccountSelection = (userId: string) => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };
  const toggleVisibleSelection = () => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (allVisibleSelected) selectableUsers.forEach(account => next.delete(account.id));
      else selectableUsers.forEach(account => next.add(account.id));
      return next;
    });
  };
  const handleExport = async () => {
    setIsExporting(true);
    try {
      const blob = await adminAPI.exportUsers({
        filter: accessFilter,
        search: searchQuery,
        sort: sortBy,
        segment: segmentFilter,
        tag: tagFilter,
        assignedTo: assignedToFilter,
        joinedFrom,
        joinedTo,
        includePii: !piiMasked,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `buzzer-${accessFilter}-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      toast.success('Account export downloaded');
    } catch (error) {
      uiToast({
        variant: 'destructive',
        title: 'Export failed',
        description: error instanceof Error ? error.message : 'Could not export accounts.',
      });
    } finally {
      setIsExporting(false);
    }
  };
  const handleBulkUpdate = async () => {
    if (!selectedIds.size) return;
    setIsBulkSaving(true);
    try {
      const update: {
        userIds: string[];
        segment?: string;
        tag?: string;
        tagAction?: 'add' | 'remove';
        assignedTo?: string | null;
      } = { userIds: [...selectedIds] };
      if (bulkSegment) update.segment = bulkSegment;
      if (bulkTagAction) {
        if (!bulkTag.trim()) {
          uiToast({ variant: 'destructive', title: 'Tag required', description: 'Enter a tag to add or remove.' });
          return;
        }
        update.tag = bulkTag.trim();
        update.tagAction = bulkTagAction as 'add' | 'remove';
      }
      if (bulkOwner === 'unassigned') update.assignedTo = null;
      else if (bulkOwner) update.assignedTo = bulkOwner;
      if (Object.keys(update).length === 1) {
        uiToast({ variant: 'destructive', title: 'Choose an update', description: 'Select a segment, tag, or account owner change.' });
        return;
      }
      const response = await adminAPI.bulkUpdateCrmProfiles(update);
      const updated = response.modifiedIds?.length ?? 0;
      const failedIds = response.failedIds ?? [];
      if (failedIds.length) {
        setSelectedIds(new Set(failedIds));
        const tagLimitCount = response.tagLimitIds?.length ?? 0;
        uiToast({
          variant: 'destructive',
          title: 'Some accounts were not updated',
          description: `${updated} updated; ${failedIds.length} failed.${tagLimitCount ? ` ${tagLimitCount} already have the 12-tag limit; remove a tag before adding another.` : ''}`,
        });
      } else {
        toast.success(`Updated ${updated} account${updated === 1 ? '' : 's'}`);
        setIsBulkDialogOpen(false);
        setSelectedIds(new Set());
        setBulkSegment('');
        setBulkTag('');
        setBulkTagAction('');
        setBulkOwner('');
      }
      await fetchUsers();
    } catch (error) {
      uiToast({
        variant: 'destructive',
        title: 'Bulk update failed',
        description: error instanceof Error ? error.message : 'Could not update selected accounts.',
      });
    } finally {
      setIsBulkSaving(false);
    }
  };
  const handleOutreach = async () => {
    if (!selectedIds.size || !outreachDraft.trim()) return;
    setIsOutreachSending(true);
    try {
      const campaignId = outreachCampaignId || crypto.randomUUID();
      setOutreachCampaignId(campaignId);
      const response = await adminAPI.sendCrmOutreach([...selectedIds], outreachDraft.trim(), campaignId);
      const sentCount = response.sentIds?.length ?? 0;
      const skippedCount = response.skippedIds?.length ?? 0;
      const failedIds = response.failedIds ?? [];
      if (failedIds.length) {
        setSelectedIds(new Set(failedIds));
        setIsOutreachRetry(true);
        uiToast({
          variant: 'destructive',
          title: 'Some messages could not be sent',
          description: `Sent ${sentCount}; skipped ${skippedCount}; ${failedIds.length} failed. Retry will target only failed accounts without duplicating successful sends.`,
        });
      } else {
        toast.success(`Sent to ${sentCount} opted-in account${sentCount === 1 ? '' : 's'}${skippedCount ? `; skipped ${skippedCount} without verified opt-in` : ''}`);
        setOutreachDraft('');
        setOutreachCampaignId('');
        setIsOutreachRetry(false);
        setSelectedIds(new Set());
        setIsOutreachOpen(false);
      }
    } catch (error) {
      setIsOutreachRetry(true);
      uiToast({
        variant: 'destructive',
        title: 'Outreach failed',
        description: error instanceof Error ? error.message : 'Could not send in-app updates.',
      });
    } finally {
      setIsOutreachSending(false);
    }
  };
  const clearDirectoryFilters = () => {
    setSearchQuery('');
    setSortBy('newest');
    setSegmentFilter('');
    setTagFilter('');
    setAssignedToFilter('');
    setJoinedFrom('');
    setJoinedTo('');
    setCurrentPage(1);
  };

  return (
    <AdminPage
      eyebrow="People & access"
      title="Account directory"
      description={canViewStaff
        ? 'Browse customer, seller, and staff accounts in one directory.'
        : 'Browse customer and seller accounts in one directory.'}
    >

      <AdminPanel className="p-0">
        {canManageCrm && <div className="grid grid-cols-2 gap-2 border-b border-[#E8EDF2] p-3 sm:grid-cols-4 2xl:grid-cols-7">
          {[
            { label: 'New accounts · 30d', value: insights?.newAccounts30d ?? '—' },
            { label: 'Active accounts · 30d', value: insights?.activeAccounts30d ?? '—' },
            { label: 'Repeat buyers', value: insights?.repeatBuyers ?? '—' },
            { label: 'Inquiry → order', value: insights?.inquiryToOrderRate == null ? '—' : `${insights.inquiryToOrderRate}%` },
            { label: 'Open follow-ups', value: insights?.openFollowUps ?? '—' },
            { label: 'Opted-in accounts', value: insights?.optedInAccounts ?? '—' },
            { label: 'Overdue follow-ups', value: insights?.overdueFollowUps ?? '—' },
          ].map(metric => (
            <div key={metric.label} className="min-w-0 rounded-lg bg-[#F8FAFB] px-3 py-2">
              <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-[#5E6D7E]">{metric.label}</p>
              <p className="mt-1 text-sm font-bold text-[#34475A]">{metric.value}</p>
            </div>
          ))}
          {insights && (
            <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-[#526273] sm:col-span-4 2xl:col-span-7">
              <span className="font-semibold text-[#526273]">Segments</span>
              {Object.entries(insights.segmentCounts).map(([segment, count]) => (
                <span key={segment}>{segment.replace('-', ' ')} <strong className="text-[#34475A]">{count}</strong></span>
              ))}
              <span className="ml-auto">6-month registrations: {insights.monthlyRegistrations.map(month => `${month.month.slice(5)} ${month.count}`).join(' · ')}</span>
            </div>
          )}
        </div>}
        <div className="space-y-3 border-b border-[#E8EDF2] px-3 py-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="text-sm font-bold text-[#304255]">{activeTab.label} accounts</h3>
              <Badge variant="secondary" className="rounded-md border-0 bg-[#F0F3F6] px-2 py-0.5 text-[11px] font-semibold text-[#526273]">
                {filteredCount.toLocaleString()}
              </Badge>
              <p className="hidden text-[11px] text-[#5E6D7E] sm:block">
                {searchQuery
                  ? `${filteredCount.toLocaleString()} matching accounts`
                  : `${filteredCount.toLocaleString()} accounts`}
              </p>
            </div>
          </div>
          <div
            role="tablist"
            aria-label="Account types"
            className="-mx-1 flex gap-1 overflow-x-auto border-b border-[#E8EDF2] px-1 pb-1"
          >
            {visibleDirectoryTabs.map((tab, index) => (
              <button
                key={tab.id}
                ref={element => { tabButtonsRef.current[index] = element; }}
                id={`account-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={accessFilter === tab.id}
                aria-controls="account-table-panel"
                tabIndex={accessFilter === tab.id ? 0 : -1}
                onClick={() => activateDirectoryTab(index)}
                onKeyDown={event => {
                  let nextIndex = index;
                  if (event.key === 'ArrowRight') nextIndex = (index + 1) % visibleDirectoryTabs.length;
                  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + visibleDirectoryTabs.length) % visibleDirectoryTabs.length;
                  else if (event.key === 'Home') nextIndex = 0;
                  else if (event.key === 'End') nextIndex = visibleDirectoryTabs.length - 1;
                  else return;
                  event.preventDefault();
                  activateDirectoryTab(nextIndex);
                }}
                className={`inline-flex shrink-0 items-center gap-2 rounded-t-lg border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                  accessFilter === tab.id
                    ? 'border-[#43877F] bg-[#F3F8F7] text-[#286C65]'
                    : 'border-transparent text-[#66798D] hover:bg-[#F6F8F9] hover:text-[#304255]'
                }`}
              >
                {tab.label}
                <span className={`rounded-md px-1.5 py-0.5 text-[11px] ${
                  accessFilter === tab.id ? 'bg-white text-[#286C65]' : 'bg-[#F0F3F6] text-[#526273]'
                }`}>
                  {accountCounts[tab.id].toLocaleString()}
                </span>
              </button>
            ))}
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-wrap sm:items-center">
            <label className="relative min-w-0 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8292A3]" aria-hidden="true" />
              <Input
                aria-label="Search accounts"
                placeholder="Search name, email or phone"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="h-9 rounded-lg border-[#E1E7ED] bg-[#FAFBFC] pl-9 text-xs placeholder:text-[#98A3AF] focus-visible:ring-[#43877F]"
              />
            </label>
            <Button
              onClick={() => void fetchUsers()}
              variant="outline"
              size="icon"
              title="Refresh accounts"
              aria-label="Refresh accounts"
              className="h-9 w-9 shrink-0 justify-self-end rounded-lg border-[#E1E7ED] bg-white text-[#66798D] hover:border-[#C6DAD6] hover:bg-[#F7FAF9] hover:text-[#286C65] sm:order-last sm:justify-self-auto"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <label className="min-w-0 sm:w-36">
              <span className="sr-only">Sort accounts</span>
              <select
                aria-label="Sort accounts"
                value={sortBy}
                onChange={event => { setSortBy(event.target.value as AccountSort); setCurrentPage(1); }}
                className="h-9 w-full rounded-lg border border-[#E1E7ED] bg-white px-2.5 text-xs text-[#526273] outline-none focus:border-[#6FA49E] focus:ring-2 focus:ring-[#4D8D85]/10"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name A–Z</option>
              </select>
            </label>
            {canManageCrm && <>
            <label className="min-w-0 sm:w-36">
              <span className="sr-only">Filter by lifecycle segment</span>
              <select
                aria-label="Filter by lifecycle segment"
                value={segmentFilter}
                onChange={event => { setSegmentFilter(event.target.value); setCurrentPage(1); }}
                className="h-9 w-full rounded-lg border border-[#E1E7ED] bg-white px-2.5 text-xs text-[#526273]"
              >
                <option value="">All segments</option>
                <option value="unassigned">Unassigned</option>
                <option value="new">New</option>
                <option value="active">Active</option>
                <option value="vip">VIP</option>
                <option value="at-risk">At risk</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <label className="min-w-0 sm:w-40">
              <span className="sr-only">Filter by account owner</span>
              <select
                aria-label="Filter by account owner"
                value={assignedToFilter}
                onChange={event => { setAssignedToFilter(event.target.value); setCurrentPage(1); }}
                className="h-9 w-full rounded-lg border border-[#E1E7ED] bg-white px-2.5 text-xs text-[#526273]"
              >
                <option value="">All owners</option>
                <option value="unassigned">Unassigned</option>
                {crmStaff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
            </label>
            <Input
              aria-label="Filter by tag"
              placeholder="Tag"
              value={tagFilter}
              onChange={event => { setTagFilter(event.target.value); setCurrentPage(1); }}
              className="h-9 min-w-20 sm:w-28"
            />
            <label className="flex items-center gap-1 text-[11px] text-[#5E6D7E]">
              Joined
              <Input aria-label="Joined from date" type="date" value={joinedFrom} onChange={event => { setJoinedFrom(event.target.value); setCurrentPage(1); }} className="h-9 w-32 text-[11px]" />
            </label>
            <label className="flex items-center gap-1 text-[11px] text-[#5E6D7E]">
              to
              <Input aria-label="Joined through date" type="date" value={joinedTo} onChange={event => { setJoinedTo(event.target.value); setCurrentPage(1); }} className="h-9 w-32 text-[11px]" />
            </label>
            </>}
            {(searchQuery || sortBy !== 'newest' || (canManageCrm && (segmentFilter || tagFilter || assignedToFilter || joinedFrom || joinedTo))) && (
              <Button
                type="button"
                variant="ghost"
                onClick={clearDirectoryFilters}
                className="col-span-2 h-8 justify-self-start rounded-lg px-2 text-xs text-[#66798D] hover:bg-[#F3F6F8] sm:col-span-1"
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Clear filters
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canSelectAccounts && selectedIds.size > 0 && (
                <>
                  <span className="text-[11px] font-semibold text-[#526273]">{selectedIds.size} selected</span>
                  {canManageCrm && (
                    <Button type="button" size="sm" variant="outline" onClick={() => setIsBulkDialogOpen(true)}>
                      <CheckSquare className="mr-1.5 h-3.5 w-3.5" /> Bulk edit
                    </Button>
                  )}
                  {canOutreach && (
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                      if (!outreachCampaignId) {
                        setOutreachCampaignId(crypto.randomUUID());
                        setIsOutreachRetry(false);
                      }
                      setIsOutreachOpen(true);
                    }}>
                      <Send className="mr-1.5 h-3.5 w-3.5" /> Message opted-in
                    </Button>
                  )}
                </>
              )}
            </div>
            {canExport && (
              <Button type="button" size="sm" variant="outline" onClick={() => void handleExport()} disabled={isExporting}>
                {isExporting ? <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
                Export filtered accounts
              </Button>
            )}
          </div>
        </div>

        <div
          id="account-table-panel"
          role="tabpanel"
          aria-labelledby={`account-tab-${activeTab.id}`}
          tabIndex={0}
          className="outline-none"
        >
        <Table className="w-full table-fixed">
            <TableHeader>
              <TableRow className="border-[#E8EDF2] bg-[#F8FAFB] hover:bg-[#F8FAFB]">
                <TableHead className="w-[48%] px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#5E6D7E] md:w-[32%] xl:w-[21%]">
                  <span className="flex items-center gap-2">
                    {canSelectAccounts && selectableUsers.length > 0 && (
                      <input
                        type="checkbox"
                        aria-label="Select all accounts on this page"
                        checked={allVisibleSelected}
                        onChange={toggleVisibleSelection}
                        className="h-3.5 w-3.5 accent-[#43877F]"
                      />
                    )}
                    Account
                  </span>
                </TableHead>
                <TableHead className="hidden w-[30%] px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#5E6D7E] md:table-cell xl:w-[22%]">Email</TableHead>
                <TableHead className="hidden w-[14%] px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#5E6D7E] xl:table-cell">Phone</TableHead>
                <TableHead className="w-[28%] px-2 text-[11px] font-bold uppercase tracking-[0.1em] text-[#5E6D7E] md:w-[20%] xl:w-[16%]">Access</TableHead>
                <TableHead className="hidden w-[17%] px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#5E6D7E] xl:table-cell">Joined</TableHead>
                <TableHead className="w-[24%] px-1.5 text-right text-[11px] font-bold uppercase tracking-[0.1em] text-[#5E6D7E] md:w-[18%] xl:w-[10%]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-40 text-center text-xs text-[#526273]">
                    Loading {activeTab.label.toLowerCase()} accounts…
                  </TableCell>
                </TableRow>
              ) : users.length > 0 ? (
                users.map((account) => {
                  const initials = (account.name || account.email || 'U')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map(part => part.charAt(0).toUpperCase())
                    .join('');
                  const isCurrentUser = account.id === currentUser?.id;
                  const crmProfile = account.crmProfile;
                  const canDeactivateThisAccount = canDeactivateUsers && !(currentUser?.staffRole === 'it' && isStaffAccount(account));

                  return (
                    <TableRow key={account.id} className="border-[#EDF1F5] transition-colors hover:bg-[#FAFCFC]">
                      <TableCell className="px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {canSelectAccount(account) && (
                            <input
                              type="checkbox"
                              aria-label={`Select ${account.name || 'account'}`}
                              checked={selectedIds.has(account.id)}
                              onChange={() => toggleAccountSelection(account.id)}
                              className="h-3.5 w-3.5 shrink-0 accent-[#43877F]"
                            />
                          )}
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFF5F4] text-[11px] font-bold text-[#34776F]">
                            {initials}
                          </span>
                          <span className="min-w-0 leading-tight">
                            <Button
                              type="button"
                              variant="link"
                              className="block h-auto max-w-full truncate p-0 text-left text-xs font-semibold text-[#286C65]"
                              title="Open full account profile"
                              aria-label={`Open full profile for ${account.name || 'account'}`}
                              onClick={() => navigate(`/admin/accounts/${encodeURIComponent(account.id)}?tab=users`)}
                            >
                              {account.name || 'Unnamed account'}
                            </Button>
                            {account.email && <span className="mt-1 block truncate text-[11px] text-[#5E6D7E] md:hidden">{account.email}</span>}
                            {account.phoneNumber && <span className="mt-1 hidden truncate text-[11px] text-[#5E6D7E] md:block xl:hidden">{account.phoneNumber}</span>}
                            {isCurrentUser && <span className="mt-1 inline-block rounded bg-[#EFF5F4] px-1 py-0.5 text-[11px] font-bold text-[#34776F]">You</span>}
                            {crmProfile && (crmProfile.segment !== 'unassigned' || crmProfile.tags.length > 0) && (
                              <span className="mt-1 flex flex-wrap gap-1">
                                {crmProfile.segment !== 'unassigned' && (
                                  <span className="rounded bg-[#F1F5F8] px-1 py-0.5 text-[11px] text-[#526273]">{crmProfile.segment}</span>
                                )}
                                {crmProfile.tags.slice(0, 2).map(tag => (
                                  <span key={tag} className="rounded bg-[#F8F3E9] px-1 py-0.5 text-[11px] text-[#806221]">{tag}</span>
                                ))}
                              </span>
                            )}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden max-w-0 truncate px-3 text-xs text-[#526273] md:table-cell" title={account.email || undefined}>{account.email || '—'}</TableCell>
                      <TableCell className="hidden max-w-0 truncate whitespace-nowrap px-3 text-xs text-[#526273] xl:table-cell" title={account.phoneNumber || undefined}>{account.phoneNumber || '—'}</TableCell>
                      <TableCell className="px-2 py-2">
                        {account.deletedAt ? (
                          <Badge variant="outline" className="max-w-full truncate rounded-md border-[#F0DFB6] bg-[#FFF8E9] px-1.5 py-0.5 text-[11px] font-semibold text-[#806221] sm:text-[11px]">
                            Deactivated
                          </Badge>
                        ) : isStaffRole(account.staffRole) || account.role === 'moderator' ? (
                          <Badge variant="secondary" title={ROLE_LABELS[isStaffRole(account.staffRole) ? account.staffRole : 'moderator']} className="max-w-full truncate rounded-md border border-[#DCE9E6] bg-[#EFF6F4] px-1.5 py-0.5 text-[11px] font-semibold text-[#34776F] sm:text-[11px]">
                            {ROLE_LABELS[isStaffRole(account.staffRole) ? account.staffRole : 'moderator']}
                          </Badge>
                        ) : account.role === 'admin' ? (
                          <Badge variant="outline" title="Admin role needs staff setup" className="max-w-full truncate rounded-md border-[#F0DFB6] bg-[#FFF8E9] px-1.5 py-0.5 text-[11px] font-semibold text-[#806221] sm:text-[11px]">
                            <span className="sm:hidden">Needs setup</span><span className="hidden sm:inline">Needs staff setup</span>
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="max-w-full truncate rounded-md border-[#E5EAF0] bg-[#F7F9FA] px-1.5 py-0.5 text-[11px] font-medium text-[#66798D] sm:text-[11px]">
                            {accessFilter === 'sellers' ? 'Seller' : accessFilter === 'other' ? 'Other role' : 'Customer'}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap px-3 text-[11px] text-[#526273] xl:table-cell">
                        {account.createdAt && !Number.isNaN(new Date(account.createdAt).getTime())
                          ? new Date(account.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                          : '—'}
                      </TableCell>
                      <TableCell className="px-1.5 py-2">
                        <div className="flex items-center justify-end gap-0.5">
                          {canManageCrm && (
                            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-md text-[#526273] hover:bg-[#EFF6F4] hover:text-[#286C65]" title="Open CRM profile" aria-label={`Open ${account.name || 'user'} CRM profile`} onClick={() => setCrmAccount(account)}>
                              <UserRound className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-md text-[#526273] hover:bg-[#EFF6F4] hover:text-[#286C65]" title="View account history" aria-label={`View ${account.name || 'user'} account history`} onClick={() => void openTimeline(account)}>
                            <Clock3 className="h-3.5 w-3.5" />
                          </Button>
                          {(canDeactivateThisAccount || canRestrictUsers) && !isCurrentUser && <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-md text-[#526273] hover:bg-[#EFF6F4] hover:text-[#286C65]" aria-label={`Manage ${account.name || 'user'}`}>
                                <Edit className="h-3.5 w-3.5" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuLabel>Account actions</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              {canRestrictUsers && !account.deletedAt && <DropdownMenuItem onClick={() => handleRestrictUser(account)}>
                                <Ban className="mr-2 h-4 w-4" />
                                Restrict account
                              </DropdownMenuItem>}
                              {canDeactivateThisAccount && <DropdownMenuItem onClick={() => {
                                setSelectedUser(account);
                                setIsDeleteConfirmOpen(true);
                              }}>
                                {account.deletedAt
                                  ? <><RotateCcw className="mr-2 h-4 w-4" /> Restore account</>
                                  : <><Trash2 className="mr-2 h-4 w-4 text-destructive" /><span className="text-destructive">Deactivate account</span></>}
                              </DropdownMenuItem>}
                            </DropdownMenuContent>
                          </DropdownMenu>}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="h-40 text-center">
                    <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-[#526273]">
                      <Users className="mb-1 h-5 w-5 text-[#A8B2BD]" aria-hidden="true" />
                      <p className="text-xs font-semibold text-[#425467]">{searchQuery ? 'No matching accounts' : `No ${activeTab.label.toLowerCase()} accounts yet`}</p>
                      <p className="text-[11px]">{searchQuery ? 'Try another search or choose a different tab.' : 'Accounts that match this tab will appear here.'}</p>
                      {searchQuery && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="mt-1 h-7 rounded-md px-2 text-[11px] text-[#34776F]"
                          onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
                        >
                          Clear search
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        <div className="flex flex-col gap-3 border-t border-[#E8EDF2] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <p className="text-[11px] text-[#526273]">
            Showing <span className="font-semibold text-[#425467]">{firstVisible.toLocaleString()}–{lastVisible.toLocaleString()}</span> of <span className="font-semibold text-[#425467]">{filteredCount.toLocaleString()}</span>
            {pageCount > 1 && <span> · page {currentPage} of {pageCount}</span>}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <label className="flex items-center gap-1.5 text-[11px] text-[#526273]">
              Rows
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={event => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}
                className="h-8 rounded-md border border-[#E1E7ED] bg-white px-2 text-[11px] text-[#526273] outline-none focus:border-[#6FA49E]"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </label>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(page => Math.max(1, page - 1))}
                className="h-8 w-8 rounded-md border-[#E1E7ED] text-[#526273] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[76px] text-center text-[11px] text-[#526273]" aria-live="polite">Page {currentPage} of {pageCount}</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next page"
                disabled={currentPage >= pageCount}
                onClick={() => setCurrentPage(page => Math.min(pageCount, page + 1))}
                className="h-8 w-8 rounded-md border-[#E1E7ED] text-[#526273] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
        </div>
      </AdminPanel>

      <AdminCrmAccountDialog
        account={crmAccount}
        open={!!crmAccount}
        includePii={!piiMasked}
        canManageCrm={canManageCrm && !(currentUser?.staffRole === 'it' && crmAccount && isStaffAccount(crmAccount))}
        onOpenChange={open => { if (!open) setCrmAccount(null); }}
      />

      <Dialog open={isBulkDialogOpen} onOpenChange={setIsBulkDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Bulk edit accounts</DialogTitle>
            <DialogDescription>Update CRM fields for {selectedIds.size} selected accounts. Changes are recorded in the audit log.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#526273]">
              Lifecycle segment
              <select value={bulkSegment} onChange={event => setBulkSegment(event.target.value)} className="h-9 w-full rounded-md border border-[#E1E7ED] bg-white px-2.5">
                <option value="">Leave unchanged</option>
                <option value="unassigned">Unassigned</option>
                <option value="new">New</option>
                <option value="active">Active</option>
                <option value="vip">VIP</option>
                <option value="at-risk">At risk</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <label className="space-y-1 text-xs font-medium text-[#526273]">
                Tag action
                <select value={bulkTagAction} onChange={event => setBulkTagAction(event.target.value)} className="h-9 w-full rounded-md border border-[#E1E7ED] bg-white px-2.5">
                  <option value="">Leave tags unchanged</option>
                  <option value="add">Add tag</option>
                  <option value="remove">Remove tag</option>
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-[#526273]">
                Tag
                <Input value={bulkTag} onChange={event => setBulkTag(event.target.value)} maxLength={32} placeholder="e.g. priority" />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#526273]">
              Account owner
              <select value={bulkOwner} onChange={event => setBulkOwner(event.target.value)} className="h-9 w-full rounded-md border border-[#E1E7ED] bg-white px-2.5">
                <option value="">Leave unchanged</option>
                <option value="unassigned">Unassign owner</option>
                {crmStaff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setIsBulkDialogOpen(false)}>Cancel</Button>
              <Button type="button" onClick={() => void handleBulkUpdate()} disabled={isBulkSaving}>
                {isBulkSaving && <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Apply updates
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isOutreachOpen} onOpenChange={setIsOutreachOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Send opted-in product update</DialogTitle>
            <DialogDescription>
              This sends an in-app message only to active accounts with recorded opt-in consent and consent evidence. Other selected accounts are skipped.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <p className="rounded-md bg-[#F8FAFB] p-3 text-xs text-[#526273]">
              {selectedIds.size} selected. No email or external marketing message will be sent.
            </p>
            <Textarea
              value={outreachDraft}
              disabled={isOutreachRetry}
              onChange={event => setOutreachDraft(event.target.value)}
              maxLength={2000}
              placeholder="Write the optional product update…"
              aria-label="Product update message"
            />
            {isOutreachRetry && <p className="text-[11px] text-[#806221]">Message locked for safe retry. The same campaign ID prevents duplicate sends to accounts already reached.</p>}
            <p className="text-right text-[11px] text-[#5E6D7E]">{outreachDraft.length}/2,000</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIsOutreachOpen(false)}>Cancel</Button>
              <Button type="button" onClick={() => void handleOutreach()} disabled={isOutreachSending || !outreachDraft.trim()}>
                {isOutreachSending ? <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
                Send in-app update
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!timelineUser} onOpenChange={open => { if (!open) setTimelineUser(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Customer history</DialogTitle>
            <DialogDescription>
              {timeline?.account.name || timelineUser?.name || 'Account'} · {timeline?.account.email || 'Email masked'}
            </DialogDescription>
          </DialogHeader>
          {isTimelineLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">Loading account history…</div>
          ) : timeline ? (
            <div className="space-y-3">
              <div className="rounded-lg border p-3 text-sm">
                <div><strong>Account ID:</strong> {timeline.account.id}</div>
                <div><strong>Access:</strong> {timeline.account.role}</div>
                <div><strong>Joined:</strong> {new Date(timeline.account.createdAt).toLocaleString()}</div>
              </div>
              {timeline.timeline.length ? timeline.timeline.map(event => (
                <div key={event.id} className="flex gap-3 rounded-lg border p-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{event.summary}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{event.type} · {event.status}</div>
                  </div>
                  <time className="shrink-0 text-xs text-muted-foreground">{new Date(event.timestamp).toLocaleString()}</time>
                </div>
              )) : <p className="py-6 text-center text-sm text-muted-foreground">No account history has been recorded.</p>}
              {timeline.page < timeline.pageCount && (
                <Button type="button" variant="outline" className="w-full" disabled={isTimelineMoreLoading} onClick={() => void loadOlderTimeline()}>
                  {isTimelineMoreLoading ? 'Loading older activity…' : 'Load older activity'}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Account history could not be loaded.</p>
          )}
        </DialogContent>
      </Dialog>
      {/* Account status confirmation */}
      {canDeactivateUsers && <AlertDialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{selectedUser?.deletedAt ? 'Restore this account?' : 'Deactivate this account?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {selectedUser?.deletedAt
                ? `Restoring ${selectedUser.name || selectedUser.id} will allow them to sign in again.`
                : `Deactivating ${selectedUser?.name || selectedUser?.email || selectedUser?.id} blocks sign-in but retains their account data for recovery.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={selectedUser?.deletedAt ? '' : 'bg-destructive hover:bg-destructive/90'}
              onClick={handleAccountStatusChange}
            >
              {selectedUser?.deletedAt ? 'Restore account' : 'Deactivate account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </AdminPage>
  );
};

export default AdminUsers;
