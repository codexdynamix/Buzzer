
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminAPI } from '@/services/apiService';
import { userManagementService } from '@/services/admin';
import { useToast } from '@/components/ui/use-toast';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { Shield, UserPlus, Trash2, Edit, RefreshCw, Ban, Clock3, Search, UserRound, ShieldCheck, Users } from 'lucide-react';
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
  
  const filteredUsers = users.filter(user => 
    user.name?.toLowerCase().includes(searchQuery.toLowerCase()) || 
    user.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    user.phoneNumber?.includes(searchQuery)
  );
  
  if (isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="h-11 w-11 animate-spin rounded-full border-[3px] border-[#DCE5ED] border-t-[#2E7480]"></div>
      </div>
    );
  }
  
  const staffCount = users.filter(account => isStaffRole(account.staffRole)).length;
  const customerCount = users.length - staffCount;

  return (
    <div className="mx-auto mt-1 max-w-[1500px] space-y-5">
      <section className="relative isolate flex flex-col justify-between gap-6 overflow-hidden rounded-[26px] bg-gradient-to-br from-[#10243A] via-[#173B58] to-[#28616C] px-6 py-7 text-white shadow-[0_20px_50px_-28px_rgba(16,36,58,0.65)] sm:flex-row sm:items-center sm:px-8 sm:py-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 h-72 w-72 rounded-full border border-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-24 h-72 w-72 rounded-full bg-[#F2C66D]/10 blur-3xl" />
        <div className="relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#F2C66D]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#8CCBC2]" />
            People & permissions
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-[-0.04em] text-white sm:text-4xl">Account directory</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-[#D0DCE6]">
            One clear view of your community, staff, and account access.
          </p>
        </div>
        {canManageUsers && <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="relative h-12 shrink-0 rounded-2xl border border-white/25 bg-[#F2C66D] px-5 font-bold text-[#10243A] shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-[#FFD77E]">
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
      </section>

      <section aria-label="Account totals" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: 'Total accounts', value: users.length, icon: Users, accent: 'bg-[#2E7480]', iconTone: 'bg-[#E3F2F1] text-[#28616C]' },
          { label: 'Staff accounts', value: staffCount, icon: ShieldCheck, accent: 'bg-[#D9A63C]', iconTone: 'bg-[#FFF3D7] text-[#946A19]' },
          { label: 'Customer accounts', value: customerCount, icon: UserRound, accent: 'bg-[#6686B5]', iconTone: 'bg-[#EAF0FA] text-[#46678F]' },
        ].map(stat => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="group relative flex min-h-[108px] items-center gap-4 overflow-hidden rounded-[22px] border border-[#E2E8F0] bg-white px-5 py-5 shadow-[0_8px_24px_-20px_rgba(16,36,58,0.55)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_28px_-20px_rgba(16,36,58,0.38)]">
              <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${stat.accent}`} />
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${stat.iconTone}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[30px] font-bold leading-none tracking-tight text-[#10243A]">{stat.value.toLocaleString()}</p>
                <p className="mt-2 text-xs font-semibold text-[#718096]">{stat.label}</p>
              </div>
              <span aria-hidden="true" className="ml-auto self-end pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#A2ADBA]">Accounts</span>
            </div>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-[24px] border border-[#E1E8EF] bg-white shadow-[0_18px_44px_-32px_rgba(16,36,58,0.5)]">
        <div className="flex flex-col gap-4 border-b border-[#E8EDF2] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <span className="hidden h-10 w-1 rounded-full bg-[#2E7480] sm:block" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold tracking-tight text-[#10243A]">All accounts</h3>
                <Badge variant="secondary" className="rounded-full border-0 bg-[#EEF3F7] px-2.5 text-[11px] font-bold text-[#526A7E]">
                  {filteredUsers.length.toLocaleString()}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-[#718096]">
                {searchQuery ? `${filteredUsers.length} matching ${filteredUsers.length === 1 ? 'account' : 'accounts'}` : 'Search, review, and manage platform access'}
              </p>
            </div>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <label className="relative min-w-0 flex-1 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8292A3]" aria-hidden="true" />
              <Input
                aria-label="Search accounts"
                placeholder="Search name, email or phone"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-11 rounded-2xl border-[#E2E8F0] bg-[#F7F9FC] pl-9 text-sm placeholder:text-[#93A1B0] focus-visible:ring-[#2E7480]"
              />
            </label>
            <Button
              onClick={fetchUsers}
              variant="outline"
              size="icon"
              title="Refresh accounts"
              aria-label="Refresh accounts"
              className="h-11 w-11 shrink-0 rounded-2xl border-[#E2E8F0] bg-white text-[#526A7E] transition hover:border-[#B8D4D2] hover:bg-[#F0F7F6] hover:text-[#28616C]"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table className="min-w-[1080px]">
            <TableHeader>
              <TableRow className="border-[#E8EDF2] bg-[#F6F8FB] hover:bg-[#F6F8FB]">
                <TableHead className="w-[250px] pl-6 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8998]">Account</TableHead>
                <TableHead className="w-[300px] text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8998]">Email</TableHead>
                <TableHead className="w-[150px] text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8998]">Phone</TableHead>
                <TableHead className="w-[180px] text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8998]">Access</TableHead>
                <TableHead className="w-[150px] text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8998]">Joined</TableHead>
                <TableHead className="w-[100px] pr-6 text-right text-[10px] font-bold uppercase tracking-[0.14em] text-[#7B8998]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.length > 0 ? (
                filteredUsers.map((account) => {
                  const initials = (account.name || account.email || 'U')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map(part => part.charAt(0).toUpperCase())
                    .join('');
                  const isCurrentUser = account.id === currentUser?.id;

                  return (
                    <TableRow key={account.id} className="border-[#EDF1F5] transition-colors hover:bg-[#F7FAFC]">
                      <TableCell className="pl-6">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E4F2F1] to-[#EAF0FA] text-xs font-bold text-[#28616C] ring-1 ring-inset ring-[#D6E6E8]">
                            {initials}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-[#172B3F]">{account.name || 'Unnamed account'}</span>
                            {isCurrentUser && <span className="mt-0.5 block text-[11px] font-bold text-[#9B741F]">You</span>}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[300px] truncate text-sm text-[#526A7E]" title={account.email || undefined}>{account.email || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-[#526A7E]">{account.phoneNumber || '—'}</TableCell>
                      <TableCell>
                        {isStaffRole(account.staffRole) ? (
                          <Badge variant="secondary" className="whitespace-nowrap rounded-full border border-[#D4E4E7] bg-[#EAF5F4] px-2.5 text-[#28616C]">
                            {ROLE_LABELS[account.staffRole]}
                          </Badge>
                        ) : account.role === 'admin' ? (
                          <Badge variant="outline" className="whitespace-nowrap rounded-full border-amber-200 bg-amber-50 text-amber-800">Role needs attention</Badge>
                        ) : (
                          <Badge variant="outline" className="whitespace-nowrap rounded-full border-[#E1E8EF] bg-[#F5F7FA] text-[#526A7E]">Customer</Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-[#718096]">
                        {account.createdAt && !Number.isNaN(new Date(account.createdAt).getTime())
                          ? new Date(account.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                          : '—'}
                      </TableCell>
                      <TableCell className="pr-6">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl text-[#718096] hover:bg-[#EAF5F4] hover:text-[#28616C]" title="View account history" aria-label={`View ${account.name || 'user'} account history`} onClick={() => void openTimeline(account)}>
                            <Clock3 className="h-4 w-4" />
                          </Button>
                          {(canManageUsers || canRestrictUsers) && !isCurrentUser && <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl text-[#718096] hover:bg-[#EAF5F4] hover:text-[#28616C]" aria-label={`Manage ${account.name || 'user'}`}>
                                <Edit className="h-4 w-4" />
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
                    <div className="flex flex-col items-center justify-center gap-2 text-[#6E7A8A]">
                      <Users className="h-6 w-6 text-[#AAB1B9]" aria-hidden="true" />
                      <p className="text-sm font-semibold text-[#1A2733]">{searchQuery ? 'No matching accounts' : 'No accounts yet'}</p>
                      <p className="text-xs">{searchQuery ? 'Try a different name, email or phone number.' : 'Accounts will appear here when people join Buzzer.'}</p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className="border-t border-[#E8E2D8] px-5 py-3 text-xs text-[#6E7A8A] sm:px-6">
          Showing <span className="font-semibold text-[#1A2733]">{filteredUsers.length.toLocaleString()}</span> of <span className="font-semibold text-[#1A2733]">{users.length.toLocaleString()}</span> accounts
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
