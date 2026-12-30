
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminAPI } from '@/services/apiService';
import { userManagementService } from '@/services/admin';
import { useToast } from '@/components/ui/use-toast';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { Trash2, Edit, RefreshCw, Ban, Clock3, Search, Users, ChevronLeft, ChevronRight, X, RotateCcw } from 'lucide-react';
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

interface User {
  id: string;
  name: string;
  email?: string;
  phoneNumber: string;
  role?: string;
  staffRole?: StaffRole;
  createdAt?: string;
  deletedAt?: string;
}

interface AdminUsersProps {
  piiMasked?: boolean;
  canManageUsers?: boolean;
  canRestrictUsers?: boolean;
}

type UserTimeline = {
  account: { id: string; name: string; email?: string; role: string; createdAt: string };
  timeline: Array<{ id: string; type: string; timestamp: string; summary: string; status: string }>;
  page: number;
  pageCount: number;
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
};

const AdminUsers: React.FC<AdminUsersProps> = ({
  piiMasked = true,
  canManageUsers = true,
  canRestrictUsers = true,
}) => {
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [accessFilter, setAccessFilter] = useState<AccountFilter>('customers');
  const [sortBy, setSortBy] = useState<AccountSort>('newest');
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
  const { toast: uiToast } = useToast();
  const { user: currentUser } = useAuth();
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
  }, [accessFilter, currentPage, pageSize, piiMasked, searchQuery, sortBy, uiToast]);
  
  useEffect(() => {
    const timer = window.setTimeout(() => { void fetchUsers(); }, searchQuery ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [fetchUsers, searchQuery]);
  
  const handleAccountStatusChange = async () => {
    if (!selectedUser) return;
    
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
  const activeTab = ACCOUNT_DIRECTORY_TABS.find(tab => tab.id === accessFilter) ?? ACCOUNT_DIRECTORY_TABS[0];
  const activateDirectoryTab = (index: number) => {
    const tab = ACCOUNT_DIRECTORY_TABS[index];
    if (!tab) return;
    setAccessFilter(tab.id);
    setCurrentPage(1);
    tabButtonsRef.current[index]?.focus();
  };

  return (
    <AdminPage
      eyebrow="People & access"
      title="Account directory"
      description="Browse customer, seller, and staff accounts in one directory."
    >

      <AdminPanel className="p-0">
        <div className="space-y-3 border-b border-[#E8EDF2] px-3 py-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="text-sm font-bold text-[#304255]">{activeTab.label} accounts</h3>
              <Badge variant="secondary" className="rounded-md border-0 bg-[#F0F3F6] px-2 py-0.5 text-[10px] font-semibold text-[#617184]">
                {filteredCount.toLocaleString()}
              </Badge>
              <p className="hidden text-[11px] text-[#8995A2] sm:block">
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
            {ACCOUNT_DIRECTORY_TABS.map((tab, index) => (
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
                  if (event.key === 'ArrowRight') nextIndex = (index + 1) % ACCOUNT_DIRECTORY_TABS.length;
                  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + ACCOUNT_DIRECTORY_TABS.length) % ACCOUNT_DIRECTORY_TABS.length;
                  else if (event.key === 'Home') nextIndex = 0;
                  else if (event.key === 'End') nextIndex = ACCOUNT_DIRECTORY_TABS.length - 1;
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
                <span className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                  accessFilter === tab.id ? 'bg-white text-[#286C65]' : 'bg-[#F0F3F6] text-[#778596]'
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
            {(searchQuery || sortBy !== 'newest') && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSearchQuery('');
                  setSortBy('newest');
                  setCurrentPage(1);
                }}
                className="col-span-2 h-8 justify-self-start rounded-lg px-2 text-xs text-[#66798D] hover:bg-[#F3F6F8] sm:col-span-1"
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Clear filters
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
                <TableHead className="w-[48%] px-3 text-[9px] font-bold uppercase tracking-[0.1em] text-[#8491A0] md:w-[32%] xl:w-[21%]">Account</TableHead>
                <TableHead className="hidden w-[30%] px-3 text-[9px] font-bold uppercase tracking-[0.1em] text-[#8491A0] md:table-cell xl:w-[22%]">Email</TableHead>
                <TableHead className="hidden w-[14%] px-3 text-[9px] font-bold uppercase tracking-[0.1em] text-[#8491A0] xl:table-cell">Phone</TableHead>
                <TableHead className="w-[28%] px-2 text-[9px] font-bold uppercase tracking-[0.1em] text-[#8491A0] md:w-[20%] xl:w-[16%]">Access</TableHead>
                <TableHead className="hidden w-[17%] px-3 text-[9px] font-bold uppercase tracking-[0.1em] text-[#8491A0] xl:table-cell">Joined</TableHead>
                <TableHead className="w-[24%] px-1.5 text-right text-[9px] font-bold uppercase tracking-[0.1em] text-[#8491A0] md:w-[18%] xl:w-[10%]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-40 text-center text-xs text-[#778596]">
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

                  return (
                    <TableRow key={account.id} className="border-[#EDF1F5] transition-colors hover:bg-[#FAFCFC]">
                      <TableCell className="px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EFF5F4] text-[11px] font-bold text-[#34776F]">
                            {initials}
                          </span>
                          <span className="min-w-0 leading-tight">
                            <span className="block truncate text-xs font-semibold text-[#34475A]" title={account.name || undefined}>{account.name || 'Unnamed account'}</span>
                            {account.email && <span className="mt-1 block truncate text-[10px] text-[#8995A2] md:hidden">{account.email}</span>}
                            {account.phoneNumber && <span className="mt-1 hidden truncate text-[10px] text-[#8995A2] md:block xl:hidden">{account.phoneNumber}</span>}
                            {isCurrentUser && <span className="mt-1 inline-block rounded bg-[#EFF5F4] px-1 py-0.5 text-[9px] font-bold text-[#34776F]">You</span>}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden max-w-0 truncate px-3 text-xs text-[#617184] md:table-cell" title={account.email || undefined}>{account.email || '—'}</TableCell>
                      <TableCell className="hidden max-w-0 truncate whitespace-nowrap px-3 text-xs text-[#617184] xl:table-cell" title={account.phoneNumber || undefined}>{account.phoneNumber || '—'}</TableCell>
                      <TableCell className="px-2 py-2">
                        {account.deletedAt ? (
                          <Badge variant="outline" className="max-w-full truncate rounded-md border-[#F0DFB6] bg-[#FFF8E9] px-1.5 py-0.5 text-[9px] font-semibold text-[#806221] sm:text-[10px]">
                            Deactivated
                          </Badge>
                        ) : isStaffRole(account.staffRole) || account.role === 'moderator' ? (
                          <Badge variant="secondary" title={ROLE_LABELS[isStaffRole(account.staffRole) ? account.staffRole : 'moderator']} className="max-w-full truncate rounded-md border border-[#DCE9E6] bg-[#EFF6F4] px-1.5 py-0.5 text-[9px] font-semibold text-[#34776F] sm:text-[10px]">
                            {ROLE_LABELS[isStaffRole(account.staffRole) ? account.staffRole : 'moderator']}
                          </Badge>
                        ) : account.role === 'admin' ? (
                          <Badge variant="outline" title="Admin role needs staff setup" className="max-w-full truncate rounded-md border-[#F0DFB6] bg-[#FFF8E9] px-1.5 py-0.5 text-[9px] font-semibold text-[#806221] sm:text-[10px]">
                            <span className="sm:hidden">Needs setup</span><span className="hidden sm:inline">Needs staff setup</span>
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="max-w-full truncate rounded-md border-[#E5EAF0] bg-[#F7F9FA] px-1.5 py-0.5 text-[9px] font-medium text-[#66798D] sm:text-[10px]">
                            {accessFilter === 'sellers' ? 'Seller' : accessFilter === 'other' ? 'Other role' : 'Customer'}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap px-3 text-[11px] text-[#778596] xl:table-cell">
                        {account.createdAt && !Number.isNaN(new Date(account.createdAt).getTime())
                          ? new Date(account.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                          : '—'}
                      </TableCell>
                      <TableCell className="px-1.5 py-2">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-md text-[#778596] hover:bg-[#EFF6F4] hover:text-[#286C65]" title="View account history" aria-label={`View ${account.name || 'user'} account history`} onClick={() => void openTimeline(account)}>
                            <Clock3 className="h-3.5 w-3.5" />
                          </Button>
                          {(canManageUsers || canRestrictUsers) && !isCurrentUser && <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-md text-[#778596] hover:bg-[#EFF6F4] hover:text-[#286C65]" aria-label={`Manage ${account.name || 'user'}`}>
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
                              {canManageUsers && <DropdownMenuItem onClick={() => {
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
                    <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-[#778596]">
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
          <p className="text-[11px] text-[#778596]">
            Showing <span className="font-semibold text-[#425467]">{firstVisible.toLocaleString()}–{lastVisible.toLocaleString()}</span> of <span className="font-semibold text-[#425467]">{filteredCount.toLocaleString()}</span>
            {pageCount > 1 && <span> · page {currentPage} of {pageCount}</span>}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <label className="flex items-center gap-1.5 text-[11px] text-[#778596]">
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
                className="h-8 w-8 rounded-md border-[#E1E7ED] text-[#617184] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[76px] text-center text-[11px] text-[#617184]" aria-live="polite">Page {currentPage} of {pageCount}</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next page"
                disabled={currentPage >= pageCount}
                onClick={() => setCurrentPage(page => Math.min(pageCount, page + 1))}
                className="h-8 w-8 rounded-md border-[#E1E7ED] text-[#617184] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
        </div>
      </AdminPanel>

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
      {canManageUsers && <AlertDialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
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
