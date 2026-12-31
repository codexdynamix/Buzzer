import React, { useEffect, useState } from 'react';
import { Building2, ExternalLink, LogOut, RefreshCw, ShieldCheck, SlidersHorizontal, UserMinus, UserPlus, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { hasAdminPermission, STAFF_ROLE_DETAILS, STAFF_ROLES, isStaffRole, type StaffRole } from '@/config/adminAccess';
import { useAuth } from '@/context/AuthContext';
import { adminAPI } from '@/services/apiService';
import type { AdminStaffMember } from '@/types/adminTypes';
import { AdminPage } from './AdminPage';
import AdminCrmAccountDialog from './AdminCrmAccountDialog';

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

const AdminTeam: React.FC<{ canManageStaff: boolean }> = ({ canManageStaff }) => {
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [staff, setStaff] = useState<AdminStaffMember[]>([]);
  const [roleSelections, setRoleSelections] = useState<Record<string, StaffRole>>({});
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
      console.error('Failed to load staff directory:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadStaff();
  }, []);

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
          : `Staff access granted to ${email.trim()}. They can sign in with their existing Buzzer account.`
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
      const message = error instanceof Error ? error.message : 'Could not grant staff access';
      setGrantFeedback({ type: 'error', message });
      console.error('Failed to grant staff access:', error);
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
      const message = error instanceof Error ? error.message : 'Could not update staff access';
      toast.error(message);
      console.error('Failed to update staff access:', error);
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
      const message = error instanceof Error ? error.message : 'Could not revoke staff access';
      toast.error(message);
      console.error('Failed to revoke staff access:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const openScopeEditor = (member: AdminStaffMember) => {
    setScopeTarget(member);
    setScopeSelection(Array.isArray(member.moderationVerticals) ? [...member.moderationVerticals] : []);
  };

  const saveModerationScope = async () => {
    if (!scopeTarget) return;
    try {
      setIsSaving(true);
      await adminAPI.updateStaffModerationScope(scopeTarget.id, scopeSelection);
      toast.success(`Moderation vertical scope updated for ${scopeTarget.name || scopeTarget.email || 'staff member'}`);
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
      toast.success(`Active sessions revoked for ${forceLogoutTarget.name || forceLogoutTarget.email || 'staff member'}`);
      setForceLogoutTarget(null);
      await loadStaff();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not revoke sessions');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AdminPage
      eyebrow="Administration"
      title="Staff & access"
      description={canManageStaff
        ? 'Assign each teammate a role with a defined department and minimum permissions. Department membership follows the staff role.'
        : 'Read-only visibility into non-superadmin staff accounts. Staff access is managed by superadmins.'}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {STAFF_ROLES.map(role => (
          <Card key={role}>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2 text-[#34776F]">
                <Building2 size={16} aria-hidden="true" />
                <CardTitle className="text-sm">{STAFF_ROLE_DETAILS[role].department}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <Badge variant="secondary">{ROLE_LABELS[role]}</Badge>
              <p className="mt-3 text-xs leading-relaxed text-[#778596]">{STAFF_ROLE_DETAILS[role].responsibility}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,0.8fr)]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Current staff</CardTitle>
              <p className="mt-1 text-xs text-[#778596]">
                {canManageStaff ? 'Access changes are recorded in the administrator audit log.' : 'Staff access cannot be changed from this view.'}
              </p>
            </div>
            <Button type="button" variant="outline" size="icon" title="Refresh staff" onClick={() => void loadStaff()} disabled={isLoading}>
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </CardHeader>
          <CardContent>
            {loadError ? (
              <div role="alert" className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p>{loadError}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void loadStaff()}>Try again</Button>
              </div>
            ) : isLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Loading staff…</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff member</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Access level</TableHead>
                      {canManageStaff && <TableHead>Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {staff.length ? staff.map(member => {
                      const isSelf = member.id === currentUser?.id;
                      const selectedRole = roleSelections[member.id] ?? member.staffRole;
                      return (
                        <TableRow key={member.id}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="link"
                                className="h-auto p-0 font-medium text-[#286C65]"
                                aria-label={`Open full profile for ${member.name || member.email || 'staff member'}`}
                                onClick={() => navigate(`/admin/accounts/${encodeURIComponent(member.id)}?tab=team`)}
                              >
                                {member.name || 'Staff member'} <ExternalLink className="ml-1 h-3 w-3" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title="Open CRM profile"
                                aria-label={`Open CRM profile for ${member.name || member.email || 'staff member'}`}
                                onClick={() => setProfileAccount({
                                  id: member.id,
                                  name: member.name || 'Staff member',
                                  email: member.email,
                                  role: 'admin',
                                  createdAt: member.createdAt,
                                })}
                              >
                                <UserRound className="h-3.5 w-3.5" />
                              </Button>
                              {member.setupPending && <Badge variant="outline">Awaiting sign-in</Badge>}
                            </div>
                            <div className="text-xs text-muted-foreground">{member.email || 'Email unavailable'}</div>
                            {Array.isArray(member.moderationVerticals) && member.moderationVerticals.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {member.moderationVerticals.map(vertical => (
                                  <Badge key={vertical} variant="outline" className="text-[10px]">
                                    {vertical}
                                  </Badge>
                                ))}
                              </div>
                            )}
                            {member.sessionsRevokedAt && (
                              <div className="mt-1 text-[10px] text-[#778596]">
                                Sessions revoked {new Date(member.sessionsRevokedAt).toLocaleString()}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="min-w-44 text-xs">{STAFF_ROLE_DETAILS[member.staffRole].department}</TableCell>
                          <TableCell>
                            {canManageStaff ? (
                              <select
                                aria-label={`Access level for ${member.name || member.email || member.id}`}
                                className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                                value={selectedRole}
                                disabled={isSelf || isSaving}
                                onChange={event => {
                                  const role = event.target.value;
                                  if (isStaffRole(role)) setRoleSelections(previous => ({ ...previous, [member.id]: role }));
                                }}
                              >
                                {STAFF_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                              </select>
                            ) : <Badge variant="secondary">{ROLE_LABELS[member.staffRole]}</Badge>}
                          </TableCell>
                          {canManageStaff && <TableCell>
                            <div className="flex flex-wrap items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isSelf || isSaving || selectedRole === member.staffRole}
                                onClick={() => void saveRole(member)}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isSaving}
                                onClick={() => openScopeEditor(member)}
                                title="Edit moderation vertical scope"
                                aria-label={`Edit moderation scope for ${member.name || member.email || member.id}`}
                              >
                                <SlidersHorizontal className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isSelf || isSaving}
                                onClick={() => setForceLogoutTarget(member)}
                                title="Force logout active sessions"
                                aria-label={`Force logout ${member.name || member.email || member.id}`}
                              >
                                <LogOut className="h-4 w-4" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isSelf || isSaving}
                                onClick={() => setRevokeTarget(member)}
                                title="Revoke staff access"
                                aria-label={`Revoke staff access for ${member.name || member.email || member.id}`}
                              >
                                <UserMinus className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>}
                        </TableRow>
                      );
                    }) : (
                      <TableRow><TableCell colSpan={canManageStaff ? 4 : 3} className="py-8 text-center">No staff access has been assigned yet.</TableCell></TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {canManageStaff && <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><UserPlus size={17} /> Invite or add staff</CardTitle>
              <p className="text-xs leading-relaxed text-[#778596]">
                Invite a new teammate by email, create an account with a password directly, or grant access to an existing Buzzer account.
              </p>
            </CardHeader>
            <CardContent>
              <form className="space-y-3" onSubmit={event => void grantAccess(event)}>
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Full name</span>
                  <Input autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={event => { setName(event.target.value); setGrantFeedback(null); }} placeholder="Teammate name" />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Account email</span>
                  <Input type="email" autoComplete="email" required value={email} onChange={event => { setEmail(event.target.value); setGrantFeedback(null); }} placeholder="name@company.com" />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  <span>Role and department</span>
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={newRole}
                    required
                    onChange={event => {
                      setNewRole(isStaffRole(event.target.value) ? event.target.value : '');
                      setGrantFeedback(null);
                    }}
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
                    onChange={event => {
                      const mode = event.target.value === 'password' ? 'password' : 'invite';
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
                  <>
                    <label className="block space-y-1.5 text-sm font-medium">
                      <span>Initial password</span>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={72}
                        value={initialPassword}
                        onChange={event => {
                          setInitialPassword(event.target.value);
                          setGrantFeedback(null);
                        }}
                        placeholder="At least 8 characters"
                      />
                    </label>
                    <p className="rounded-md bg-[#FFF8E8] p-3 text-xs leading-relaxed text-[#72561E]">
                      No email will be sent. This creates the account or replaces its existing password. Share the password only through your approved secure channel.
                    </p>
                  </>
                )}
                {grantFeedback && (
                  <p
                    className={`rounded-md border p-3 text-sm ${
                      grantFeedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                    role={grantFeedback.type === 'error' ? 'alert' : 'status'}
                    aria-live={grantFeedback.type === 'error' ? 'assertive' : 'polite'}
                  >
                    {grantFeedback.message}
                  </p>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={
                    isSaving ||
                    !name.trim() ||
                    !email.trim() ||
                    !isStaffRole(newRole) ||
                    (deliveryMode === 'password' && initialPassword.length < 8)
                  }
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  {isSaving
                    ? deliveryMode === 'password' ? 'Setting password…' : 'Sending invitation…'
                    : deliveryMode === 'password' ? 'Set password without email' : 'Invite or grant staff access'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Access protocols</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-[#526273]">
              <p><strong>Individual accounts:</strong> Superadmins may set initial passwords without email; share credentials only through your approved secure channel.</p>
              <p><strong>Least privilege:</strong> select the narrowest role needed. Departments and permissions are role-defined.</p>
              <p><strong>Offboarding:</strong> revoke access promptly when a teammate leaves or changes duties.</p>
              <p><strong>Accountability:</strong> grants, role changes, and revocations are written to the admin audit log.</p>
              <p><strong>Separation of duties:</strong> staff cannot change their own access; only a superadmin can manage the staff directory.</p>
            </CardContent>
          </Card>
        </div>}
      </div>
      <AdminCrmAccountDialog
        account={profileAccount}
        open={Boolean(profileAccount)}
        includePii={isStaffRole(currentUser?.staffRole) ? hasAdminPermission(currentUser.staffRole, 'users:pii') : false}
        canManageCrm={canManageStaff}
        onOpenChange={open => { if (!open) setProfileAccount(null); }}
      />
      {canManageStaff && (
        <Dialog open={!!scopeTarget} onOpenChange={open => { if (!open) setScopeTarget(null); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Moderation vertical scope</DialogTitle>
              <DialogDescription>
                Limit {scopeTarget?.name || scopeTarget?.email || 'this staff member'} to specific listing verticals. Leave all unchecked to allow all verticals.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-2 py-2">
              {MODERATION_VERTICALS.map(vertical => {
                const checked = scopeSelection.includes(vertical.id);
                return (
                  <label
                    key={vertical.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                      checked ? 'border-[#43877F] bg-[#EAF4F2] text-[#246D65]' : 'border-[#E2E8EE] bg-white text-[#526273]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setScopeSelection(prev =>
                          prev.includes(vertical.id)
                            ? prev.filter(item => item !== vertical.id)
                            : [...prev, vertical.id],
                        );
                      }}
                      className="accent-[#43877F]"
                    />
                    <span>{vertical.label}</span>
                  </label>
                );
              })}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setScopeTarget(null)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="button" onClick={() => void saveModerationScope()} disabled={isSaving}>
                Save scope
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {canManageStaff && <AlertDialog open={!!forceLogoutTarget} onOpenChange={open => { if (!open) setForceLogoutTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Force logout active sessions?</AlertDialogTitle>
            <AlertDialogDescription>
              All active sessions for {forceLogoutTarget?.name || forceLogoutTarget?.email || 'this staff member'} will be marked revoked and recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={event => {
                event.preventDefault();
                void confirmForceLogout();
              }}
            >
              Force logout
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
      {canManageStaff && <AlertDialog open={!!revokeTarget} onOpenChange={open => { if (!open) setRevokeTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke staff access?</AlertDialogTitle>
            <AlertDialogDescription>
              {revokeTarget?.name || revokeTarget?.email || 'This account'} will lose staff privileges and return to a standard Buzzer account. This action is recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={event => {
                event.preventDefault();
                void revokeAccess();
              }}
            >
              Revoke access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </AdminPage>
  );
};

export default AdminTeam;
