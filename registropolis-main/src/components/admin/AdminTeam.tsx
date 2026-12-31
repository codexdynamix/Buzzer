import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CalendarClock,
  ExternalLink,
  LogOut,
  MailCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserMinus,
  UserPlus,
  UserRound,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  hasAdminPermission,
  STAFF_ROLE_DETAILS,
  STAFF_ROLES,
  isStaffRole,
  type StaffRole,
} from '@/config/adminAccess';
import { useAuth } from '@/context/AuthContext';
import { adminAPI, adminCollabAPI } from '@/services/apiService';
import type { AdminStaffMember, OffboardingPreview, StaffSessionInfo } from '@/types/adminTypes';
import { AdminPage, AdminTableSkeleton } from './AdminPage';
import AdminCrmAccountDialog from './AdminCrmAccountDialog';
import AdminPermissionMatrix from './AdminPermissionMatrix';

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

const MODERATION_VERTICALS = [
  { id: 'marketplace', label: 'Marketplace' },
  { id: 'real-estate', label: 'Real Estate' },
  { id: 'job', label: 'Jobs' },
  { id: 'transport', label: 'Transport' },
  { id: 'service', label: 'Services' },
  { id: 'event', label: 'Events' },
] as const;

type TeamTab = 'directory' | 'matrix' | 'invite';

function isCurrentlyOnLeave(member: AdminStaffMember): boolean {
  if (!member.leaveStart && !member.leaveEnd) return false;
  const now = Date.now();
  const start = member.leaveStart ? Date.parse(member.leaveStart) : -Infinity;
  const end = member.leaveEnd ? Date.parse(member.leaveEnd) : Infinity;
  return !Number.isNaN(start) && !Number.isNaN(end) && now >= start && now <= end;
}

const AdminTeam: React.FC<{ canManageStaff: boolean }> = ({ canManageStaff }) => {
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TeamTab>('directory');
  const [staff, setStaff] = useState<AdminStaffMember[]>([]);
  const [roleSelections, setRoleSelections] = useState<Record<string, StaffRole>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'mfa_missing' | 'on_leave'>('all');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<StaffRole | ''>('');
  const [deliveryMode, setDeliveryMode] = useState<'invite' | 'password'>('invite');
  const [initialPassword, setInitialPassword] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [grantFeedback, setGrantFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<AdminStaffMember | null>(null);
  const [scopeTarget, setScopeTarget] = useState<AdminStaffMember | null>(null);
  const [scopeSelection, setScopeSelection] = useState<string[]>([]);
  const [forceLogoutTarget, setForceLogoutTarget] = useState<AdminStaffMember | null>(null);
  const [offboardTarget, setOffboardTarget] = useState<AdminStaffMember | null>(null);
  const [offboardPreview, setOffboardPreview] = useState<OffboardingPreview | null>(null);
  const [offboardAssignee, setOffboardAssignee] = useState('');
  const [offboardLoading, setOffboardLoading] = useState(false);

  const [scheduleTarget, setScheduleTarget] = useState<AdminStaffMember | null>(null);
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [backupStaffId, setBackupStaffId] = useState('');
  const [shiftNote, setShiftNote] = useState('');
  const [mfaEnrolled, setMfaEnrolled] = useState(false);

  const [sessionTarget, setSessionTarget] = useState<AdminStaffMember | null>(null);
  const [sessionInfo, setSessionInfo] = useState<StaffSessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);

  const [profileAccount, setProfileAccount] = useState<{
    id: string;
    name: string;
    email?: string;
    role: string;
    createdAt: string;
  } | null>(null);

  const loadStaff = async () => {
    try {
      setIsLoading(true);
      setLoadError('');
      const response = await adminAPI.getStaff();
      if (!Array.isArray(response.staff)) throw new Error('The server returned an invalid staff directory');
      setStaff(response.staff);
      setRoleSelections(Object.fromEntries(response.staff.map(member => [member.id, member.staffRole])));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load the staff directory';
      setLoadError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadStaff();
  }, []);

  const departments = useMemo(
    () => Array.from(new Set(STAFF_ROLES.map(role => STAFF_ROLE_DETAILS[role].department))),
    [],
  );

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staff.filter(member => {
      if (departmentFilter !== 'all' && STAFF_ROLE_DETAILS[member.staffRole].department !== departmentFilter) {
        return false;
      }
      if (statusFilter === 'pending' && !member.setupPending) return false;
      if (statusFilter === 'active' && member.setupPending) return false;
      if (statusFilter === 'mfa_missing' && member.mfaEnrolled) return false;
      if (statusFilter === 'on_leave' && !isCurrentlyOnLeave(member)) return false;
      if (!q) return true;
      return (
        (member.name || '').toLowerCase().includes(q) ||
        (member.email || '').toLowerCase().includes(q) ||
        ROLE_LABELS[member.staffRole].toLowerCase().includes(q)
      );
    });
  }, [staff, searchQuery, departmentFilter, statusFilter]);

  const stats = useMemo(() => ({
    total: staff.length,
    pending: staff.filter(m => m.setupPending).length,
    mfaEnrolled: staff.filter(m => m.mfaEnrolled).length,
    onLeave: staff.filter(m => isCurrentlyOnLeave(m)).length,
  }), [staff]);

  const grantAccess = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !email.trim() || !isStaffRole(newRole)) return;
    if (deliveryMode === 'password' && initialPassword.length < 8) return;
    try {
      setGrantFeedback(null);
      setIsSaving(true);
      const result = await adminAPI.grantStaffAccess(
        email.trim(),
        newRole,
        name.trim(),
        deliveryMode,
        deliveryMode === 'password' ? initialPassword : undefined,
      );
      const message = result.message || (
        result.passwordSet
          ? `Password set for ${email.trim()}; no email was sent.`
          : result.invitationSent
            ? `Invitation email sent to ${email.trim()}.`
            : `Staff access granted to ${email.trim()}.`
      );
      setGrantFeedback({ type: 'success', message });
      toast.success(message);
      setName('');
      setEmail('');
      setNewRole('');
      setDeliveryMode('invite');
      setInitialPassword('');
      await loadStaff();
    } catch (error) {
      setGrantFeedback({ type: 'error', message: error instanceof Error ? error.message : 'Could not grant staff access' });
    } finally {
      setIsSaving(false);
    }
  };

  const saveRole = async (member: AdminStaffMember) => {
    const nextRole = roleSelections[member.id];
    if (!isStaffRole(nextRole) || nextRole === member.staffRole) return;
    try {
      setIsSaving(true);
      await adminAPI.updateStaffRole(member.id, nextRole);
      toast.success(`${member.name || member.email || 'Staff member'} access updated`);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update staff access');
    } finally {
      setIsSaving(false);
    }
  };

  const revokeAccess = async () => {
    if (!revokeTarget) return;
    try {
      setIsSaving(true);
      await adminAPI.revokeStaffAccess(revokeTarget.id);
      toast.success(`Staff access removed from ${revokeTarget.name || revokeTarget.email || 'account'}`);
      setRevokeTarget(null);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not revoke staff access');
    } finally {
      setIsSaving(false);
    }
  };

  const saveModerationScope = async () => {
    if (!scopeTarget) return;
    try {
      setIsSaving(true);
      await adminAPI.updateStaffModerationScope(scopeTarget.id, scopeSelection);
      toast.success(`Moderation scope updated for ${scopeTarget.name || 'staff member'}`);
      setScopeTarget(null);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update moderation scope');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmForceLogout = async () => {
    if (!forceLogoutTarget) return;
    try {
      setIsSaving(true);
      await adminAPI.forceLogoutStaff(forceLogoutTarget.id);
      toast.success(`Active sessions revoked for ${forceLogoutTarget.name || 'staff member'}`);
      setForceLogoutTarget(null);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not revoke sessions');
    } finally {
      setIsSaving(false);
    }
  };

  const updateTier = async (member: AdminStaffMember, tier: 1 | 2 | 3) => {
    try {
      setIsSaving(true);
      await adminCollabAPI.updateStaffTier(member.id, { staffTier: tier });
      toast.success(`${member.name || 'Staff member'} set to Tier ${tier}`);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update staff tier');
    } finally {
      setIsSaving(false);
    }
  };

  const openScheduleEditor = (member: AdminStaffMember) => {
    setScheduleTarget(member);
    setLeaveStart(member.leaveStart ? member.leaveStart.slice(0, 10) : '');
    setLeaveEnd(member.leaveEnd ? member.leaveEnd.slice(0, 10) : '');
    setBackupStaffId(member.backupStaffId || '');
    setShiftNote(member.shiftNote || '');
    setMfaEnrolled(Boolean(member.mfaEnrolled));
  };

  const saveSchedule = async () => {
    if (!scheduleTarget) return;
    try {
      setIsSaving(true);
      await adminCollabAPI.updateStaffSchedule(scheduleTarget.id, {
        leaveStart: leaveStart ? new Date(`${leaveStart}T00:00:00Z`).toISOString() : '',
        leaveEnd: leaveEnd ? new Date(`${leaveEnd}T23:59:59Z`).toISOString() : '',
        backupStaffId: backupStaffId || '',
        shiftNote,
        mfaEnrolled,
      });
      toast.success(`Schedule & MFA updated for ${scheduleTarget.name || 'staff member'}`);
      setScheduleTarget(null);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update schedule');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResendInvite = async (member: AdminStaffMember) => {
    try {
      setIsSaving(true);
      const res = await adminCollabAPI.resendStaffInvite(member.id);
      toast.success(res.message || 'Invite refreshed');
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not resend invite');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelInvite = async (member: AdminStaffMember) => {
    try {
      setIsSaving(true);
      await adminCollabAPI.cancelStaffInvite(member.id);
      toast.success(`Pending invite cancelled for ${member.email || member.name}`);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not cancel invite');
    } finally {
      setIsSaving(false);
    }
  };

  const openSessionsDialog = async (member: AdminStaffMember) => {
    setSessionTarget(member);
    setSessionInfo(null);
    setSessionLoading(true);
    try {
      const res = await adminCollabAPI.getStaffSessions(member.id);
      if (res.success && res.sessionInfo) setSessionInfo(res.sessionInfo);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load session details');
    } finally {
      setSessionLoading(false);
    }
  };

  const openOffboarding = async (member: AdminStaffMember) => {
    setOffboardTarget(member);
    setOffboardPreview(null);
    setOffboardAssignee('');
    setOffboardLoading(true);
    try {
      const res = await adminCollabAPI.getOffboardingPreview(member.id);
      if (res.success && res.preview) setOffboardPreview(res.preview);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load active workload');
    } finally {
      setOffboardLoading(false);
    }
  };

  const executeOffboarding = async () => {
    if (!offboardTarget) return;
    try {
      setIsSaving(true);
      const res = await adminCollabAPI.executeOffboarding(offboardTarget.id, {
        ...(offboardAssignee ? { reassignToUserId: offboardAssignee } : {}),
        revokeSessions: true,
      });
      if (res.success) toast.success(`Reassigned workload and revoked sessions for ${offboardTarget.name || 'staff member'}`);
      setOffboardTarget(null);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not complete offboarding');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminPage
      eyebrow="Administration"
      title="Staff & access"
      description={canManageStaff
        ? 'Manage staff roles, authority tiers, MFA compliance, leave coverage, pending invites, and active sessions.'
        : 'Read-only directory of non-superadmin staff accounts and role permissions.'}
      actions={(
        <Button type="button" variant="outline" size="sm" onClick={() => void loadStaff()} disabled={isLoading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#DCE4EC] bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">Active staff</p>
          <p className="mt-1 text-2xl font-bold text-[#1E293B] tabular-nums">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-[#DCE4EC] bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">MFA enrolled</p>
          <p className="mt-1 text-2xl font-bold text-[#1F5C55] tabular-nums">
            {stats.mfaEnrolled}/{stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE4EC] bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">Pending invites</p>
          <p className="mt-1 text-2xl font-bold text-[#9A3412] tabular-nums">{stats.pending}</p>
        </div>
        <div className="rounded-xl border border-[#DCE4EC] bg-white px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E6D7E]">On scheduled leave</p>
          <p className="mt-1 text-2xl font-bold text-[#334155] tabular-nums">{stats.onLeave}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#DCE4EC]">
        {([
          { id: 'directory', label: 'Staff directory' },
          { id: 'matrix', label: 'Role guide & permission matrix' },
          ...(canManageStaff ? [{ id: 'invite', label: 'Invite or add staff' }] : []),
        ] as Array<{ id: TeamTab; label: string }>).map(tab => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === tab.id
                ? 'border-[#2F756D] text-[#1F5C55]'
                : 'border-transparent text-[#526273] hover:text-[#1E293B]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'matrix' && <AdminPermissionMatrix />}

      {activeTab === 'invite' && canManageStaff && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.7fr)]">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><UserPlus size={17} /> Invite or add staff</CardTitle>
              <p className="text-xs leading-relaxed text-[#526273]">
                Invite a teammate by email, create an account with an initial password, or grant staff access to an existing Buzzer user.
              </p>
            </CardHeader>
            <CardContent>
              <form className="space-y-3" onSubmit={event => void grantAccess(event)}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Full name</span>
                    <Input autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={e => { setName(e.target.value); setGrantFeedback(null); }} placeholder="Teammate name" />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Account email</span>
                    <Input type="email" autoComplete="email" required value={email} onChange={e => { setEmail(e.target.value); setGrantFeedback(null); }} placeholder="name@company.com" />
                  </label>
                </div>
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Role and department</span>
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={newRole}
                    required
                    onChange={e => { setNewRole(isStaffRole(e.target.value) ? e.target.value : ''); setGrantFeedback(null); }}
                  >
                    <option value="">Choose a role</option>
                    {STAFF_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]} · {STAFF_ROLE_DETAILS[role].department}</option>)}
                  </select>
                </label>
                {newRole && isStaffRole(newRole) && (
                  <p className="rounded-md bg-[#F3F6F7] p-3 text-xs leading-relaxed text-[#526273]">
                    {STAFF_ROLE_DETAILS[newRole].responsibility}
                  </p>
                )}
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Account setup</span>
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={deliveryMode}
                    onChange={e => {
                      const mode = e.target.value === 'password' ? 'password' : 'invite';
                      setDeliveryMode(mode);
                      if (mode === 'invite') setInitialPassword('');
                      setGrantFeedback(null);
                    }}
                  >
                    <option value="invite">Send an invitation email</option>
                    <option value="password">Set password directly (no email)</option>
                  </select>
                </label>
                {deliveryMode === 'password' && (
                  <label className="block space-y-1.5 text-sm font-medium">
                    <span>Initial password</span>
                    <Input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={initialPassword} onChange={e => { setInitialPassword(e.target.value); setGrantFeedback(null); }} placeholder="At least 8 characters" />
                  </label>
                )}
                {grantFeedback && (
                  <p className={`rounded-md border p-3 text-sm ${grantFeedback.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-800'}`} role={grantFeedback.type === 'error' ? 'alert' : 'status'}>
                    {grantFeedback.message}
                  </p>
                )}
                <Button type="submit" disabled={isSaving || !name.trim() || !email.trim() || !isStaffRole(newRole) || (deliveryMode === 'password' && initialPassword.length < 8)}>
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  {isSaving ? 'Saving…' : deliveryMode === 'password' ? 'Set password without email' : 'Invite or grant staff access'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Access & governance protocols</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-[#526273]">
              <p><strong>Least privilege:</strong> choose the narrowest role required; inspect the Role Guide tab for exact permissions.</p>
              <p><strong>MFA compliance:</strong> track enrollment per staff member and enforce MFA on privileged roles in System Configuration.</p>
              <p><strong>Leave delegation:</strong> set scheduled leave dates and a backup colleague before time off to prevent SLA drops.</p>
              <p><strong>Safe offboarding:</strong> reassign tickets, disputes, listings, CRM tasks, and pending handovers before revoking access.</p>
              <p><strong>Separation of duties:</strong> staff cannot modify their own role or tier, and cross-department Tier-2 takeovers are blocked.</p>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'directory' && (
        <Card>
          <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-base">Current staff ({filteredStaff.length})</CardTitle>
              <p className="mt-0.5 text-xs text-[#526273]">
                {canManageStaff ? 'All role, tier, schedule, MFA, and session changes are recorded in the audit log.' : 'Read-only directory view.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5E6D7E]" />
                <Input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search name or email…" className="h-9 pl-8 text-xs" />
              </div>
              <select aria-label="Filter by department" value={departmentFilter} onChange={e => setDepartmentFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2.5 text-xs">
                <option value="all">All departments</option>
                {departments.map(dept => <option key={dept} value={dept}>{dept}</option>)}
              </select>
              <select aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value as typeof statusFilter)} className="h-9 rounded-md border border-input bg-background px-2.5 text-xs">
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending invite</option>
                <option value="mfa_missing">MFA missing</option>
                <option value="on_leave">On leave</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            {loadError ? (
              <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p>{loadError}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void loadStaff()}>Try again</Button>
              </div>
            ) : isLoading ? (
              <AdminTableSkeleton rows={6} cols={canManageStaff ? 4 : 3} />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff member</TableHead>
                      <TableHead>Department & coverage</TableHead>
                      <TableHead>Access level</TableHead>
                      {canManageStaff && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStaff.length ? filteredStaff.map(member => {
                      const isSelf = member.id === currentUser?.id;
                      const selectedRole = roleSelections[member.id] ?? member.staffRole;
                      const onLeave = isCurrentlyOnLeave(member);
                      const backupName = member.backupStaffId ? staff.find(s => s.id === member.backupStaffId)?.name : undefined;
                      return (
                        <TableRow key={member.id}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                type="button"
                                variant="link"
                                className="h-auto p-0 font-medium text-[#1F5C55]"
                                onClick={() => navigate(`/admin/accounts/${encodeURIComponent(member.id)}?tab=team`)}
                              >
                                {member.name || 'Staff member'} <ExternalLink className="ml-1 h-3 w-3" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                title="Open CRM profile"
                                onClick={() => setProfileAccount({ id: member.id, name: member.name || 'Staff member', email: member.email, role: 'admin', createdAt: member.createdAt })}
                              >
                                <UserRound className="h-3.5 w-3.5" />
                              </Button>
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  member.availabilityStatus === 'busy'
                                    ? 'bg-rose-500'
                                    : member.availabilityStatus === 'away'
                                      ? 'bg-amber-400'
                                      : member.availabilityStatus === 'off_shift'
                                        ? 'bg-slate-400'
                                        : 'bg-emerald-500'
                                }`}
                                title={`Status: ${member.availabilityStatus ?? 'online'}`}
                              />
                              <Badge variant="outline" className="text-[11px]">
                                T{member.staffTier ?? 1} · {member.openWorkload ?? 0} open
                              </Badge>
                              {member.mfaEnrolled ? (
                                <Badge className="bg-[#E3F2EF] text-[11px] text-[#1F5C55] hover:bg-[#E3F2EF]">MFA</Badge>
                              ) : (
                                <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[11px] text-amber-800">No MFA</Badge>
                              )}
                              {member.setupPending && (
                                <Badge variant="outline" className="border-orange-300 bg-orange-50 text-[11px] text-orange-800">
                                  Pending invite
                                </Badge>
                              )}
                              {onLeave && (
                                <Badge variant="outline" className="border-slate-300 bg-slate-100 text-[11px] text-slate-700">
                                  On leave
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-[#526273]">{member.email || 'Email unavailable'}</div>
                            {member.inviteExpiresAt && member.setupPending && (
                              <div className="mt-0.5 text-[11px] text-[#9A3412]">
                                Invite expires {new Date(member.inviteExpiresAt).toLocaleString()}
                              </div>
                            )}
                            {Array.isArray(member.moderationVerticals) && member.moderationVerticals.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {member.moderationVerticals.map(v => (
                                  <Badge key={v} variant="outline" className="text-[11px]">{v}</Badge>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="min-w-44 text-xs text-[#334155]">
                            <div>{STAFF_ROLE_DETAILS[member.staffRole].department}</div>
                            {member.shiftNote && <div className="mt-0.5 text-[11px] text-[#526273]">{member.shiftNote}</div>}
                            {(member.leaveStart || member.leaveEnd) && (
                              <div className="mt-0.5 text-[11px] text-[#5E6D7E]">
                                Leave: {member.leaveStart?.slice(0, 10) || '—'} → {member.leaveEnd?.slice(0, 10) || '—'}
                                {backupName ? ` · Backup: ${backupName}` : ''}
                              </div>
                            )}
                            {member.sessionsRevokedAt && (
                              <div className="mt-0.5 text-[11px] text-[#5E6D7E]">
                                Revoked {new Date(member.sessionsRevokedAt).toLocaleDateString()}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {canManageStaff ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <select
                                  aria-label={`Access level for ${member.name || member.id}`}
                                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                                  value={selectedRole}
                                  disabled={isSelf || isSaving}
                                  onChange={e => { if (isStaffRole(e.target.value)) setRoleSelections(prev => ({ ...prev, [member.id]: e.target.value as StaffRole })); }}
                                >
                                  {STAFF_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                                </select>
                                {member.staffRole !== 'superadmin' && (
                                  <select
                                    aria-label={`Authority tier for ${member.name || member.id}`}
                                    className="h-8 rounded-md border border-input bg-background px-1.5 text-xs"
                                    value={String(member.staffTier ?? 1)}
                                    disabled={isSaving}
                                    onChange={e => void updateTier(member, Number(e.target.value) as 1 | 2 | 3)}
                                  >
                                    <option value="1">Tier 1</option>
                                    <option value="2">Tier 2</option>
                                    <option value="3">Tier 3</option>
                                  </select>
                                )}
                              </div>
                            ) : <Badge variant="secondary">{ROLE_LABELS[member.staffRole]} · T{member.staffTier ?? 1}</Badge>}
                          </TableCell>
                          {canManageStaff && (
                            <TableCell className="text-right">
                              <div className="flex flex-wrap items-center justify-end gap-0.5">
                                {selectedRole !== member.staffRole && (
                                  <Button type="button" size="sm" variant="outline" className="h-8 text-xs" disabled={isSelf || isSaving} onClick={() => void saveRole(member)}>
                                    Save
                                  </Button>
                                )}
                                {member.setupPending && (
                                  <>
                                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSaving} onClick={() => void handleResendInvite(member)} title="Resend invite">
                                      <MailCheck className="h-4 w-4 text-[#2F756D]" />
                                    </Button>
                                    <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSaving} onClick={() => void handleCancelInvite(member)} title="Cancel pending invite">
                                      <XCircle className="h-4 w-4 text-rose-600" />
                                    </Button>
                                  </>
                                )}
                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSaving} onClick={() => openScheduleEditor(member)} title="Shift, leave delegation & MFA">
                                  <CalendarClock className="h-4 w-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSaving} onClick={() => void openSessionsDialog(member)} title="Sessions & recent activity">
                                  <Activity className="h-4 w-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSaving} onClick={() => { setScopeTarget(member); setScopeSelection(Array.isArray(member.moderationVerticals) ? [...member.moderationVerticals] : []); }} title="Moderation vertical scope">
                                  <SlidersHorizontal className="h-4 w-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSelf || isSaving} onClick={() => setForceLogoutTarget(member)} title="Force logout active sessions">
                                  <LogOut className="h-4 w-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={isSelf || isSaving} onClick={() => void openOffboarding(member)} title="Offboard & reassign workload">
                                  <UserMinus className="h-4 w-4 text-amber-700" />
                                </Button>
                                <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-[11px] text-rose-700" disabled={isSelf || isSaving} onClick={() => setRevokeTarget(member)}>
                                  Revoke
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    }) : (
                      <TableRow>
                        <TableCell colSpan={canManageStaff ? 4 : 3} className="py-10 text-center text-xs text-[#526273]">
                          No staff accounts match your filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <AdminCrmAccountDialog
        account={profileAccount}
        open={Boolean(profileAccount)}
        includePii={isStaffRole(currentUser?.staffRole) ? hasAdminPermission(currentUser.staffRole, 'users:pii') : false}
        canManageCrm={canManageStaff}
        onOpenChange={open => { if (!open) setProfileAccount(null); }}
      />

      {/* Schedule, leave delegation & MFA dialog */}
      <Dialog open={Boolean(scheduleTarget)} onOpenChange={open => { if (!open) setScheduleTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule, leave & MFA — {scheduleTarget?.name}</DialogTitle>
            <DialogDescription>Configure shift notes, scheduled leave coverage, backup assignee, and MFA enrollment status.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-medium">
                <span>Leave start</span>
                <Input type="date" value={leaveStart} onChange={e => setLeaveStart(e.target.value)} />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Leave end</span>
                <Input type="date" value={leaveEnd} onChange={e => setLeaveEnd(e.target.value)} />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium">
              <span>Backup assignee during leave</span>
              <select value={backupStaffId} onChange={e => setBackupStaffId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                <option value="">None assigned</option>
                {staff.filter(s => s.id !== scheduleTarget?.id).map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({ROLE_LABELS[s.staffRole]})</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Shift note</span>
              <Input value={shiftNote} onChange={e => setShiftNote(e.target.value)} placeholder="e.g., Mon–Fri 08:00–16:00 UTC" />
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8EE] px-3 py-2 text-xs">
              <input type="checkbox" checked={mfaEnrolled} onChange={e => setMfaEnrolled(e.target.checked)} className="accent-[#2F756D]" />
              <span>MFA / 2FA enrolled and verified</span>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setScheduleTarget(null)} disabled={isSaving}>Cancel</Button>
            <Button type="button" onClick={() => void saveSchedule()} disabled={isSaving}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sessions & recent activity dialog */}
      <Dialog open={Boolean(sessionTarget)} onOpenChange={open => { if (!open) setSessionTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sessions & activity — {sessionTarget?.name}</DialogTitle>
            <DialogDescription>Session status, MFA verification, and latest audited actions.</DialogDescription>
          </DialogHeader>
          {sessionLoading ? (
            <p className="py-4 text-xs text-[#526273]">Loading session details…</p>
          ) : sessionInfo ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border p-2.5">
                  <p className="text-[11px] text-[#5E6D7E]">MFA Status</p>
                  <p className="mt-0.5 font-semibold text-[#1E293B]">{sessionInfo.mfaEnrolled ? 'Enrolled' : 'Not enrolled'}</p>
                </div>
                <div className="rounded-lg border p-2.5">
                  <p className="text-[11px] text-[#5E6D7E]">Availability</p>
                  <p className="mt-0.5 font-semibold capitalize text-[#1E293B]">{sessionInfo.availabilityStatus.replace('_', ' ')}</p>
                </div>
                <div className="col-span-2 rounded-lg border p-2.5">
                  <p className="text-[11px] text-[#5E6D7E]">Sessions last revoked</p>
                  <p className="mt-0.5 font-semibold text-[#1E293B]">
                    {sessionInfo.sessionsRevokedAt ? new Date(sessionInfo.sessionsRevokedAt).toLocaleString() : 'Never'}
                  </p>
                </div>
              </div>
              <div>
                <p className="mb-1.5 font-semibold text-[#334155]">Recent audited actions</p>
                {sessionInfo.recentActivity.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-3 text-[#526273]">No recent actions recorded.</p>
                ) : (
                  <div className="max-h-48 divide-y rounded-lg border overflow-y-auto">
                    {sessionInfo.recentActivity.map(act => (
                      <div key={act.id} className="flex items-center justify-between px-3 py-2">
                        <span className="font-medium text-[#1E293B]">{act.action.replace(/_/g, ' ')}</span>
                        <span className="text-[11px] text-[#5E6D7E] tabular-nums">{new Date(act.timestamp).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSessionTarget(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canManageStaff && (
        <Dialog open={!!scopeTarget} onOpenChange={open => { if (!open) setScopeTarget(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Moderation vertical scope</DialogTitle>
              <DialogDescription>Limit {scopeTarget?.name || 'this staff member'} to specific verticals. Leave all unchecked to allow all.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-2 py-2">
              {MODERATION_VERTICALS.map(vertical => {
                const checked = scopeSelection.includes(vertical.id);
                return (
                  <label key={vertical.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${checked ? 'border-[#2F756D] bg-[#EAF4F2] text-[#1F5C55]' : 'border-[#E2E8EE] bg-white text-[#526273]'}`}>
                    <input type="checkbox" checked={checked} onChange={() => setScopeSelection(prev => prev.includes(vertical.id) ? prev.filter(i => i !== vertical.id) : [...prev, vertical.id])} className="accent-[#2F756D]" />
                    <span>{vertical.label}</span>
                  </label>
                );
              })}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setScopeTarget(null)} disabled={isSaving}>Cancel</Button>
              <Button type="button" onClick={() => void saveModerationScope()} disabled={isSaving}>Save scope</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {canManageStaff && (
        <AlertDialog open={!!forceLogoutTarget} onOpenChange={open => { if (!open) setForceLogoutTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Force logout active sessions?</AlertDialogTitle>
              <AlertDialogDescription>All active sessions for {forceLogoutTarget?.name || forceLogoutTarget?.email} will be revoked.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={isSaving} onClick={e => { e.preventDefault(); void confirmForceLogout(); }}>Force logout</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {canManageStaff && (
        <AlertDialog open={!!revokeTarget} onOpenChange={open => { if (!open) setRevokeTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke staff access?</AlertDialogTitle>
              <AlertDialogDescription>{revokeTarget?.name || revokeTarget?.email} will lose staff privileges and return to a standard account.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={isSaving} onClick={e => { e.preventDefault(); void revokeAccess(); }}>Revoke access</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      {canManageStaff && (
        <Dialog open={Boolean(offboardTarget)} onOpenChange={open => { if (!open) setOffboardTarget(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Safe offboarding: {offboardTarget?.name}</DialogTitle>
              <DialogDescription>Transfer open workload before revoking access.</DialogDescription>
            </DialogHeader>
            {offboardLoading ? (
              <p className="py-4 text-sm text-[#526273]">Scanning active workload…</p>
            ) : offboardPreview ? (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded border p-2"><strong>{offboardPreview.openTickets.length}</strong> open tickets</div>
                  <div className="rounded border p-2"><strong>{offboardPreview.openDisputes.length}</strong> open disputes</div>
                  <div className="rounded border p-2"><strong>{offboardPreview.claimedListings.length}</strong> claimed listings</div>
                  <div className="rounded border p-2"><strong>{offboardPreview.openCrmTasks.length}</strong> CRM tasks</div>
                  <div className="rounded border p-2"><strong>{offboardPreview.pendingHandovers.length}</strong> handovers</div>
                </div>
                <label className="block space-y-1 font-medium">
                  <span>Reassign all open items to:</span>
                  <select value={offboardAssignee} onChange={e => setOffboardAssignee(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                    <option value="">Return to shared unassigned queue</option>
                    {staff.filter(s => s.id !== offboardTarget?.id).map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({ROLE_LABELS[s.staffRole]} · {s.openWorkload ?? 0} open)</option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOffboardTarget(null)} disabled={isSaving}>Cancel</Button>
              <Button type="button" className="bg-[#2F756D] text-white hover:bg-[#1F5C55]" onClick={() => void executeOffboarding()} disabled={isSaving || offboardLoading}>
                Reassign &amp; Revoke Sessions
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </AdminPage>
  );
};

export default AdminTeam;
