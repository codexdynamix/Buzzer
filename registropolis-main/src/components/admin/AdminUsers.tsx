
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminAPI } from '@/services/apiService';
import { userManagementService } from '@/services/admin';
import { useToast } from '@/components/ui/use-toast';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { Shield, UserPlus, Trash2, Edit, RefreshCw, Ban, Clock3, Search, UserRound, ShieldCheck, Users, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
import { isStaffRole, STAFF_ROLES, type StaffRole } from '@/config/adminAccess';

interface User {
  id: string;
  name: string;
  email?: string;
  phoneNumber: string;
  role?: string;
  staffRole?: StaffRole;
  createdAt?: string;
}

interface AdminUsersProps {
  piiMasked?: boolean;
  canManageUsers?: boolean;
  canRestrictUsers?: boolean;
}

type UserTimeline = {
  account: { id: string; name: string; email?: string; role: string; createdAt: string };
  timeline: Array<{ id: string; type: string; timestamp: string; summary: string; status: string }>;
};

type AccountFilter = 'all' | 'customers' | 'staff' | 'needs-attention';
type AccountSort = 'newest' | 'oldest' | 'name';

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
  const [accessFilter, setAccessFilter] = useState<AccountFilter>('all');
  const [sortBy, setSortBy] = useState<AccountSort>('newest');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [newAdminEmail, setNewAdminEmail] = useState<string>('');
  const [newAdminRole, setNewAdminRole] = useState<StaffRole | ''>('');
  const [isDialogOpen, setIsDialogOpen] = useState<boolean>(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState<boolean>(false);
  const [isEditRoleDialogOpen, setIsEditRoleDialogOpen] = useState<boolean>(false);
  const [selectedRole, setSelectedRole] = useState<string>('user');
  const [timelineUser, setTimelineUser] = useState<User | null>(null);
  const [timeline, setTimeline] = useState<UserTimeline | null>(null);
  const [isTimelineLoading, setIsTimelineLoading] = useState(false);
  const { toast: uiToast } = useToast();
  const { addAdmin, user: currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  
  const fetchUsers = async () => {
    try {
      setIsLoading(true);
      const response = await adminAPI.getUsers(!piiMasked);
      setUsers(response.data || []);
    } catch (error) {
      uiToast({
        variant: "destructive",
        title: "Error fetching users",
        description: "Could not load users list."
      });
      console.error("Error fetching users:", error);
    } finally {
      setIsLoading(false);
    }
  };
  
  useEffect(() => {
    fetchUsers();
  }, [uiToast, piiMasked]);
  
  const handleAddAdmin = async () => {
    if (!newAdminEmail) {
      toast.error('Please enter an email address');
      return;
    }
    if (!isStaffRole(newAdminRole)) {
      toast.error('Select a staff access level');
      return;
    }
    
    try {
      await addAdmin(newAdminEmail, newAdminRole);
      await fetchUsers();
      setNewAdminEmail('');
      setNewAdminRole('');
      setIsDialogOpen(false);
      toast.success(`User with email ${newAdminEmail} was granted ${ROLE_LABELS[newAdminRole]} access`);
    } catch (error) {
      toast.error('Error adding admin');
      console.error('Error adding admin:', error);
    }
  };
  
  const handleDeleteUser = async () => {
    if (!selectedUser) return;
    
    try {
      await userManagementService.deleteUser(selectedUser.id);
      toast.success(`User ${selectedUser.name || selectedUser.id} has been deleted`);
      setIsDeleteConfirmOpen(false);
      await fetchUsers();
    } catch (error) {
      toast.error('Failed to delete user');
      console.error('Error deleting user:', error);
    }
  };
  
  const handleUpdateUserRole = async () => {
    if (!selectedUser) return;
    if (selectedRole !== 'user' && !isStaffRole(selectedRole)) {
      toast.error('Select a valid staff access level');
      return;
    }
    
    try {
      await userManagementService.updateUserRole(selectedUser.id, selectedRole);
      toast.success(`User ${selectedUser.name || selectedUser.id}'s staff access has been updated`);
      setIsEditRoleDialogOpen(false);
      await fetchUsers();
    } catch (error) {
      toast.error('Failed to update user role');
      console.error('Error updating user role:', error);
    }
  };
  
  const handleRestrictUser = (user: User) => {
    setSelectedUser(user);
    toast('Opening restrict user dialog...', {
      description: `To restrict ${user.name || user.id}, please use the Restrictions tab.`
    });
  };

  const openTimeline = async (target: User) => {
    setTimelineUser(target);
    setTimeline(null);
    setIsTimelineLoading(true);
    try {
      const response = await adminAPI.getUserTimeline(target.id);
      setTimeline({ account: response.account, timeline: response.timeline || [] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load account history');
    } finally {
      setIsTimelineLoading(false);
    }
  };

  useEffect(() => {
    const userId = searchParams.get('user');
    if (!userId || isLoading) return;
    const target = users.find(candidate => candidate.id === userId);
    if (target) {
      void openTimeline(target);
      setSearchParams({ tab: 'users' }, { replace: true });
    }
  }, [isLoading, searchParams, setSearchParams, users]);
  
  const filteredUsers = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const matchesAccess = (account: User) => {
      if (accessFilter === 'staff') return isStaffRole(account.staffRole);
      if (accessFilter === 'customers') return !isStaffRole(account.staffRole) && account.role !== 'admin';
      if (accessFilter === 'needs-attention') return account.role === 'admin' && !isStaffRole(account.staffRole);
      return true;
    };
    const matchesSearch = (account: User) =>
      !query ||
      [account.name, account.email, account.phoneNumber]
        .some(value => value?.toLocaleLowerCase().includes(query));
    const bySort = (first: User, second: User) => {
      if (sortBy === 'name') return (first.name || '').localeCompare(second.name || '');
      const firstDate = first.createdAt ? Date.parse(first.createdAt) : 0;
      const secondDate = second.createdAt ? Date.parse(second.createdAt) : 0;
      return sortBy === 'newest' ? secondDate - firstDate : firstDate - secondDate;
    };

    return users.filter(account => matchesAccess(account) && matchesSearch(account)).sort(bySort);
  }, [accessFilter, searchQuery, sortBy, users]);
  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(currentPage, pageCount);
  const visibleUsers = filteredUsers.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    setCurrentPage(1);
  }, [accessFilter, pageSize, searchQuery, sortBy]);

  useEffect(() => {
    if (currentPage > pageCount) setCurrentPage(pageCount);
  }, [currentPage, pageCount]);
  
  if (isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#DCE5ED] border-t-[#43877F]"></div>
      </div>
    );
  }
  
  const staffCount = users.filter(account => isStaffRole(account.staffRole)).length;
  const customerCount = users.filter(account => !isStaffRole(account.staffRole) && account.role !== 'admin').length;
  const firstVisible = filteredUsers.length ? (safePage - 1) * pageSize + 1 : 0;
  const lastVisible = Math.min(safePage * pageSize, filteredUsers.length);

  return (
    <div className="mx-auto mt-0 max-w-[1560px] space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#43877F]">People & access</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-[#243447] sm:text-2xl">Account directory</h2>
          <p className="mt-1 text-[13px] text-[#778596]">Search and manage community accounts and staff access.</p>
        </div>
        {canManageUsers && <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="h-9 shrink-0 rounded-lg bg-[#347C74] px-3.5 text-xs font-semibold text-white shadow-none transition hover:bg-[#286C65]">
              <UserPlus className="mr-2 h-4 w-4" /> Grant staff access
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Assign Staff Access</DialogTitle>
              <DialogDescription>
                Enter an existing account email and choose the staff access level it needs.
              </DialogDescription>
            </DialogHeader>
            <Input
              placeholder="Email address"
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              className="mt-4"
            />
            <div className="mt-4">
              <label className="block text-sm font-medium">Role:</label>
              <select
                value={newAdminRole}
                onChange={(e) => setNewAdminRole(isStaffRole(e.target.value) ? e.target.value : '')}
                className="mt-1 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm"
                required
              >
                <option value="">Select a staff access level</option>
                {STAFF_ROLES.map(role => (
                  <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                ))}
              </select>
            </div>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleAddAdmin} disabled={!newAdminEmail || !isStaffRole(newAdminRole)}>
                <ShieldCheck className="mr-2 h-4 w-4" /> Grant access
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>}
      </header>

      <section aria-label="Account totals" className="grid gap-2.5 sm:grid-cols-3">
        {[
          { label: 'Total accounts', value: users.length, icon: Users, iconTone: 'bg-[#EFF5F4] text-[#43877F]' },
          { label: 'Staff accounts', value: staffCount, icon: ShieldCheck, iconTone: 'bg-[#F1F3F7] text-[#66798D]' },
          { label: 'Customer accounts', value: customerCount, icon: UserRound, iconTone: 'bg-[#F1F3F7] text-[#66798D]' },
        ].map(stat => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="flex min-h-[76px] items-center gap-3 rounded-xl border border-[#E2E8EE] bg-white px-3.5 py-3 shadow-sm sm:px-4">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${stat.iconTone}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-none tracking-tight text-[#243447]">{stat.value.toLocaleString()}</p>
                <p className="mt-1.5 whitespace-nowrap text-[11px] font-medium text-[#778596]">{stat.label}</p>
              </div>
            </div>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-xl border border-[#E2E8EE] bg-white shadow-sm">
        <div className="space-y-3 border-b border-[#E8EDF2] px-3 py-3 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="text-sm font-bold text-[#304255]">Accounts</h3>
              <Badge variant="secondary" className="rounded-md border-0 bg-[#F0F3F6] px-2 py-0.5 text-[10px] font-semibold text-[#617184]">
                {filteredUsers.length.toLocaleString()}
              </Badge>
              <p className="hidden text-[11px] text-[#8995A2] sm:block">
                {searchQuery || accessFilter !== 'all'
                  ? `${filteredUsers.length.toLocaleString()} matching ${filteredUsers.length === 1 ? 'account' : 'accounts'}`
                  : `${users.length.toLocaleString()} total`}
              </p>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-wrap sm:items-center">
            <label className="relative min-w-0 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8292A3]" aria-hidden="true" />
              <Input
                aria-label="Search accounts"
                placeholder="Search name, email or phone"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 rounded-lg border-[#E1E7ED] bg-[#FAFBFC] pl-9 text-xs placeholder:text-[#98A3AF] focus-visible:ring-[#43877F]"
              />
            </label>
            <Button
              onClick={fetchUsers}
              variant="outline"
              size="icon"
              title="Refresh accounts"
              aria-label="Refresh accounts"
              className="h-9 w-9 shrink-0 justify-self-end rounded-lg border-[#E1E7ED] bg-white text-[#66798D] hover:border-[#C6DAD6] hover:bg-[#F7FAF9] hover:text-[#286C65] sm:order-last sm:justify-self-auto"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <label className="min-w-0 sm:w-40">
              <span className="sr-only">Filter accounts by access</span>
              <select
                aria-label="Filter accounts by access"
                value={accessFilter}
                onChange={event => setAccessFilter(event.target.value as AccountFilter)}
                className="h-9 w-full rounded-lg border border-[#E1E7ED] bg-white px-2.5 text-xs text-[#526273] outline-none focus:border-[#6FA49E] focus:ring-2 focus:ring-[#4D8D85]/10"
              >
                <option value="all">All access types</option>
                <option value="customers">Customers</option>
                <option value="staff">Staff</option>
                <option value="needs-attention">Needs staff setup</option>
              </select>
            </label>
            <label className="min-w-0 sm:w-36">
              <span className="sr-only">Sort accounts</span>
              <select
                aria-label="Sort accounts"
                value={sortBy}
                onChange={event => setSortBy(event.target.value as AccountSort)}
                className="h-9 w-full rounded-lg border border-[#E1E7ED] bg-white px-2.5 text-xs text-[#526273] outline-none focus:border-[#6FA49E] focus:ring-2 focus:ring-[#4D8D85]/10"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name A–Z</option>
              </select>
            </label>
            {(searchQuery || accessFilter !== 'all' || sortBy !== 'newest') && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSearchQuery('');
                  setAccessFilter('all');
                  setSortBy('newest');
                }}
                className="col-span-2 h-8 justify-self-start rounded-lg px-2 text-xs text-[#66798D] hover:bg-[#F3F6F8] sm:col-span-1"
              >
                <X className="mr-1.5 h-3.5 w-3.5" /> Clear filters
              </Button>
            )}
          </div>
        </div>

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
              {visibleUsers.length > 0 ? (
                visibleUsers.map((account) => {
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
                        {isStaffRole(account.staffRole) ? (
                          <Badge variant="secondary" title={ROLE_LABELS[account.staffRole]} className="max-w-full truncate rounded-md border border-[#DCE9E6] bg-[#EFF6F4] px-1.5 py-0.5 text-[9px] font-semibold text-[#34776F] sm:text-[10px]">
                            {ROLE_LABELS[account.staffRole]}
                          </Badge>
                        ) : account.role === 'admin' ? (
                          <Badge variant="outline" title="Admin role needs staff setup" className="max-w-full truncate rounded-md border-[#F0DFB6] bg-[#FFF8E9] px-1.5 py-0.5 text-[9px] font-semibold text-[#806221] sm:text-[10px]">
                            <span className="sm:hidden">Needs setup</span><span className="hidden sm:inline">Needs staff setup</span>
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="max-w-full truncate rounded-md border-[#E5EAF0] bg-[#F7F9FA] px-1.5 py-0.5 text-[9px] font-medium text-[#66798D] sm:text-[10px]">Customer</Badge>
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
                              {canManageUsers && <DropdownMenuItem onClick={() => {
                                setSelectedUser(account);
                                setSelectedRole(
                                  isStaffRole(account.staffRole)
                                    ? account.staffRole
                                    : account.role === 'moderator'
                                      ? 'moderator'
                                      : 'user',
                                );
                                setIsEditRoleDialogOpen(true);
                              }}>
                                <Shield className="mr-2 h-4 w-4" />
                                Assign staff access
                              </DropdownMenuItem>}
                              {canRestrictUsers && <DropdownMenuItem onClick={() => handleRestrictUser(account)}>
                                <Ban className="mr-2 h-4 w-4" />
                                Restrict account
                              </DropdownMenuItem>}
                              {canManageUsers && <DropdownMenuItem onClick={() => {
                                setSelectedUser(account);
                                setIsDeleteConfirmOpen(true);
                              }}>
                                <Trash2 className="mr-2 h-4 w-4 text-destructive" />
                                <span className="text-destructive">Delete account</span>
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
                      <p className="text-xs font-semibold text-[#425467]">{users.length && (searchQuery || accessFilter !== 'all') ? 'No matching accounts' : 'No accounts yet'}</p>
                      <p className="text-[11px]">{users.length && (searchQuery || accessFilter !== 'all') ? 'Try another search or access filter.' : 'Accounts will appear here when people join Buzzer.'}</p>
                      {users.length > 0 && (searchQuery || accessFilter !== 'all') && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="mt-1 h-7 rounded-md px-2 text-[11px] text-[#34776F]"
                          onClick={() => { setSearchQuery(''); setAccessFilter('all'); }}
                        >
                          Clear search and filter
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
            Showing <span className="font-semibold text-[#425467]">{firstVisible.toLocaleString()}–{lastVisible.toLocaleString()}</span> of <span className="font-semibold text-[#425467]">{filteredUsers.length.toLocaleString()}</span>
            {filteredUsers.length !== users.length && <span> · {users.length.toLocaleString()} total</span>}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <label className="flex items-center gap-1.5 text-[11px] text-[#778596]">
              Rows
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={event => setPageSize(Number(event.target.value))}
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
                disabled={safePage <= 1}
                onClick={() => setCurrentPage(page => Math.max(1, page - 1))}
                className="h-8 w-8 rounded-md border-[#E1E7ED] text-[#617184] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[76px] text-center text-[11px] text-[#617184]" aria-live="polite">Page {safePage} of {pageCount}</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next page"
                disabled={safePage >= pageCount}
                onClick={() => setCurrentPage(page => Math.min(pageCount, page + 1))}
                className="h-8 w-8 rounded-md border-[#E1E7ED] text-[#617184] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </section>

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
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Account history could not be loaded.</p>
          )}
        </DialogContent>
      </Dialog>
      
      {/* Edit Role Dialog */}
      {canManageUsers && <Dialog open={isEditRoleDialogOpen} onOpenChange={setIsEditRoleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Staff Access</DialogTitle>
            <DialogDescription>
              Choose a staff access level for {selectedUser?.name || selectedUser?.id}. Selecting User removes staff access.
            </DialogDescription>
          </DialogHeader>
          <Select value={selectedRole} onValueChange={setSelectedRole}>
            <SelectTrigger>
              <SelectValue placeholder="Select role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User</SelectItem>
              {STAFF_ROLES.map(role => (
                <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditRoleDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleUpdateUserRole}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
      
      {/* Delete Confirmation */}
      {canManageUsers && <AlertDialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action will permanently delete the user {selectedUser?.name || selectedUser?.email || selectedUser?.id}.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={handleDeleteUser}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </div>
  );
};

export default AdminUsers;
