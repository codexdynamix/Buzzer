import React, { useCallback, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  AlertTriangle,
  ArrowUpRight,
  AtSign,
  CheckCircle2,
  Eye,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  UserCheck,
  UserMinus,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { adminCollabAPI, type CaseDetailResponse } from '@/services/apiService';
import type { CaseEntityType, StaffColleague } from '@/types/adminTypes';

const AVAILABILITY_DOT: Record<string, string> = {
  online: 'bg-emerald-500',
  busy: 'bg-rose-500',
  away: 'bg-amber-400',
  off_shift: 'bg-slate-400',
};

const AVAILABILITY_LABEL: Record<string, string> = {
  online: 'Online',
  busy: 'Busy',
  away: 'Away',
  off_shift: 'Off shift',
};

const DEPARTMENT_OPTIONS = [
  { id: 'customer_experience', label: 'Customer Experience' },
  { id: 'operations', label: 'Operations & Partnerships' },
  { id: 'trust_safety', label: 'Trust & Safety' },
  { id: 'compliance', label: 'Legal & Compliance' },
  { id: 'catalog', label: 'Catalog & Editorial' },
  { id: 'marketing', label: 'Growth & Marketing' },
  { id: 'it', label: 'IT Department' },
  { id: 'executive', label: 'Executive / Super Admin' },
];

export interface AdminCasePanelProps {
  entityType: CaseEntityType;
  entityId: string;
  onChanged?: () => void;
  compact?: boolean;
}

export const AdminCasePanel: React.FC<AdminCasePanelProps> = ({
  entityType,
  entityId,
  onChanged,
  compact = false,
}) => {
  const [detail, setDetail] = useState<CaseDetailResponse | null>(null);
  const [colleagues, setColleagues] = useState<StaffColleague[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'timeline' | 'subject'>('timeline');
  const [noteText, setNoteText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<'none' | 'handover' | 'escalate' | 'takeover'>('none');

  // Handover state
  const [hoUserId, setHoUserId] = useState<string>('dept');
  const [hoDept, setHoDept] = useState<string>('operations');
  const [hoReason, setHoReason] = useState('');
  const [hoSummary, setHoSummary] = useState('');

  // Escalate state
  const [escDept, setEscDept] = useState<string>('trust_safety');
  const [escTier, setEscTier] = useState<'1' | '2' | '3'>('2');
  const [escReason, setEscReason] = useState('');
  const [escSummary, setEscSummary] = useState('');

  // Takeover state
  const [takeoverReason, setTakeoverReason] = useState('');

  // Live Socket.IO presence
  const [viewers, setViewers] = useState<Array<{ userId: string; name: string; department?: string; typing?: boolean }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [caseRes, dirRes] = await Promise.all([
        adminCollabAPI.getCaseDetail(entityType, entityId),
        adminCollabAPI.getDirectory(),
      ]);
      if (caseRes.success && caseRes.caseInfo) {
        setDetail({
          caseInfo: caseRes.caseInfo,
          escalationTargets: caseRes.escalationTargets ?? [],
          notes: caseRes.notes ?? [],
          handovers: caseRes.handovers ?? [],
          subject360: caseRes.subject360 ?? null,
        });
        if (caseRes.escalationTargets?.[0]) {
          setEscDept(caseRes.escalationTargets[0].department);
          setEscTier(String(caseRes.escalationTargets[0].minTier) as '1' | '2' | '3');
        }
      }
      if (dirRes.success && dirRes.colleagues) {
        setColleagues(dirRes.colleagues);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not load collaboration details');
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    if (!token) return;
    let socket: Socket | null = null;
    try {
      socket = io('/', { auth: { token }, transports: ['websocket', 'polling'] });
      socket.on('connect', () => {
        socket?.emit('join-admin-ops');
      });
      socket.on('admin:ops_joined', () => {
        socket?.emit('admin:case_join', { entityType, entityId });
      });
      socket.on('admin:case_presence', (payload: { caseKey?: string; viewers?: typeof viewers }) => {
        if (payload?.caseKey === `${entityType}:${entityId}` && Array.isArray(payload.viewers)) {
          setViewers(payload.viewers);
        }
      });
    } catch {
      // Presence is best-effort
    }
    return () => {
      if (socket) {
        socket.emit('admin:case_leave', { entityType, entityId });
        socket.disconnect();
      }
    };
  }, [entityType, entityId]);

  const handleAction = async (fn: () => Promise<any>, successMsg: string) => {
    setSubmitting(true);
    try {
      const res = await fn();
      if (res && res.success === false) {
        toast.error(res.message || 'Action failed');
        return;
      }
      toast.success(successMsg);
      setMode('none');
      setHoReason('');
      setHoSummary('');
      setEscReason('');
      setEscSummary('');
      setTakeoverReason('');
      await load();
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.message || 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    await handleAction(async () => {
      const res = await adminCollabAPI.addCaseNote(entityType, entityId, noteText.trim());
      if (res.success) setNoteText('');
      return res;
    }, 'Internal note saved');
  };

  const insertMention = (colleague: StaffColleague) => {
    const handle = colleague.name.split(/\s+/)[0].replace(/[^a-zA-Z0-9._-]/g, '');
    if (!handle) return;
    setNoteText(prev => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${handle} `);
  };

  if (loading && !detail) {
    return <div className="p-4 text-sm text-[#64748B]">Loading collaboration panel…</div>;
  }
  if (!detail) {
    return <div className="p-4 text-sm text-[#64748B]">No case collaboration record available.</div>;
  }

  const { caseInfo, notes, handovers, subject360 } = detail;
  const pendingRequests = handovers.filter(h => h.status === 'pending');

  return (
    <div className="space-y-3">
      {/* Live presence */}
      {viewers.length > 1 && (
        <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs text-sky-900">
          <Eye className="h-3.5 w-3.5 shrink-0" />
          <span>
            Also viewing: {viewers.map(v => `${v.name}${v.typing ? ' (typing…)' : ''}`).join(', ')}
          </span>
        </div>
      )}

      {/* Owner & lock bar */}
      <div className="rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Case Ownership</p>
            {caseInfo.owner ? (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <span className={`h-2.5 w-2.5 rounded-full ${AVAILABILITY_DOT[caseInfo.owner.availability] ?? 'bg-slate-400'}`} />
                <span className="font-semibold text-[#0F172A]">{caseInfo.owner.name}</span>
                <span className="rounded bg-[#E6F1EF] px-1.5 py-0.5 text-[11px] font-medium text-[#286C65]">
                  {caseInfo.owner.departmentLabel} · T{caseInfo.owner.staffTier}
                </span>
                <span className="text-xs text-[#64748B]">{AVAILABILITY_LABEL[caseInfo.owner.availability]}</span>
              </div>
            ) : (
              <p className="mt-1 text-sm font-medium text-amber-700">Unassigned — ready to claim</p>
            )}
          </div>

          {!caseInfo.isClosed && (
            <div className="flex flex-wrap gap-1.5">
              {!caseInfo.owner && (
                <Button
                  size="sm"
                  className="bg-[#34776F] text-white hover:bg-[#286C65]"
                  disabled={submitting}
                  onClick={() => void handleAction(() => adminCollabAPI.claimCase(entityType, entityId), 'Case claimed')}
                >
                  <UserCheck className="mr-1 h-3.5 w-3.5" /> Claim
                </Button>
              )}
              {caseInfo.isOwner && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void handleAction(() => adminCollabAPI.releaseCase(entityType, entityId), 'Returned to shared queue')}
                >
                  <UserMinus className="mr-1 h-3.5 w-3.5" /> Release
                </Button>
              )}
              {(caseInfo.isOwner || !caseInfo.lockedByOther || caseInfo.canTakeOver) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => setMode(mode === 'handover' ? 'none' : 'handover')}
                >
                  <Users className="mr-1 h-3.5 w-3.5" /> Hand Over
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                className="border-amber-300 text-amber-800 hover:bg-amber-50"
                disabled={submitting}
                onClick={() => setMode(mode === 'escalate' ? 'none' : 'escalate')}
              >
                <ArrowUpRight className="mr-1 h-3.5 w-3.5" /> Escalate
              </Button>
              {caseInfo.lockedByOther && caseInfo.canTakeOver && (
                <Button
                  size="sm"
                  variant="outline"
                  className="border-rose-300 text-rose-700 hover:bg-rose-50"
                  disabled={submitting}
                  onClick={() => setMode(mode === 'takeover' ? 'none' : 'takeover')}
                >
                  <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Take Over
                </Button>
              )}
            </div>
          )}
        </div>

        {caseInfo.lockedByOther && (
          <div className="mt-2.5 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>Owned by {caseInfo.owner?.name ?? 'a colleague'}.</strong> Avoid duplicate client replies — use internal notes below, or request a handover{caseInfo.canTakeOver ? ' / take over with a reason' : ''}.
            </span>
          </div>
        )}

        {caseInfo.escalatedToDepartment && (
          <div className="mt-2.5 flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-900">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Escalated to <strong>{DEPARTMENT_OPTIONS.find(d => d.id === caseInfo.escalatedToDepartment)?.label ?? caseInfo.escalatedToDepartment}</strong>
              {caseInfo.escalatedMinTier ? ` (Tier ${caseInfo.escalatedMinTier}+)` : ''}: {caseInfo.escalationReason}
            </span>
          </div>
        )}
      </div>

      {/* Pending handover / escalation cards */}
      {pendingRequests.map(req => (
        <div key={req.id} className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-indigo-950">
                Pending {req.kind === 'escalation' ? 'Escalation' : 'Handover'} from {req.fromUserName}
              </span>
              <span className="ml-2 text-indigo-700">
                → {req.toUserName ?? req.toDepartmentLabel}
                {req.toMinTier ? ` (Tier ${req.toMinTier}+)` : ''}
              </span>
              <p className="mt-1 text-indigo-900">{req.reason}</p>
              {req.summary && <p className="mt-0.5 text-indigo-700">{req.summary}</p>}
            </div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                className="h-7 bg-[#34776F] px-2.5 text-xs text-white hover:bg-[#286C65]"
                disabled={submitting}
                onClick={() => void handleAction(() => adminCollabAPI.respondToHandover(req.id, 'accept'), 'Ownership accepted')}
              >
                <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                disabled={submitting}
                onClick={() => void handleAction(() => adminCollabAPI.respondToHandover(req.id, 'decline', 'Unable to pick up right now'), 'Request declined')}
              >
                <XCircle className="mr-1 h-3.5 w-3.5" /> Decline
              </Button>
            </div>
          </div>
        </div>
      ))}

      {/* Handover Form */}
      {mode === 'handover' && (
        <div className="space-y-2.5 rounded-lg border border-[#CBD5E1] bg-white p-3">
          <p className="text-xs font-semibold text-[#0F172A]">Hand Over Case (current owner keeps it until accepted)</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={hoUserId} onValueChange={setHoUserId}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Choose colleague" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="dept">Send to whole department queue</SelectItem>
                {colleagues.map(col => (
                  <SelectItem key={col.id} value={col.id}>
                    {col.name} · {col.departmentLabel} ({col.openWorkload ?? 0} open · {AVAILABILITY_LABEL[col.availability]})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hoUserId === 'dept' && (
              <Select value={hoDept} onValueChange={setHoDept}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DEPARTMENT_OPTIONS.map(d => (
                    <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <Input
            className="h-8 text-xs"
            placeholder="Reason for handover (required)"
            value={hoReason}
            onChange={e => setHoReason(e.target.value)}
          />
          <Textarea
            className="min-h-[60px] text-xs"
            placeholder="Brief context / what you already checked for the next owner…"
            value={hoSummary}
            onChange={e => setHoSummary(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setMode('none')}>Cancel</Button>
            <Button
              size="sm"
              className="bg-[#34776F] text-white hover:bg-[#286C65]"
              disabled={submitting || hoReason.trim().length < 5}
              onClick={() => void handleAction(() => adminCollabAPI.requestHandover(entityType, entityId, {
                ...(hoUserId !== 'dept' ? { toUserId: hoUserId } : { toDepartment: hoDept }),
                reason: hoReason.trim(),
                summary: hoSummary.trim(),
              }), 'Handover request sent')}
            >
              Send Handover Request
            </Button>
          </div>
        </div>
      )}

      {/* Escalation Form */}
      {mode === 'escalate' && (
        <div className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50/40 p-3">
          <p className="text-xs font-semibold text-amber-950">Escalate to Authorized Team / Higher Tier</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={escDept} onValueChange={setEscDept}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {DEPARTMENT_OPTIONS.map(d => (
                  <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={escTier} onValueChange={v => setEscTier(v as '1' | '2' | '3')}>
              <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Tier 1 · Specialist</SelectItem>
                <SelectItem value="2">Tier 2 · Department Lead</SelectItem>
                <SelectItem value="3">Tier 3 · Director / Super Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Input
            className="h-8 text-xs"
            placeholder="Why does this require escalation? (required)"
            value={escReason}
            onChange={e => setEscReason(e.target.value)}
          />
          <Textarea
            className="min-h-[60px] text-xs"
            placeholder="Evidence, links, or recommended action…"
            value={escSummary}
            onChange={e => setEscSummary(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setMode('none')}>Cancel</Button>
            <Button
              size="sm"
              className="bg-amber-600 text-white hover:bg-amber-700"
              disabled={submitting || escReason.trim().length < 5}
              onClick={() => void handleAction(() => adminCollabAPI.escalateCase(entityType, entityId, {
                toDepartment: escDept,
                minTier: Number(escTier) as 1 | 2 | 3,
                reason: escReason.trim(),
                summary: escSummary.trim(),
              }), 'Escalated to authorized team')}
            >
              Submit Escalation
            </Button>
          </div>
        </div>
      )}

      {/* Manager Take Over Form */}
      {mode === 'takeover' && (
        <div className="space-y-2.5 rounded-lg border border-rose-300 bg-rose-50/40 p-3">
          <p className="text-xs font-semibold text-rose-950">Manager Take Over (audited & notifies previous owner)</p>
          <Input
            className="h-8 text-xs"
            placeholder="Mandatory reason (at least 10 characters)"
            value={takeoverReason}
            onChange={e => setTakeoverReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setMode('none')}>Cancel</Button>
            <Button
              size="sm"
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={submitting || takeoverReason.trim().length < 10}
              onClick={() => void handleAction(() => adminCollabAPI.takeOverCase(entityType, entityId, takeoverReason.trim()), 'Ownership taken over')}
            >
              Confirm Take Over
            </Button>
          </div>
        </div>
      )}

      {/* Tabs: Timeline vs Subject 360 */}
      <div className="flex gap-1 border-b border-[#E2E8EE]">
        <button
          type="button"
          onClick={() => setTab('timeline')}
          className={`px-3 py-1.5 text-xs font-medium ${tab === 'timeline' ? 'border-b-2 border-[#34776F] text-[#286C65]' : 'text-[#64748B] hover:text-[#0F172A]'}`}
        >
          <MessageSquare className="mr-1 inline h-3.5 w-3.5" /> Internal Notes & Timeline ({notes.length})
        </button>
        {subject360 && (
          <button
            type="button"
            onClick={() => setTab('subject')}
            className={`px-3 py-1.5 text-xs font-medium ${tab === 'subject' ? 'border-b-2 border-[#34776F] text-[#286C65]' : 'text-[#64748B] hover:text-[#0F172A]'}`}
          >
            Subject 360° ({subject360.user.name})
          </button>
        )}
      </div>

      {tab === 'timeline' ? (
        <div className="space-y-2.5">
          <div className={`${compact ? 'max-h-44' : 'max-h-60'} space-y-2 overflow-y-auto pr-1`}>
            {notes.length === 0 ? (
              <p className="py-2 text-xs text-[#64748B]">No internal notes or handover events yet.</p>
            ) : (
              notes.map(n => (
                <div
                  key={n.id}
                  className={`rounded-md border px-2.5 py-2 text-xs ${
                    n.kind === 'system'
                      ? 'border-[#E2E8EE] bg-[#F8FAFC] text-[#475569]'
                      : 'border-amber-200 bg-amber-50/70 text-[#0F172A]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#64748B]">
                    <span className="font-semibold text-[#334155]">
                      {n.authorName} · {n.authorDepartment}
                    </span>
                    <span>{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap">{n.content}</p>
                </div>
              ))
            )}
          </div>

          <div className="space-y-1.5">
            {colleagues.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <AtSign className="h-3 w-3 text-[#64748B]" />
                {colleagues.slice(0, 6).map(col => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => insertMention(col)}
                    className="rounded border border-[#E2E8EE] bg-[#FAFBFC] px-1.5 py-0.5 text-[11px] text-[#334155] hover:border-[#34776F] hover:text-[#286C65]"
                  >
                    {col.name.split(/\s+/)[0]}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Textarea
                className="min-h-[54px] text-xs"
                placeholder="Add an internal team note (never visible to customers). Type @Name to notify a colleague."
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
              />
              <Button
                size="sm"
                className="self-end bg-[#34776F] text-white hover:bg-[#286C65]"
                disabled={submitting || !noteText.trim()}
                onClick={() => void handleAddNote()}
              >
                <Send className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      ) : subject360 ? (
        <div className="space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded border border-[#E2E8EE] bg-[#FAFBFC] p-2">
              <p className="text-[11px] text-[#64748B]">Listings</p>
              <p className="font-semibold text-[#0F172A]">{subject360.listingsCount} ({subject360.flaggedListingsCount} flagged)</p>
            </div>
            <div className="rounded border border-[#E2E8EE] bg-[#FAFBFC] p-2">
              <p className="text-[11px] text-[#64748B]">Tickets</p>
              <p className="font-semibold text-[#0F172A]">{subject360.tickets.length}</p>
            </div>
            <div className="rounded border border-[#E2E8EE] bg-[#FAFBFC] p-2">
              <p className="text-[11px] text-[#64748B]">Disputes</p>
              <p className="font-semibold text-[#0F172A]">{subject360.disputes.length}</p>
            </div>
            <div className="rounded border border-[#E2E8EE] bg-[#FAFBFC] p-2">
              <p className="text-[11px] text-[#64748B]">Restrictions</p>
              <p className="font-semibold text-[#0F172A]">{subject360.restrictions.length}</p>
            </div>
          </div>
          {subject360.tickets.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold text-[#334155]">Recent Tickets</p>
              {subject360.tickets.slice(0, 4).map(t => (
                <div key={t.id} className="flex justify-between rounded border border-[#E2E8EE] px-2 py-1">
                  <span className="truncate">{t.subject}</span>
                  <span className="ml-2 shrink-0 text-[#64748B]">{t.status}{t.ownerName ? ` · ${t.ownerName}` : ''}</span>
                </div>
              ))}
            </div>
          )}
          {subject360.restrictions.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold text-rose-700">Active / Past Restrictions</p>
              {subject360.restrictions.map(r => (
                <div key={r.id} className="rounded border border-rose-200 bg-rose-50 px-2 py-1 text-rose-900">
                  <strong>{r.type}</strong> ({r.status}): {r.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

export interface AdminCaseDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: CaseEntityType | null;
  entityId: string | null;
  title?: string;
  onChanged?: () => void;
}

export const AdminCaseDrawer: React.FC<AdminCaseDrawerProps> = ({
  open,
  onOpenChange,
  entityType,
  entityId,
  title,
  onChanged,
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-[#0F172A]">
            {title || 'Case Collaboration'}
          </DialogTitle>
        </DialogHeader>
        {entityType && entityId ? (
          <AdminCasePanel entityType={entityType} entityId={entityId} onChanged={onChanged} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
