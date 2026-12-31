import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Plus, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { adminBackofficeAPI } from '@/services/apiService';
import type { ApprovalRequest } from '@/types/adminTypes';
import { AdminMetric, AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const ACTION_LABELS: Record<ApprovalRequest['actionType'], string> = {
  mass_outreach: 'Mass outreach',
  bulk_delete_listings: 'Bulk delete listings',
  permanent_ban: 'Permanent ban',
  gdpr_erasure: 'GDPR erasure',
  legal_policy_publish: 'Publish legal policy',
};

const STATUS_STYLE: Record<ApprovalRequest['status'], string> = {
  pending: 'bg-[#FFF3D7] text-[#806221]',
  approved: 'bg-[#EFF6F4] text-[#34776F]',
  rejected: 'bg-[#FCECE9] text-[#A14635]',
};

export const AdminApprovals: React.FC = () => {
  const { user } = useAuth();
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [newOpen, setNewOpen] = useState(false);
  const [actionType, setActionType] = useState<ApprovalRequest['actionType']>('permanent_ban');
  const [summary, setSummary] = useState('');
  const [targetId, setTargetId] = useState('');

  const [decisionTarget, setDecisionTarget] = useState<{ item: ApprovalRequest; decision: 'approved' | 'rejected' } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [breakGlass, setBreakGlass] = useState(false);

  const loadApprovals = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await adminBackofficeAPI.getApprovals();
      setApprovals(Array.isArray(response.approvals) ? response.approvals : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load approval queue');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
    const handleLiveUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ module?: string }>).detail;
      if (detail?.module === 'approvals') {
        void loadApprovals();
      }
    };
    window.addEventListener('admin:queue_updated', handleLiveUpdate);
    return () => window.removeEventListener('admin:queue_updated', handleLiveUpdate);
  }, [loadApprovals]);

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (summary.trim().length < 5) {
      toast.error('Provide a clear justification (at least 5 characters)');
      return;
    }
    try {
      setIsSaving(true);
      await adminBackofficeAPI.requestApproval({
        actionType,
        summary: summary.trim(),
        targetId: targetId.trim() || undefined,
      });
      toast.success('Approval request submitted');
      setNewOpen(false);
      setSummary('');
      setTargetId('');
      await loadApprovals();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not submit request');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDecision = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!decisionTarget) return;
    const isSelf = decisionTarget.item.requestedBy === user?.id;
    if (isSelf && user?.staffRole === 'superadmin' && (!breakGlass || decisionNote.trim().length < 20)) {
      toast.error('Self-approval requires break-glass confirmation and a 20+ character justification.');
      return;
    }
    try {
      setIsSaving(true);
      await adminBackofficeAPI.decideApproval(
        decisionTarget.item.id,
        decisionTarget.decision,
        decisionNote.trim(),
        isSelf && breakGlass,
      );
      toast.success(`Request ${decisionTarget.decision}`);
      setDecisionTarget(null);
      setDecisionNote('');
      setBreakGlass(false);
      await loadApprovals();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not record decision');
    } finally {
      setIsSaving(false);
    }
  };

  const pendingCount = approvals.filter(a => a.status === 'pending').length;

  return (
    <AdminPage
      eyebrow="Trust & Compliance"
      title="Four-eyes approvals"
      description="Maker-checker authorization queue for high-impact actions such as permanent bans, bulk deletions, mass outreach, and GDPR erasures. Non-superadmin requesters cannot approve their own requests."
      actions={
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label="Refresh approvals" onClick={() => void loadApprovals()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </Button>
          <Button type="button" size="sm" onClick={() => setNewOpen(true)}>
            <Plus size={14} className="mr-1" /> Submit request
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <AdminMetric label="Pending review" value={pendingCount} detail="Awaiting second approver" />
        <AdminMetric label="Approved" value={approvals.filter(a => a.status === 'approved').length} detail="Cleared for execution" />
        <AdminMetric label="Rejected" value={approvals.filter(a => a.status === 'rejected').length} detail="Blocked during review" />
      </div>

      <AdminPanel title="Authorization queue" description="Every request and decision is permanently logged.">
        {isLoading ? (
          <AdminTableSkeleton rows={5} cols={5} />
        ) : approvals.length === 0 ? (
          <AdminState title="Queue is clear" description="High-impact action requests will appear here for secondary approval." kind="success" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[11px] uppercase tracking-wide text-[#526273]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Action & summary</th>
                  <th className="px-3 py-2.5 font-semibold">Requested by</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Reviewer</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {approvals.map(item => {
                  const isSelfRequest = item.requestedBy === user?.id;
                  const blockedSelfApproval = isSelfRequest && user?.staffRole !== 'superadmin';
                  return (
                    <tr key={item.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[11px]">{ACTION_LABELS[item.actionType] ?? item.actionType}</Badge>
                          {item.breakGlass && (
                            <Badge variant="outline" className="border-rose-200 bg-rose-50 text-[11px] text-rose-700">Break-glass</Badge>
                          )}
                          {item.targetId && <span className="font-mono text-[11px] text-[#5E6D7E]">{item.targetId}</span>}
                        </div>
                        <p className="mt-1 font-medium text-[#243447]">{item.summary}</p>
                        {item.reviewNote && <p className="mt-0.5 text-[11px] text-[#526273]">Note: {item.reviewNote}</p>}
                      </td>
                      <td className="px-3 py-3 text-[#526273]">
                        <div>{item.requestedByName || item.requestedBy}</div>
                        <div className="text-[11px] text-[#5E6D7E]">{new Date(item.createdAt).toLocaleString()}</div>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-semibold ${STATUS_STYLE[item.status]}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">
                        {item.reviewedByName || item.reviewedBy || '—'}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {item.status === 'pending' ? (
                          blockedSelfApproval ? (
                            <span className="text-[11px] text-[#5E6D7E]">Needs second reviewer</span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => { setDecisionTarget({ item, decision: 'approved' }); setDecisionNote(''); }}
                              >
                                <CheckCircle2 size={13} className="mr-1 text-[#34776F]" /> Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => { setDecisionTarget({ item, decision: 'rejected' }); setDecisionNote(''); }}
                              >
                                <XCircle size={13} className="mr-1 text-red-600" /> Reject
                              </Button>
                            </div>
                          )
                        ) : (
                          <span className="text-[11px] text-[#5E6D7E]">Decided</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit approval request</DialogTitle>
            <DialogDescription>Request peer review before executing a high-impact action.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void submitRequest(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Action type</span>
              <select
                value={actionType}
                onChange={event => setActionType(event.target.value as ApprovalRequest['actionType'])}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {Object.entries(ACTION_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Target ID (optional)</span>
              <Input value={targetId} onChange={event => setTargetId(event.target.value)} placeholder="Account or batch ID" />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Justification</span>
              <textarea
                value={summary}
                onChange={event => setSummary(event.target.value)}
                rows={4}
                required
                minLength={5}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Explain why this action is needed and cite evidence…"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>Submit for review</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!decisionTarget} onOpenChange={open => { if (!open) { setDecisionTarget(null); setBreakGlass(false); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{decisionTarget?.decision === 'approved' ? 'Approve request' : 'Reject request'}</DialogTitle>
            <DialogDescription>{decisionTarget?.item.summary}</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void confirmDecision(event)} className="space-y-3">
            {decisionTarget && decisionTarget.item.requestedBy === user?.id && user?.staffRole === 'superadmin' && (
              <label className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
                <input
                  type="checkbox"
                  checked={breakGlass}
                  onChange={e => setBreakGlass(e.target.checked)}
                  className="mt-0.5 accent-rose-600"
                />
                <span>
                  <strong>Break-glass self-approval override.</strong> This bypasses normal peer review, sends an immediate alert to compliance/superadmins, and requires a 20+ character justification below.
                </span>
              </label>
            )}
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>
                {decisionTarget && decisionTarget.item.requestedBy === user?.id && user?.staffRole === 'superadmin'
                  ? 'Justification (min 20 characters)'
                  : 'Review note (optional)'}
              </span>
              <textarea
                value={decisionNote}
                onChange={event => setDecisionNote(event.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Record reviewer rationale…"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setDecisionTarget(null); setBreakGlass(false); }}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>
                Confirm {decisionTarget?.decision === 'approved' ? 'approval' : 'rejection'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
};

export default AdminApprovals;
