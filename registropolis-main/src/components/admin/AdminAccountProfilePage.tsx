import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Ban, Building2, Clock3, ExternalLink, LoaderCircle, LogIn, Save, Shield, Store, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { STAFF_ROLES, STAFF_ROLE_DETAILS, isStaffRole, type AccountViewAccessLevel, type StaffRole } from '@/config/adminAccess';
import { useAuth } from '@/context/AuthContext';
import { adminAPI, type AdminAccountProfileData, type AdminAccountProfileUpdate } from '@/services/apiService';
import { userManagementService } from '@/services/admin';
import AdminCrmAccountDialog from './AdminCrmAccountDialog';
import { AdminPage, AdminState } from './AdminPage';

type AccountProfile = AdminAccountProfileData['account'];
type ProfileData = AdminAccountProfileData;

type AccountActivity = { id: string; type: string; timestamp: string; summary: string; status: string };

const PROFILE_FIELDS: Array<keyof AdminAccountProfileUpdate> = [
  'name', 'staffTitle', 'bio', 'location', 'contactPhone', 'profileImageUrl',
  'storeName', 'storeSlug', 'storeTagline', 'storeDescription', 'storeLogoUrl',
  'storeBannerUrl', 'storeWebsite', 'storeContactPhone', 'storeEmail',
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

const formatDate = (value?: string) => {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleString();
};

const AccountProfileField = ({
  label,
  value,
  onChange,
  multiline = false,
  maxLength,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  maxLength: number;
  disabled: boolean;
}) => (
  <label className="block space-y-1.5 text-xs font-medium text-[#526273]">
    <span>{label}</span>
    {multiline ? (
      <Textarea value={value} maxLength={maxLength} disabled={disabled} onChange={event => onChange(event.target.value)} />
    ) : (
      <Input value={value} maxLength={maxLength} disabled={disabled} onChange={event => onChange(event.target.value)} />
    )}
  </label>
);

const AdminAccountProfilePage: React.FC<{
  accountId: string;
  includePii: boolean;
  canEnterCustomerSellerAccounts: boolean;
  canEnterStaffAccounts: boolean;
  canManageUsers: boolean;
  canDeactivateUsers: boolean;
  canManageStaff: boolean;
  canRestrictUsers: boolean;
  canManageCrm: boolean;
}> = ({ accountId, includePii, canEnterCustomerSellerAccounts, canEnterStaffAccounts, canManageUsers, canDeactivateUsers, canManageStaff, canRestrictUsers, canManageCrm }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user: currentUser, startAccountView, isAccountView } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [draft, setDraft] = useState<AdminAccountProfileUpdate>({});
  const [activity, setActivity] = useState<AccountActivity[]>([]);
  const [staffRoleDraft, setStaffRoleDraft] = useState<StaffRole | ''>('');
  const [accountViewAccessDraft, setAccountViewAccessDraft] = useState<AccountViewAccessLevel>('none');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isStartingAccountView, setIsStartingAccountView] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [showCrm, setShowCrm] = useState(false);
  const [showAccountViewDialog, setShowAccountViewDialog] = useState(false);
  const [accountViewReason, setAccountViewReason] = useState('');
  const [confirmStatusChange, setConfirmStatusChange] = useState(false);
  const [confirmStaffRevoke, setConfirmStaffRevoke] = useState(false);
  const isReadOnlyStaffAccount = currentUser?.staffRole === 'it' && data?.accountType === 'staff';
  const canEditAccount = canManageUsers && !isReadOnlyStaffAccount;
  const canDeactivateAccount = canDeactivateUsers && !isReadOnlyStaffAccount;
  const canManageCrmForAccount = canManageCrm && !isReadOnlyStaffAccount;

  const loadProfile = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const [profile, historyResponse] = await Promise.all([
        adminAPI.getAccountProfile(accountId, includePii),
        adminAPI.getUserTimeline(accountId),
      ]);
      setData(profile);
      setDraft(Object.fromEntries(PROFILE_FIELDS.map(field => [
        field,
        String(profile.account[field as keyof AccountProfile] ?? ''),
      ])) as AdminAccountProfileUpdate);
      setStaffRoleDraft(isStaffRole(profile.account.staffRole) ? profile.account.staffRole : '');
      setAccountViewAccessDraft(profile.account.accountViewAccess === 'customers-sellers' ? 'customers-sellers' : 'none');
      setActivity((historyResponse.timeline ?? []) as AccountActivity[]);
    } catch (error) {
      console.error('Could not load full account profile:', error);
      const message = error instanceof Error ? error.message : 'Could not load account profile';
      setLoadError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [accountId, includePii]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const isDirty = useMemo(() => {
    if (!data) return false;
    return PROFILE_FIELDS.some(field =>
      (draft[field] ?? '') !== String(data.account[field as keyof AccountProfile] ?? ''),
    );
  }, [data, draft]);

  const updateDraft = (field: keyof AdminAccountProfileUpdate, value: string) => {
    setDraft(previous => ({ ...previous, [field]: value }));
  };

  const saveProfile = async () => {
    if (!data || !canEditAccount || !isDirty) return;
    const updates = Object.fromEntries(PROFILE_FIELDS
      .filter(field => (draft[field] ?? '') !== String(data.account[field as keyof AccountProfile] ?? ''))
      .map(field => [field, draft[field] ?? ''])) as AdminAccountProfileUpdate;
    try {
      setIsSaving(true);
      await adminAPI.updateAccountProfile(accountId, updates);
      toast.success('Account profile updated');
      await loadProfile();
    } catch (error) {
      console.error('Could not update account profile:', error);
      toast.error(error instanceof Error ? error.message : 'Could not update account profile');
    } finally {
      setIsSaving(false);
    }
  };

  const [confirmPauseSelling, setConfirmPauseSelling] = useState(false);

  const applySellerMode = async (enabled: boolean) => {
    try {
      setIsSaving(true);
      await adminAPI.updateSellerMode(accountId, enabled);
      toast.success(enabled ? 'Seller mode enabled' : 'Seller mode paused');
      await loadProfile();
    } catch (error) {
      console.error('Could not update seller mode:', error);
      toast.error(error instanceof Error ? error.message : 'Could not update seller mode');
    } finally {
      setIsSaving(false);
    }
  };

  const changeSellerMode = async () => {
    if (!data || !canManageUsers || (data.account.role !== 'user' && data.account.role !== 'seller')) return;
    const enabled = data.account.sellerModeEnabled !== true;
    if (!enabled) {
      setConfirmPauseSelling(true);
      return;
    }
    await applySellerMode(enabled);
  };

  const changeAccountStatus = async () => {
    if (!data || !canDeactivateAccount) return;
    try {
      setIsSaving(true);
      if (data.account.deletedAt) {
        await userManagementService.restoreUser(accountId);
        toast.success('Account restored');
      } else {
        await userManagementService.deactivateUser(accountId);
        toast.success('Account deactivated');
      }
      setConfirmStatusChange(false);
      await loadProfile();
    } catch (error) {
      console.error('Could not change account status:', error);
      toast.error(error instanceof Error ? error.message : 'Could not change account status');
    } finally {
      setIsSaving(false);
    }
  };

  const saveStaffRole = async () => {
    if (!data || !canManageStaff || data.account.id === currentUser?.id || !staffRoleDraft) return;
    try {
      setIsSaving(true);
      await adminAPI.updateStaffRole(accountId, staffRoleDraft);
      toast.success('Staff access updated');
      await loadProfile();
    } catch (error) {
      console.error('Could not update staff role:', error);
      toast.error(error instanceof Error ? error.message : 'Could not update staff role');
    } finally {
      setIsSaving(false);
    }
  };

  const revokeStaffRole = async () => {
    if (!data || !canManageStaff || data.account.id === currentUser?.id) return;
    try {
      setIsSaving(true);
      await adminAPI.revokeStaffAccess(accountId);
      toast.success('Staff access revoked');
      await loadProfile();
    } catch (error) {
      console.error('Could not revoke staff access:', error);
      toast.error(error instanceof Error ? error.message : 'Could not revoke staff access');
    } finally {
      setIsSaving(false);
    }
  };

  const saveAccountViewAccess = async () => {
    if (!data || !canManageStaff || data.accountType !== 'staff') return;
    try {
      setIsSaving(true);
      await adminAPI.updateAccountViewAccess(accountId, accountViewAccessDraft);
      toast.success('Staff account-view access updated');
      await loadProfile();
    } catch (error) {
      console.error('Could not update staff account-view access:', error);
      toast.error(error instanceof Error ? error.message : 'Could not update staff account-view access');
    } finally {
      setIsSaving(false);
    }
  };

  const beginAccountView = async () => {
    if (accountViewReason.trim().length < 10) {
      toast.error('Enter a reason with at least 10 characters');
      return;
    }
    try {
      setIsStartingAccountView(true);
      await startAccountView(
        accountId,
        accountViewReason,
        `${location.pathname}${location.search}${location.hash}`,
      );
      setShowAccountViewDialog(false);
      navigate('/', { replace: true });
    } catch (error) {
      console.error('Could not open account view:', error);
      toast.error(error instanceof Error ? error.message : 'Could not open account view');
    } finally {
      setIsStartingAccountView(false);
    }
  };

  if (isLoading) {
    return <AdminPage eyebrow="People & access" title="Account profile"><div className="flex min-h-64 items-center justify-center gap-2 text-sm text-[#526273]"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading full account profile…</div></AdminPage>;
  }
  if (loadError || !data) {
    return (
      <AdminPage eyebrow="People & access" title="Account profile">
        <AdminState
          title="Account profile could not be loaded"
          description={loadError || 'No account profile is available.'}
          kind="error"
          action={<Button type="button" variant="outline" onClick={() => void loadProfile()}>Try again</Button>}
        />
      </AdminPage>
    );
  }

  const { account, summary } = data;
  const isSelf = account.id === currentUser?.id;
  const canEnterThisAccount = !isAccountView && !isSelf && !account.deletedAt && !account.staffSetupPending &&
    (data.accountType === 'staff' ? canEnterStaffAccounts : canEnterCustomerSellerAccounts);
  const sellerProfileAvailable = data.accountType === 'seller' || Boolean(
    account.storeName || account.storeSlug || account.storeDescription || data.businesses.length,
  );
  const crmAccount = {
    id: account.id,
    name: account.name || 'Account',
    email: account.email,
    phoneNumber: account.phoneNumber,
    role: account.role,
    staffRole: account.staffRole,
    createdAt: account.createdAt,
  };

  return (
    <AdminPage
      eyebrow="People & access"
      title={account.name || 'Account profile'}
      description="Full account details, activity, and administrative controls."
      actions={
        <>
          {canEnterThisAccount && <Button type="button" onClick={() => setShowAccountViewDialog(true)}><LogIn className="mr-2 h-4 w-4" /> Enter account</Button>}
          {canManageCrm && <Button type="button" variant="outline" onClick={() => setShowCrm(true)}><UserRound className="mr-2 h-4 w-4" /> CRM profile</Button>}
          <Button type="button" variant="outline" onClick={() => navigate('/admin?tab=users')}><ArrowLeft className="mr-2 h-4 w-4" /> Account directory</Button>
        </>
      }
    >
      <section className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EAF2F1] text-[#34776F]">
              {account.profileImageUrl ? <img src={account.profileImageUrl} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-8 w-8" aria-hidden="true" />}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-lg font-bold text-[#243447]">{account.name || 'Unnamed account'}</h3>
              <p className="break-all text-sm text-[#66798D]">{account.email || 'Email not provided'}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {data.accountType === 'staff'
                  ? <Badge variant="secondary">Staff</Badge>
                  : (
                    <>
                      <Badge variant="secondary">Customer</Badge>
                      <Badge variant={account.sellerModeEnabled ? 'secondary' : 'outline'}>
                        Seller mode {account.sellerModeEnabled ? 'on' : 'off'}
                      </Badge>
                    </>
                  )}
                <Badge variant="outline">{account.staffRole ? ROLE_LABELS[account.staffRole as StaffRole] ?? account.staffRole : account.role}</Badge>
                <Badge variant={account.deletedAt ? 'destructive' : 'outline'}>{account.deletedAt ? 'Deactivated' : 'Active'}</Badge>
                {account.staffSetupPending && <Badge variant="outline">Awaiting first sign-in</Badge>}
              </div>
            </div>
          </div>
          <div className="text-right text-xs text-[#526273]">
            <p>Account ID</p>
            <p className="mt-1 break-all font-mono text-[#526273]">{account.id}</p>
            <p className="mt-2">Joined {formatDate(account.createdAt)}</p>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ['Listings', summary.listings],
          ['Buyer orders', summary.buyerOrders],
          ['Seller orders', summary.sellerOrders],
          ['Support tickets', summary.supportTickets],
          ['Active restrictions', summary.activeRestrictions],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[#E2E8EE] bg-white px-4 py-3 shadow-sm">
            <p className="text-[11px] text-[#526273]">{label}</p>
            <p className="mt-1 text-xl font-bold text-[#243447]">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div><CardTitle>Personal profile</CardTitle><p className="mt-1 text-xs text-[#526273]">Contact details and public profile information.</p></div>
              {canEditAccount && <Button type="button" onClick={() => void saveProfile()} disabled={!isDirty || isSaving}><Save className="mr-2 h-4 w-4" /> Save changes</Button>}
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <AccountProfileField label="Full name" value={draft.name ?? ''} onChange={value => updateDraft('name', value)} maxLength={100} disabled={!canEditAccount || isSaving} />
              {data.accountType === 'staff' && <AccountProfileField label="Staff title" value={draft.staffTitle ?? ''} onChange={value => updateDraft('staffTitle', value)} maxLength={100} disabled={!canEditAccount || isSaving} />}
              <label className="block space-y-1.5 text-xs font-medium text-[#526273]"><span>Email (managed by authentication)</span><Input value={account.email ?? ''} readOnly /></label>
              <label className="block space-y-1.5 text-xs font-medium text-[#526273]"><span>Phone number (managed by authentication)</span><Input value={includePii ? account.phoneNumber ?? '' : account.phoneNumber ? '••••••' : ''} readOnly /></label>
              <AccountProfileField label="Contact phone" value={draft.contactPhone ?? ''} onChange={value => updateDraft('contactPhone', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
              <AccountProfileField label="Location" value={draft.location ?? ''} onChange={value => updateDraft('location', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
              <AccountProfileField label="Profile image URL" value={draft.profileImageUrl ?? ''} onChange={value => updateDraft('profileImageUrl', value)} maxLength={2048} disabled={!canEditAccount || isSaving} />
              <div className="sm:col-span-2"><AccountProfileField label="Bio" value={draft.bio ?? ''} onChange={value => updateDraft('bio', value)} multiline maxLength={2000} disabled={!canEditAccount || isSaving} /></div>
              <div className="sm:col-span-2 border-t border-[#E8EDF2] pt-3">
                <p className="text-xs font-semibold text-[#526273]">Contact preferences</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(['whatsapp', 'viber', 'telegram', 'signal', 'messenger'] as const).map(method => (
                    <Badge key={method} variant={account[method] ? 'secondary' : 'outline'} className="capitalize">{method}: {account[method] ? 'enabled' : 'not enabled'}</Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {sellerProfileAvailable && (
            <Card>
              <CardHeader className="flex flex-row items-center gap-2"><Building2 className="h-4 w-4 text-[#43877F]" /><div><CardTitle>Seller & storefront profile</CardTitle><p className="mt-1 text-xs text-[#526273]">Store settings, storefront contact, and businesses owned by this account.</p></div></CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <AccountProfileField label="Store name" value={draft.storeName ?? ''} onChange={value => updateDraft('storeName', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store URL slug" value={draft.storeSlug ?? ''} onChange={value => updateDraft('storeSlug', value)} maxLength={32} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store tagline" value={draft.storeTagline ?? ''} onChange={value => updateDraft('storeTagline', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store website" value={draft.storeWebsite ?? ''} onChange={value => updateDraft('storeWebsite', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store contact phone" value={draft.storeContactPhone ?? ''} onChange={value => updateDraft('storeContactPhone', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store email" value={draft.storeEmail ?? ''} onChange={value => updateDraft('storeEmail', value)} maxLength={300} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store logo URL" value={draft.storeLogoUrl ?? ''} onChange={value => updateDraft('storeLogoUrl', value)} maxLength={2048} disabled={!canEditAccount || isSaving} />
                  <AccountProfileField label="Store banner URL" value={draft.storeBannerUrl ?? ''} onChange={value => updateDraft('storeBannerUrl', value)} maxLength={2048} disabled={!canEditAccount || isSaving} />
                  <div className="sm:col-span-2"><AccountProfileField label="Store description" value={draft.storeDescription ?? ''} onChange={value => updateDraft('storeDescription', value)} multiline maxLength={2000} disabled={!canEditAccount || isSaving} /></div>
                </div>
                {data.businesses.length > 0 && (
                  <div className="space-y-2 border-t border-[#E8EDF2] pt-4">
                    <h4 className="text-xs font-bold text-[#34475A]">Business listings</h4>
                    {data.businesses.map(business => (
                      <div key={business.id} className="rounded-lg border border-[#E8EDF2] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#34475A]">{business.name}</p>
                          <div className="flex gap-1.5">{business.category && <Badge variant="outline">{business.category}</Badge>}{business.verified && <Badge variant="secondary">Verified</Badge>}{business.isSponsored && <Badge variant="outline">Sponsored</Badge>}</div>
                        </div>
                        <p className="mt-1 text-xs text-[#526273]">{[business.location, business.email, business.phone].filter(Boolean).join(' · ') || 'No additional business details'}</p>
                        {business.description && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#526273]">{business.description}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle>Recent listings</CardTitle><p className="mt-1 text-xs text-[#526273]">Latest marketplace listings owned by this account.</p></CardHeader>
            <CardContent className="space-y-2">
              {data.listings.length ? data.listings.map(listing => (
                <div key={listing.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8EDF2] px-3 py-2.5">
                  <div className="min-w-0"><p className="truncate text-sm font-medium text-[#34475A]">{listing.title}</p><p className="mt-1 text-[11px] text-[#526273]">{listing.section} · {formatDate(listing.createdAt)}</p></div>
                  <Badge variant="outline" className="capitalize">{listing.status.replace(/_/g, ' ')}</Badge>
                </div>
              )) : <p className="text-sm text-[#526273]">No marketplace listings.</p>}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Shield className="h-4 w-4 text-[#43877F]" /> Administrative controls</CardTitle><p className="mt-1 text-xs text-[#526273]">Available actions follow your staff permissions.</p></CardHeader>
            <CardContent className="space-y-4">
              {canManageStaff && data.accountType === 'staff' && (
                <div className="space-y-2 border-b border-[#E8EDF2] pb-4">
                  <label className="block space-y-1.5 text-xs font-medium text-[#526273]">
                    <span>Staff access role</span>
                    <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={staffRoleDraft} disabled={isSelf || isSaving || Boolean(account.deletedAt) || !isStaffRole(account.staffRole)} onChange={event => setStaffRoleDraft(isStaffRole(event.target.value) ? event.target.value : '')}>
                      {STAFF_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]} · {STAFF_ROLE_DETAILS[role].department}</option>)}
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => void saveStaffRole()} disabled={isSelf || isSaving || Boolean(account.deletedAt) || !isStaffRole(account.staffRole) || staffRoleDraft === account.staffRole}>Save role</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setConfirmStaffRevoke(true)} disabled={isSelf || isSaving || Boolean(account.deletedAt) || !isStaffRole(account.staffRole)}>Revoke staff access</Button>
                  </div>
                  {!isStaffRole(account.staffRole) && <p className="text-[11px] text-[#526273]">This legacy admin account needs staff setup in Staff Accounts & Access.</p>}
                </div>
              )}
              {canManageStaff && data.accountType === 'staff' && account.staffRole !== 'superadmin' && (
                <div className="space-y-2 border-b border-[#E8EDF2] pb-4">
                  <label className="block space-y-1.5 text-xs font-medium text-[#526273]">
                    <span>Customer & seller account view</span>
                    <select
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={accountViewAccessDraft}
                      disabled={isSaving}
                      onChange={event => setAccountViewAccessDraft(
                        event.target.value === 'customers-sellers' ? 'customers-sellers' : 'none',
                      )}
                    >
                      <option value="none">Not granted</option>
                      <option value="customers-sellers">Granted · customers and sellers</option>
                    </select>
                  </label>
                  <p className="text-[11px] text-[#526273]">Granted staff can open customer and seller accounts in read-only mode for 15 minutes. Staff accounts remain superadmin-only.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void saveAccountViewAccess()}
                    disabled={isSaving || accountViewAccessDraft === (account.accountViewAccess ?? 'none')}
                  >
                    Save account access
                  </Button>
                </div>
              )}
              {canDeactivateAccount && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="text-sm font-medium text-[#34475A]">Account status</p><p className="text-xs text-[#526273]">{account.deletedAt ? `Deactivated ${formatDate(account.deletedAt)}` : 'This account can sign in.'}</p></div>
                  <Button type="button" size="sm" variant={account.deletedAt ? 'outline' : 'destructive'} disabled={isSelf || isSaving || (!account.deletedAt && (account.staffRole === 'superadmin' || (account.role === 'admin' && !account.staffRole)))} onClick={() => setConfirmStatusChange(true)}>{account.deletedAt ? 'Restore' : 'Deactivate'}</Button>
                </div>
              )}
              {canEditAccount && (account.role === 'user' || account.role === 'seller') && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E8EDF2] pt-4">
                  <div className="flex items-start gap-2">
                    <Store className="mt-0.5 h-4 w-4 text-[#43877F]" />
                    <div>
                      <p className="text-sm font-medium text-[#34475A]">Seller mode</p>
                      <p className="max-w-md text-xs text-[#526273]">The account remains a customer either way. When off, public listings and business pages are hidden but preserved.</p>
                    </div>
                  </div>
                  <Button type="button" size="sm" variant={account.sellerModeEnabled ? 'outline' : 'default'} disabled={isSaving || Boolean(account.deletedAt)} onClick={() => void changeSellerMode()}>
                    {account.sellerModeEnabled ? 'Pause selling' : 'Enable seller mode'}
                  </Button>
                </div>
              )}
              {canRestrictUsers && (
                <Button type="button" variant="outline" className="w-full justify-start" onClick={() => navigate(`/admin?tab=restrictions&user=${encodeURIComponent(account.id)}`)}><Ban className="mr-2 h-4 w-4" /> Manage restrictions</Button>
              )}
              {!canEditAccount && !canDeactivateAccount && !canManageStaff && !canRestrictUsers && <p className="text-sm text-[#526273]">Your role can view this profile but cannot change account access.</p>}
            </CardContent>
          </Card>

          {canRestrictUsers && (
            <Card>
              <CardHeader><CardTitle>Restriction history</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {data.restrictions.length ? data.restrictions.map(restriction => (
                  <div key={restriction.id} className="rounded-lg border border-[#E8EDF2] p-3">
                    <div className="flex flex-wrap justify-between gap-2"><Badge variant={restriction.status === 'active' ? 'destructive' : 'outline'} className="capitalize">{restriction.type} · {restriction.status}</Badge><span className="text-[11px] text-[#526273]">{formatDate(restriction.startDate)}</span></div>
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-[#526273]">{restriction.reason}</p>
                    {restriction.endDate && <p className="mt-1 text-[11px] text-[#526273]">Ends {formatDate(restriction.endDate)}</p>}
                  </div>
                )) : <p className="text-sm text-[#526273]">No restriction records.</p>}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-[#43877F]" /> Account activity</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {activity.length ? activity.map(item => (
                <div key={item.id} className="border-l-2 border-[#DCE9E6] pl-3">
                  <p className="text-xs font-semibold text-[#34475A]">{item.summary}</p>
                  <p className="mt-1 text-[11px] text-[#526273]">{item.type.replace(/_/g, ' ')} · {formatDate(item.timestamp)}</p>
                </div>
              )) : <p className="text-sm text-[#526273]">No recorded activity.</p>}
            </CardContent>
          </Card>
          {account.storeSlug && (
            <a
              href={`/shop/${encodeURIComponent(account.storeSlug || '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center text-sm font-medium text-[#286C65] hover:underline"
            >
              <ExternalLink className="mr-2 h-3.5 w-3.5" /> Open public storefront
            </a>
          )}
        </div>
      </div>

      <AdminCrmAccountDialog
        account={crmAccount}
        open={showCrm}
        includePii={includePii}
        canManageCrm={canManageCrmForAccount}
        onOpenChange={setShowCrm}
      />
      <AlertDialog
        open={showAccountViewDialog}
        onOpenChange={open => {
          setShowAccountViewDialog(open);
          if (!open) setAccountViewReason('');
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Enter {account.name}&apos;s account?</AlertDialogTitle>
            <AlertDialogDescription>
              You will enter a read-only account view for up to 15 minutes. Changes, messages, and other actions are blocked. Your access and reason will be recorded in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={accountViewReason}
            maxLength={500}
            placeholder="Reason for account access (at least 10 characters)"
            onChange={event => setAccountViewReason(event.target.value)}
            disabled={isStartingAccountView}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isStartingAccountView}>Cancel</AlertDialogCancel>
            <Button type="button" onClick={() => void beginAccountView()} disabled={isStartingAccountView}>
              {isStartingAccountView ? 'Opening…' : 'Enter read-only account'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {canDeactivateAccount && <AlertDialog open={confirmStatusChange} onOpenChange={setConfirmStatusChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{account.deletedAt ? 'Restore this account?' : 'Deactivate this account?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {account.deletedAt
                ? `${account.name} will be allowed to sign in again.`
                : `${account.name} will be blocked from signing in. Their account data will be retained.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={isSaving} onClick={event => { event.preventDefault(); void changeAccountStatus(); }}>
              {isSaving ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : null}
              {account.deletedAt ? 'Restore account' : 'Deactivate account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
      <AlertDialog open={confirmStaffRevoke} onOpenChange={setConfirmStaffRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke staff access?</AlertDialogTitle>
            <AlertDialogDescription>{account.name} will lose staff privileges and return to a standard account.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={isSaving} onClick={event => { event.preventDefault(); setConfirmStaffRevoke(false); void revokeStaffRole(); }}>
              Revoke access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmPauseSelling} onOpenChange={setConfirmPauseSelling}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pause selling for this account?</AlertDialogTitle>
            <AlertDialogDescription>
              Its listings, storefront, and business pages will be hidden from customers but preserved so selling can be re-enabled later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={event => {
                event.preventDefault();
                setConfirmPauseSelling(false);
                void applySellerMode(false);
              }}
            >
              Pause selling
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminAccountProfilePage;
