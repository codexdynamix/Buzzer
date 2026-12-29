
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
      <div className="flex justify-center items-center min-h-[300px]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }
  
  const staffCount = users.filter(account => isStaffRole(account.staffRole)).length;
  const customerCount = users.length - staffCount;

  return (
    <div className="mx-auto mt-2 max-w-[1400px] space-y-6">
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#8A6A32]">People & permissions</p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight text-[#0F1923]">User directory</h2>
          <p className="mt-2 max-w-2xl text-sm text-[#6E7A8A]">
            Review customer accounts and manage staff access from one place.
          </p>
        </div>
        {canManageUsers && <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="h-11 shrink-0 rounded-xl bg-[#1A3353] px-5 text-white hover:bg-[#24436A]">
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

      <section aria-label="Account totals" className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Total accounts', value: users.length, icon: Users },
          { label: 'Staff accounts', value: staffCount, icon: ShieldCheck },
          { label: 'Customer accounts', value: customerCount, icon: UserRound },
        ].map(stat => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="flex items-center gap-4 rounded-2xl border border-[#E8E2D8] bg-white px-5 py-4 shadow-[0_1px_3px_rgba(15,25,35,0.04)]">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F5F0E8] text-[#1A3353]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-2xl font-bold leading-none text-[#0F1923]">{stat.value.toLocaleString()}</p>
                <p className="mt-1.5 text-xs font-medium text-[#6E7A8A]">{stat.label}</p>
              </div>
            </div>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#E8E2D8] bg-white shadow-[0_1px_3px_rgba(15,25,35,0.04)]">
        <div className="flex flex-col gap-4 border-b border-[#E8E2D8] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h3 className="text-base font-bold text-[#0F1923]">All accounts</h3>
            <p className="mt-1 text-xs text-[#6E7A8A]">
              {searchQuery ? `${filteredUsers.length} matching ${filteredUsers.length === 1 ? 'account' : 'accounts'}` : 'Search and review platform accounts'}
            </p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <label className="relative min-w-0 flex-1 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#87909A]" aria-hidden="true" />
              <Input
                aria-label="Search accounts"
                placeholder="Search name, email or phone"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 rounded-xl border-[#E8E2D8] pl-9 focus-visible:ring-[#1A3353]"
              />
            </label>
            <Button
              onClick={fetchUsers}
              variant="outline"
              size="icon"
              title="Refresh accounts"
              aria-label="Refresh accounts"
              className="h-10 w-10 shrink-0 rounded-xl border-[#E8E2D8]"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table className="min-w-[920px]">
            <TableHeader>
              <TableRow className="border-[#E8E2D8] bg-[#FAFAF7]/80 hover:bg-[#FAFAF7]/80">
                <TableHead className="w-[250px] pl-6 text-[11px] font-bold uppercase tracking-wide text-[#6E7A8A]">Account</TableHead>
                <TableHead className="w-[250px] text-[11px] font-bold uppercase tracking-wide text-[#6E7A8A]">Email</TableHead>
                <TableHead className="w-[160px] text-[11px] font-bold uppercase tracking-wide text-[#6E7A8A]">Phone</TableHead>
                <TableHead className="w-[180px] text-[11px] font-bold uppercase tracking-wide text-[#6E7A8A]">Access</TableHead>
                <TableHead className="w-[140px] text-[11px] font-bold uppercase tracking-wide text-[#6E7A8A]">Joined</TableHead>
                <TableHead className="w-[100px] pr-6 text-right text-[11px] font-bold uppercase tracking-wide text-[#6E7A8A]">Actions</TableHead>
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
                    <TableRow key={account.id} className="border-[#F0ECE5] transition-colors hover:bg-[#FAFAF7]/70">
                      <TableCell className="pl-6">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF0F5] text-xs font-bold text-[#1A3353]">
                            {initials}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-[#1A2733]">{account.name || 'Unnamed account'}</span>
                            {isCurrentUser && <span className="mt-0.5 block text-[11px] font-medium text-[#8A6A32]">You</span>}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[250px] truncate text-sm text-[#526070]" title={account.email || undefined}>{account.email || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-[#526070]">{account.phoneNumber || '—'}</TableCell>
                      <TableCell>
                        {isStaffRole(account.staffRole) ? (
                          <Badge variant="secondary" className="whitespace-nowrap border border-[#D8E4EF] bg-[#EAF0F5] text-[#1A3353]">
                            {ROLE_LABELS[account.staffRole]}
                          </Badge>
                        ) : account.role === 'admin' ? (
                          <Badge variant="outline" className="whitespace-nowrap border-amber-200 bg-amber-50 text-amber-800">Role needs attention</Badge>
                        ) : (
                          <Badge variant="outline" className="whitespace-nowrap border-[#E8E2D8] bg-[#FAFAF7] text-[#526070]">Customer</Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-[#6E7A8A]">
                        {account.createdAt && !Number.isNaN(new Date(account.createdAt).getTime())
                          ? new Date(account.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                          : '—'}
                      </TableCell>
                      <TableCell className="pr-6">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg text-[#526070] hover:bg-[#F5F0E8] hover:text-[#1A3353]" title="View account history" aria-label={`View ${account.name || 'user'} account history`} onClick={() => void openTimeline(account)}>
                            <Clock3 className="h-4 w-4" />
                          </Button>
                          {(canManageUsers || canRestrictUsers) && !isCurrentUser && <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg text-[#526070] hover:bg-[#F5F0E8] hover:text-[#1A3353]" aria-label={`Manage ${account.name || 'user'}`}>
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
