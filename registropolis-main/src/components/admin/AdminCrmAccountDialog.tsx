import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Check, Clock3, ExternalLink, FileText, ListTodo, LoaderCircle, Save, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { adminAPI } from '@/services/apiService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type CrmAccount = {
  id: string;
  name: string;
  email?: string;
  phoneNumber?: string;
  role?: string;
  staffRole?: string;
  profileImageUrl?: string;
  bio?: string;
  location?: string;
  contactPhone?: string;
  createdAt?: string;
};

type CrmStaff = { id: string; name: string; staffRole: string };
type CrmProfile = {
  segment: string;
  tags: string[];
  assignedTo?: string;
  assignedToOtherStaff?: boolean;
  marketingConsent: 'unknown' | 'opted-in' | 'opted-out';
  consentEvidence?: string;
};
type CrmNote = { id: string; content: string; createdAt: string; createdByName: string };
type CrmTask = {
  id: string;
  title: string;
  description?: string;
  dueAt: string;
  status: 'open' | 'completed' | 'canceled';
  assignedToName: string;
};
type CrmActivity = { id: string; type: string; timestamp: string; summary: string; status: string };
type CrmSummary = {
  listings: number;
  buyerOrders: number;
  sellerOrders: number;
  marketplaceInteractions: number;
  supportTickets: number;
  activeRestrictions: number;
};

const SEGMENTS = [
  ['unassigned', 'Unassigned'],
  ['new', 'New'],
  ['active', 'Active'],
  ['vip', 'VIP'],
  ['at-risk', 'At risk'],
  ['inactive', 'Inactive'],
];

const localDateTimeValue = (date: Date) => {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
};

const AdminCrmAccountDialog: React.FC<{
  account: CrmAccount | null;
  open: boolean;
  includePii: boolean;
  canManageCrm: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ account, open, includePii, canManageCrm, onOpenChange }) => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<CrmProfile | null>(null);
  const [staff, setStaff] = useState<CrmStaff[]>([]);
  const [notes, setNotes] = useState<CrmNote[]>([]);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [activity, setActivity] = useState<CrmActivity[]>([]);
  const [summary, setSummary] = useState<CrmSummary | null>(null);
  const [accountDetails, setAccountDetails] = useState<CrmAccount | null>(null);
  const [tagsText, setTagsText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDueAt, setTaskDueAt] = useState(() => localDateTimeValue(new Date(Date.now() + 86400000)));
  const [taskAssignedTo, setTaskAssignedTo] = useState('');
  const [loadError, setLoadError] = useState('');

  const loadAccount = useCallback(async () => {
    if (!account) return;
    setIsLoading(true);
    setLoadError('');
    setProfile(null);
    setAccountDetails(null);
    try {
      const [crm, history] = await Promise.all([
        adminAPI.getCrmProfile(account.id, includePii),
        adminAPI.getUserTimeline(account.id),
      ]);
      const nextProfile = crm.profile as CrmProfile;
      setAccountDetails(crm.account as CrmAccount);
      setProfile(nextProfile);
      setTagsText((nextProfile.tags ?? []).join(', '));
      setStaff((crm.staff ?? []) as CrmStaff[]);
      setNotes((crm.notes ?? []) as CrmNote[]);
      setTasks((crm.tasks ?? []) as CrmTask[]);
      setSummary(crm.summary as CrmSummary);
      setActivity((history.timeline ?? []) as CrmActivity[]);
      setTaskAssignedTo(nextProfile.assignedTo ?? '');
    } catch (error) {
      console.error('Could not load CRM account details:', error);
      const message = error instanceof Error ? error.message : 'Could not load account profile';
      setLoadError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, [account, includePii]);

  useEffect(() => {
    if (open) void loadAccount();
  }, [loadAccount, open]);

  const saveProfile = async () => {
    if (!account || !profile) return;
    setIsSaving(true);
    try {
      const response = await adminAPI.updateCrmProfile(account.id, {
        segment: profile.segment,
        tags: tagsText.split(',').map(tag => tag.trim()).filter(Boolean),
        ...(profile.assignedToOtherStaff ? {} : { assignedTo: profile.assignedTo || null }),
        marketingConsent: profile.marketingConsent,
        consentEvidence: profile.consentEvidence ?? '',
      });
      setProfile(response.profile as CrmProfile);
      toast.success('CRM profile saved');
      await loadAccount();
    } catch (error) {
      console.error('Could not save CRM profile:', error);
      toast.error(error instanceof Error ? error.message : 'Could not save CRM profile');
    } finally {
      setIsSaving(false);
    }
  };

  const addNote = async () => {
    if (!account || !noteDraft.trim()) return;
    try {
      await adminAPI.addCrmNote(account.id, noteDraft.trim());
      setNoteDraft('');
      toast.success('Internal note added');
      await loadAccount();
    } catch (error) {
      console.error('Could not add CRM note:', error);
      toast.error(error instanceof Error ? error.message : 'Could not add CRM note');
    }
  };

  const addTask = async () => {
    if (!account || !taskTitle.trim()) return;
    const dueAt = new Date(taskDueAt);
    if (!taskDueAt || !Number.isFinite(dueAt.getTime())) {
      toast.error('Choose a valid follow-up date and time');
      return;
    }
    try {
      await adminAPI.createCrmTask({
        userId: account.id,
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        dueAt: dueAt.toISOString(),
        assignedTo: taskAssignedTo || null,
      });
      setTaskTitle('');
      setTaskDescription('');
      setTaskDueAt(localDateTimeValue(new Date(Date.now() + 86400000)));
      toast.success('Follow-up scheduled');
      await loadAccount();
    } catch (error) {
      console.error('Could not schedule CRM follow-up:', error);
      toast.error(error instanceof Error ? error.message : 'Could not schedule CRM follow-up');
    }
  };

  const completeTask = async (taskId: string) => {
    try {
      await adminAPI.updateCrmTask(taskId, { status: 'completed' });
      toast.success('Follow-up completed');
      await loadAccount();
    } catch (error) {
      console.error('Could not complete CRM follow-up:', error);
      toast.error(error instanceof Error ? error.message : 'Could not complete CRM follow-up');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserRound className="h-4 w-4 text-[#43877F]" />
            {accountDetails?.name || account?.name || 'Account profile'}
          </DialogTitle>
          <DialogDescription>
            {accountDetails?.email || account?.email || 'Email masked'}
            {(accountDetails?.phoneNumber || account?.phoneNumber) ? ` · ${accountDetails?.phoneNumber || account?.phoneNumber}` : ''}
          </DialogDescription>
        </DialogHeader>
        {account && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => navigate(`/admin/accounts/${encodeURIComponent(account.id)}?tab=users`)}
          >
            <ExternalLink className="mr-2 h-3.5 w-3.5" /> Open full account page
          </Button>
        )}

        {isLoading ? (
          <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="h-4 w-4 animate-spin" /> Loading account profile…
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {loadError}
            <Button type="button" variant="outline" size="sm" className="ml-3" onClick={() => void loadAccount()}>
              Try again
            </Button>
          </div>
        ) : !profile ? (
          <p className="text-sm text-muted-foreground">No account profile is available.</p>
        ) : (
          <div className="space-y-5">
            <section aria-label="Account profile" className="grid gap-3 rounded-lg border border-[#E8EDF2] bg-[#FAFBFC] p-4 sm:grid-cols-2">
              <div className="flex items-center gap-3 sm:col-span-2">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EAF2F1] text-[#34776F]">
                  {accountDetails?.profileImageUrl
                    ? <img src={accountDetails.profileImageUrl} alt="" className="h-full w-full object-cover" />
                    : <UserRound className="h-6 w-6" aria-hidden="true" />}
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">Account name</p>
                  <p className="mt-1 text-sm font-medium text-[#34475A]">{accountDetails?.name || account?.name || 'Not provided'}</p>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">Account type</p>
                <p className="mt-1 text-sm font-medium capitalize text-[#34475A]">
                  {accountDetails?.staffRole || accountDetails?.role || account?.role || 'User'}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">Email</p>
                <p className="mt-1 break-all text-sm text-[#34475A]">{accountDetails?.email || account?.email || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">Phone</p>
                <p className="mt-1 text-sm text-[#34475A]">{accountDetails?.phoneNumber || accountDetails?.contactPhone || account?.phoneNumber || 'Not provided'}</p>
              </div>
              {accountDetails?.location && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">Location</p>
                  <p className="mt-1 text-sm text-[#34475A]">{accountDetails.location}</p>
                </div>
              )}
              {accountDetails?.bio && (
                <div className="sm:col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">About</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[#34475A]">{accountDetails.bio}</p>
                </div>
              )}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">Joined</p>
                <p className="mt-1 text-sm text-[#34475A]">
                  {accountDetails?.createdAt || account?.createdAt
                    ? new Date(accountDetails?.createdAt || account?.createdAt || '').toLocaleDateString()
                    : 'Not available'}
                </p>
              </div>
            </section>

            <section aria-label="Account overview" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ['Listings', summary?.listings ?? 0],
                ['Buyer orders', summary?.buyerOrders ?? 0],
                ['Seller orders', summary?.sellerOrders ?? 0],
                ['Marketplace actions', summary?.marketplaceInteractions ?? 0],
                ['Support tickets', summary?.supportTickets ?? 0],
                ['Active restrictions', summary?.activeRestrictions ?? 0],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-[#E8EDF2] bg-[#FAFBFC] p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8491A0]">{label}</p>
                  <p className="mt-1 text-lg font-bold text-[#34475A]">{value}</p>
                </div>
              ))}
            </section>

            <section className="space-y-3 rounded-lg border border-[#E8EDF2] p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-[#34475A]">Relationship profile</h3>
                {canManageCrm && (
                  <Button size="sm" onClick={() => void saveProfile()} disabled={isSaving}>
                    {isSaving ? <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
                    Save
                  </Button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-medium text-[#526273]">
                  Lifecycle segment
                  <select
                    value={profile.segment}
                    disabled={!canManageCrm}
                    onChange={event => setProfile(current => current ? { ...current, segment: event.target.value } : current)}
                    className="h-9 w-full rounded-md border border-[#E1E7ED] bg-white px-2.5 text-xs outline-none focus:border-[#6FA49E] disabled:opacity-60"
                  >
                    {SEGMENTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[#526273]">
                  Account owner
                  <select
                    value={profile.assignedTo ?? (profile.assignedToOtherStaff ? '__other_staff__' : '')}
                    disabled={!canManageCrm}
                    onChange={event => setProfile(current => current ? {
                      ...current,
                      assignedTo: event.target.value && event.target.value !== '__other_staff__' ? event.target.value : undefined,
                      assignedToOtherStaff: false,
                    } : current)}
                    className="h-9 w-full rounded-md border border-[#E1E7ED] bg-white px-2.5 text-xs outline-none focus:border-[#6FA49E] disabled:opacity-60"
                  >
                    <option value="">Unassigned</option>
                    {profile.assignedToOtherStaff && <option value="__other_staff__" disabled>Assigned to another staff member</option>}
                    {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[#526273] sm:col-span-2">
                  Tags <span className="font-normal text-[#8491A0]">(comma-separated, up to 12)</span>
                  <Input value={tagsText} disabled={!canManageCrm} onChange={event => setTagsText(event.target.value)} maxLength={400} placeholder="e.g. repeat buyer, priority" />
                </label>
                <label className="space-y-1 text-xs font-medium text-[#526273]">
                  Optional product updates
                  <select
                    value={profile.marketingConsent}
                    disabled={!canManageCrm}
                    onChange={event => setProfile(current => current ? { ...current, marketingConsent: event.target.value as CrmProfile['marketingConsent'] } : current)}
                    className="h-9 w-full rounded-md border border-[#E1E7ED] bg-white px-2.5 text-xs outline-none focus:border-[#6FA49E] disabled:opacity-60"
                  >
                    <option value="unknown">No recorded preference</option>
                    <option value="opted-in">Opted in</option>
                    <option value="opted-out">Opted out</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[#526273]">
                  Consent source / evidence
                  <Input
                    value={profile.consentEvidence ?? ''}
                    disabled={!canManageCrm}
                    onChange={event => setProfile(current => current ? { ...current, consentEvidence: event.target.value } : current)}
                    maxLength={500}
                    placeholder="Required before marketing outreach"
                  />
                </label>
              </div>
              <p className="text-[11px] text-[#8491A0]">
                Bulk product messages are sent only to active accounts with recorded opt-in consent and evidence. Users can change their preference in Privacy Settings.
              </p>
            </section>

            <section className="space-y-3 rounded-lg border border-[#E8EDF2] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#34475A]"><FileText className="h-4 w-4" /> Internal notes</h3>
              {canManageCrm && (
                <div className="space-y-2">
                  <Textarea value={noteDraft} onChange={event => setNoteDraft(event.target.value)} maxLength={2000} placeholder="Add a private note for the CRM team…" />
                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" onClick={() => void addNote()} disabled={!noteDraft.trim()}>
                      Add note
                    </Button>
                  </div>
                </div>
              )}
              {notes.length ? (
                <div className="max-h-44 space-y-2 overflow-y-auto">
                  {notes.map(note => (
                    <article key={note.id} className="rounded-md bg-[#F8FAFB] p-3">
                      <p className="whitespace-pre-wrap text-xs text-[#425467]">{note.content}</p>
                      <p className="mt-2 text-[11px] text-[#8491A0]">{note.createdByName} · {new Date(note.createdAt).toLocaleString()}</p>
                    </article>
                  ))}
                </div>
              ) : <p className="text-xs text-[#8491A0]">No internal notes yet.</p>}
            </section>

            <section className="space-y-3 rounded-lg border border-[#E8EDF2] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#34475A]"><ListTodo className="h-4 w-4" /> Follow-ups</h3>
              {canManageCrm && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input value={taskTitle} onChange={event => setTaskTitle(event.target.value)} maxLength={120} placeholder="Follow-up task" />
                  <Input type="datetime-local" value={taskDueAt} onChange={event => setTaskDueAt(event.target.value)} />
                  {(!taskDueAt || !Number.isFinite(Date.parse(taskDueAt))) && <p className="text-[11px] text-destructive sm:col-span-2">Choose a valid follow-up date and time.</p>}
                  <select
                    value={taskAssignedTo}
                    onChange={event => setTaskAssignedTo(event.target.value)}
                    className="h-9 rounded-md border border-[#E1E7ED] bg-white px-2.5 text-xs"
                    aria-label="Assign follow-up to staff"
                  >
                    <option value="">Unassigned</option>
                    {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </select>
                  <Button size="sm" onClick={() => void addTask()} disabled={!taskTitle.trim() || !taskDueAt || !Number.isFinite(Date.parse(taskDueAt))}>
                    <CalendarClock className="mr-1.5 h-3.5 w-3.5" /> Schedule follow-up
                  </Button>
                  <Textarea className="sm:col-span-2" value={taskDescription} onChange={event => setTaskDescription(event.target.value)} maxLength={1000} placeholder="Optional task details" />
                </div>
              )}
              {tasks.length ? (
                <div className="max-h-52 space-y-2 overflow-y-auto">
                  {tasks.map(task => (
                    <article key={task.id} className="flex items-start gap-3 rounded-md bg-[#F8FAFB] p-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={`text-xs font-semibold ${task.status === 'completed' ? 'text-[#8491A0] line-through' : 'text-[#34475A]'}`}>{task.title}</p>
                          <Badge variant="outline" className="text-[11px]">{task.status}</Badge>
                        </div>
                        {task.description && <p className="mt-1 text-xs text-[#66798D]">{task.description}</p>}
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-[#8491A0]">
                          <Clock3 className="h-3 w-3" /> Due {new Date(task.dueAt).toLocaleString()} · {task.assignedToName}
                        </p>
                      </div>
                      {canManageCrm && task.status === 'open' && (
                        <Button size="icon" variant="ghost" aria-label={`Complete ${task.title}`} onClick={() => void completeTask(task.id)}>
                          <Check className="h-4 w-4" />
                        </Button>
                      )}
                    </article>
                  ))}
                </div>
              ) : <p className="text-xs text-[#8491A0]">No follow-ups scheduled.</p>}
            </section>

            <section className="space-y-3 rounded-lg border border-[#E8EDF2] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#34475A]"><Clock3 className="h-4 w-4" /> Account activity</h3>
              {activity.length ? (
                <div className="max-h-56 space-y-2 overflow-y-auto">
                  {activity.map(event => (
                    <div key={event.id} className="flex items-start justify-between gap-3 border-b border-[#EDF1F5] pb-2 last:border-0">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#425467]">{event.summary}</p>
                        <p className="mt-1 text-[11px] text-[#8491A0]">{event.type} · {event.status}</p>
                      </div>
                      <time className="shrink-0 text-[11px] text-[#8491A0]">{new Date(event.timestamp).toLocaleDateString()}</time>
                    </div>
                  ))}
                </div>
              ) : <p className="text-xs text-[#8491A0]">No account activity recorded.</p>}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AdminCrmAccountDialog;
