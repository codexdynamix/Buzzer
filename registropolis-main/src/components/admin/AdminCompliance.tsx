import React, { useCallback, useEffect, useState } from 'react';
import { Download, MessageSquare, Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import type { GdprRequest } from '@/types/adminTypes';
import { AdminMetric, AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { AdminCaseDrawer } from './AdminCaseDrawer';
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

const STATUS_STYLE: Record<GdprRequest['status'], string> = {
  pending: 'bg-[#FFF3D7] text-[#806221]',
  in_progress: 'bg-[#EEF2F8] text-[#4C5C6D]',
  completed: 'bg-[#EFF6F4] text-[#34776F]',
  rejected: 'bg-[#FCECE9] text-[#A14635]',
};

export const AdminCompliance: React.FC = () => {
  const [requests, setRequests] = useState<GdprRequest[]>([]);
  const [consentSummary, setConsentSummary] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [newOpen, setNewOpen] = useState(false);
  const [formUserId, setFormUserId] = useState('');
  const [formType, setFormType] = useState<GdprRequest['type']>('export');
  const [formReason, setFormReason] = useState('');

  const [exportUserId, setExportUserId] = useState('');
  const [processTarget, setProcessTarget] = useState<GdprRequest | null>(null);
  const [processStatus, setProcessStatus] = useState<GdprRequest['status']>('in_progress');
  const [processNote, setProcessNote] = useState('');
  const [collabTarget, setCollabTarget] = useState<GdprRequest | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await adminBackofficeAPI.getGdprRequests();
      setRequests(Array.isArray(response.requests) ? response.requests : []);
      setConsentSummary((response as { consentSummary?: Record<string, number> }).consentSummary ?? {});
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load compliance queue');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const submitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formUserId.trim()) {
      toast.error('User ID is required');
      return;
    }
    try {
      setIsSaving(true);
      await adminBackofficeAPI.createGdprRequest({
        userId: formUserId.trim(),
        type: formType,
        reason: formReason.trim(),
      });
      toast.success(
        formType === 'erasure'
          ? 'Erasure request logged and sent to Four-Eyes Approvals'
          : 'Data export request logged',
      );
      setNewOpen(false);
      setFormUserId('');
      setFormReason('');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create request');
    } finally {
      setIsSaving(false);
    }
  };

  const saveProcessing = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!processTarget) return;
    try {
      setIsSaving(true);
      await adminBackofficeAPI.updateGdprRequest(processTarget.id, {
        status: processStatus,
        note: processNote.trim(),
      });
      toast.success(
        processTarget.type === 'erasure' && processStatus === 'completed'
          ? 'Account anonymized and erasure request completed'
          : 'Compliance request updated',
      );
      setProcessTarget(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update request');
    } finally {
      setIsSaving(false);
    }
  };

  const downloadBundle = async (userId: string) => {
    const cleanId = userId.trim();
    if (!cleanId) {
      toast.error('Enter a user ID to export');
      return;
    }
    try {
      setIsSaving(true);
      const response = await adminBackofficeAPI.exportUserBundle(cleanId);
      const bundle = (response as { bundle?: unknown }).bundle;
      if (!bundle) throw new Error('No export bundle returned');
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `buzzer-gdpr-export-${cleanId}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      toast.success('User data export downloaded');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export user data');
    } finally {
      setIsSaving(false);
    }
  };

  const pendingCount = requests.filter(r => r.status === 'pending' || r.status === 'in_progress').length;
  const optedInCount = consentSummary.opted_in ?? consentSummary.granted ?? 0;
  const optedOutCount = consentSummary.opted_out ?? consentSummary.denied ?? 0;

  return (
    <AdminPage
      eyebrow="Trust & Compliance"
      title="Privacy & GDPR center"
      description="Manage user data export and erasure requests, inspect marketing consent posture, and generate auditable personal data bundles. Erasure requests automatically route through Four-Eyes Approvals."
      actions={
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label="Refresh compliance" onClick={() => void loadData()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </Button>
          <Button type="button" size="sm" onClick={() => setNewOpen(true)}>
            <Plus size={14} className="mr-1" /> Log request
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Open requests" value={pendingCount} detail="Pending or in progress" />
        <AdminMetric label="Completed" value={requests.filter(r => r.status === 'completed').length} detail="Processed requests" />
        <AdminMetric label="Marketing opt-in" value={optedInCount} detail="CRM consent profiles" />
        <AdminMetric label="Marketing opt-out" value={optedOutCount} detail="Suppressed from outreach" />
      </div>

      <AdminPanel title="Direct data export bundle" description="Download a JSON archive of a user's profile, listings, orders, tickets, and message count. Every export is audit-logged.">
        <form
          onSubmit={event => {
            event.preventDefault();
            void downloadBundle(exportUserId);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            value={exportUserId}
            onChange={event => setExportUserId(event.target.value)}
            placeholder="Enter user account ID…"
            aria-label="User account ID for export"
            className="h-9 max-w-sm text-xs"
          />
          <Button type="submit" size="sm" disabled={isSaving || !exportUserId.trim()}>
            <Download size={14} className="mr-1.5" /> Export JSON bundle
          </Button>
        </form>
      </AdminPanel>

      <AdminPanel title="Data subject requests" description="Completing an erasure request anonymizes the account profile immediately.">
        {isLoading ? (
          <AdminTableSkeleton rows={5} cols={6} />
        ) : requests.length === 0 ? (
          <AdminState title="No compliance requests" description="Export and erasure requests will appear here." kind="success" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[11px] uppercase tracking-wide text-[#526273]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Account</th>
                  <th className="px-3 py-2.5 font-semibold">Type</th>
                  <th className="px-3 py-2.5 font-semibold">Reason / note</th>
                  <th className="px-3 py-2.5 font-semibold">Requested</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {requests.map(req => (
                  <tr key={req.id} className="hover:bg-[#FAFCFC]">
                    <td className="px-3 py-3">
                      <div className="font-semibold text-[#243447]">{req.userName || req.userId}</div>
                      <div className="mt-0.5 text-[11px] text-[#5E6D7E]">{req.userEmail || req.userId}</div>
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="outline" className="text-[11px]">{req.type}</Badge>
                    </td>
                    <td className="max-w-xs px-3 py-3 text-[#526273]">
                      <div className="truncate">{req.reason || '—'}</div>
                      {req.note && <div className="truncate text-[11px] text-[#5E6D7E]">Note: {req.note}</div>}
                    </td>
                    <td className="px-3 py-3 text-[#66798D]">{new Date(req.requestedAt).toLocaleDateString()}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-semibold ${STATUS_STYLE[req.status]}`}>
                        {req.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {req.type === 'export' && (
                          <Button type="button" size="sm" variant="ghost" onClick={() => void downloadBundle(req.userId)} title="Download bundle">
                            <Download size={14} />
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setCollabTarget(req)}
                          title="Collaborate, claim, or escalate"
                        >
                          <MessageSquare size={14} />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setProcessTarget(req);
                            setProcessStatus(req.status);
                            setProcessNote(req.note || '');
                          }}
                        >
                          <ShieldCheck size={13} className="mr-1" /> Process
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log GDPR request</DialogTitle>
            <DialogDescription>Erasure requests automatically create a Four-Eyes approval item for peer review.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void submitRequest(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>User ID</span>
              <Input value={formUserId} onChange={event => setFormUserId(event.target.value)} required placeholder="Account ID" />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Request type</span>
              <select
                value={formType}
                onChange={event => setFormType(event.target.value as GdprRequest['type'])}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="export">Data export</option>
                <option value="erasure">Right to erasure (anonymize)</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Reason</span>
              <textarea
                value={formReason}
                onChange={event => setFormReason(event.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Ticket ID or request reference…"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>Create request</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!processTarget} onOpenChange={open => { if (!open) setProcessTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Process {processTarget?.type} request</DialogTitle>
            <DialogDescription>
              {processTarget?.type === 'erasure'
                ? 'Setting status to Completed will anonymize the user profile immediately.'
                : 'Update status and record fulfillment notes.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void saveProcessing(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Status</span>
              <select
                value={processStatus}
                onChange={event => setProcessStatus(event.target.value as GdprRequest['status'])}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="pending">Pending</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Compliance note</span>
              <textarea
                value={processNote}
                onChange={event => setProcessNote(event.target.value)}
                rows={3}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProcessTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>Save status</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AdminCaseDrawer
        open={Boolean(collabTarget)}
        onOpenChange={open => { if (!open) setCollabTarget(null); }}
        entityType="gdpr"
        entityId={collabTarget?.id ?? ''}
        title={collabTarget ? `GDPR ${collabTarget.type}: ${collabTarget.userName || collabTarget.userId}` : 'GDPR request'}
        onChanged={() => void loadData()}
      />
    </AdminPage>
  );
};

export default AdminCompliance;
