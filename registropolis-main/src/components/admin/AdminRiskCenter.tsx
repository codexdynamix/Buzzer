import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, Plus, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import { downloadCsv } from '@/lib/csvExport';
import type { RiskRule } from '@/types/adminTypes';
import { AdminMetric, AdminPage, AdminPanel, AdminState } from './AdminPage';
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

interface RiskSignals {
  sharedPhoneClusters: Array<{ phoneMasked: string; count: number; accounts: Array<{ id: string; name: string }> }>;
  duplicateTitles: Array<{ title: string; count: number; listingIds: string[] }>;
  highRiskListings: Array<{ id: string; title: string; section: string; status: string; riskScore: number; riskFlags: string[] }>;
  messageAlerts: Array<{ id: string; chatId: string; senderId: string; snippet: string; timestamp: string }>;
}

const SEVERITY_STYLE: Record<RiskRule['severity'], string> = {
  low: 'bg-[#F1F3F6] text-[#66798D]',
  medium: 'bg-[#FFF3D7] text-[#806221]',
  high: 'bg-[#FCECE9] text-[#A14635]',
};

export const AdminRiskCenter: React.FC = () => {
  const [subTab, setSubTab] = useState<'signals' | 'rules'>('signals');
  const [rules, setRules] = useState<RiskRule[]>([]);
  const [signals, setSignals] = useState<RiskSignals>({
    sharedPhoneClusters: [],
    duplicateTitles: [],
    highRiskListings: [],
    messageAlerts: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RiskRule | null>(null);

  const [form, setForm] = useState<{
    name: string;
    type: RiskRule['type'];
    pattern: string;
    severity: RiskRule['severity'];
    action: RiskRule['action'];
    enabled: boolean;
  }>({
    name: '',
    type: 'keyword',
    pattern: '',
    severity: 'medium',
    action: 'flag',
    enabled: true,
  });

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [rulesRes, signalsRes] = await Promise.all([
        adminBackofficeAPI.getRiskRules(),
        adminBackofficeAPI.getRiskSignals(),
      ]);
      setRules(Array.isArray(rulesRes.rules) ? rulesRes.rules : []);
      if (signalsRes.signals) setSignals(signalsRes.signals as RiskSignals);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load risk center');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleRule = async (rule: RiskRule) => {
    try {
      await adminBackofficeAPI.updateRiskRule(rule.id, { enabled: !rule.enabled });
      toast.success(rule.enabled ? 'Risk rule disabled' : 'Risk rule enabled');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update risk rule');
    }
  };

  const createRule = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.name.trim() || !form.pattern.trim()) {
      toast.error('Rule name and pattern are required');
      return;
    }
    try {
      setIsSaving(true);
      await adminBackofficeAPI.createRiskRule({
        name: form.name.trim(),
        type: form.type,
        pattern: form.pattern.trim(),
        severity: form.severity,
        action: form.action,
        enabled: form.enabled,
      });
      toast.success('Risk rule created');
      setDialogOpen(false);
      setForm({ name: '', type: 'keyword', pattern: '', severity: 'medium', action: 'flag', enabled: true });
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create risk rule');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsSaving(true);
      await adminBackofficeAPI.deleteRiskRule(deleteTarget.id);
      toast.success('Risk rule removed');
      setDeleteTarget(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete rule');
    } finally {
      setIsSaving(false);
    }
  };

  const totalSignals =
    signals.sharedPhoneClusters.length +
    signals.duplicateTitles.length +
    signals.highRiskListings.length +
    signals.messageAlerts.length;

  const exportRiskCsv = () => {
    const rows: Array<Array<unknown>> = [
      ...signals.highRiskListings.map(item => [
        'high_risk_listing',
        item.id,
        item.title,
        item.section,
        item.status,
        item.riskScore,
        item.riskFlags.join('; '),
      ]),
      ...signals.duplicateTitles.map(dup => [
        'duplicate_title',
        dup.listingIds.join('; '),
        dup.title,
        '',
        '',
        dup.count,
        '',
      ]),
      ...signals.sharedPhoneClusters.map(cluster => [
        'shared_phone_cluster',
        cluster.accounts.map(a => a.id).join('; '),
        cluster.phoneMasked,
        '',
        '',
        cluster.count,
        cluster.accounts.map(a => a.name).join('; '),
      ]),
      ...signals.messageAlerts.map(alert => [
        'message_alert',
        alert.chatId,
        alert.snippet,
        '',
        alert.timestamp,
        '',
        alert.senderId,
      ]),
    ];
    downloadCsv(
      `buzzer-risk-signals-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Signal Type', 'Reference IDs', 'Summary', 'Vertical', 'Status / Timestamp', 'Score / Count', 'Details'],
      rows,
    );
    toast.success(`Exported ${rows.length} risk signals to CSV`);
  };

  return (
    <AdminPage
      eyebrow="Trust & Compliance"
      title="Risk & fraud center"
      description="Monitor automated anti-scam signals (shared phone clusters, duplicate listings, high-risk scores, keyword alerts) and manage scoring rules."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#E2E8EE] bg-white p-1">
            <button
              type="button"
              onClick={() => setSubTab('signals')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'signals' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              Signals ({totalSignals})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('rules')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                subTab === 'rules' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
              }`}
            >
              Risk Rules ({rules.length})
            </button>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={exportRiskCsv} disabled={totalSignals === 0}>
            <Download size={14} className="mr-1" /> Export CSV
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label="Refresh risk center" onClick={() => void loadData()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Shared phone clusters" value={signals.sharedPhoneClusters.length} detail="Possible multi-accounting" />
        <AdminMetric label="Duplicate titles" value={signals.duplicateTitles.length} detail="Repeated listing copy" />
        <AdminMetric label="High-risk listings" value={signals.highRiskListings.length} detail="Score ≥ 35 or flagged" />
        <AdminMetric label="Message keyword alerts" value={signals.messageAlerts.length} detail="Recent chat rule matches" />
      </div>

      {isLoading ? (
        <AdminPanel><AdminState title="Scanning risk signals" description="Analyzing accounts, listings, and recent messages." /></AdminPanel>
      ) : subTab === 'signals' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <AdminPanel title="Shared phone clusters" description="Multiple accounts sharing the same normalized phone number (masked).">
            {signals.sharedPhoneClusters.length === 0 ? (
              <AdminState title="No shared phone clusters" description="No duplicate phone patterns detected." kind="success" />
            ) : (
              <div className="space-y-2">
                {signals.sharedPhoneClusters.map(cluster => (
                  <div key={cluster.phoneMasked} className="rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-[#243447]">{cluster.phoneMasked}</span>
                      <Badge variant="outline" className="bg-[#FCECE9] text-[#A14635]">{cluster.count} accounts</Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {cluster.accounts.map(acc => (
                        <Badge key={acc.id} variant="secondary" className="text-[10px]">{acc.name}</Badge>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AdminPanel>

          <AdminPanel title="High-risk listings" description="Listings scoring 35+ or manually flagged for review.">
            {signals.highRiskListings.length === 0 ? (
              <AdminState title="No high-risk listings" description="All recent listings scored below threshold." kind="success" />
            ) : (
              <div className="space-y-2">
                {signals.highRiskListings.map(item => (
                  <div key={item.id} className="rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#243447]">{item.title}</span>
                      <span className="shrink-0 font-bold text-[#A14635]">{item.riskScore}/100</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-[10px]">{item.section}</Badge>
                      <Badge variant="secondary" className="text-[10px]">{item.status}</Badge>
                      {item.riskFlags.map(flag => (
                        <span key={flag} className="rounded bg-[#FFF3D7] px-1.5 py-0.5 text-[10px] text-[#806221]">{flag}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AdminPanel>

          <AdminPanel title="Duplicate listing titles" description="Repeated titles across the catalog that may indicate spam.">
            {signals.duplicateTitles.length === 0 ? (
              <AdminState title="No duplicate titles" description="Catalog titles look unique." kind="success" />
            ) : (
              <div className="space-y-2">
                {signals.duplicateTitles.map(dup => (
                  <div key={dup.title} className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-3 text-xs">
                    <span className="truncate font-medium text-[#243447]">{dup.title}</span>
                    <Badge variant="outline" className="shrink-0 text-[10px]">{dup.count} listings</Badge>
                  </div>
                ))}
              </div>
            )}
          </AdminPanel>

          <AdminPanel title="Message keyword alerts" description="Recent message snippets matching scam or off-platform redirect rules.">
            {signals.messageAlerts.length === 0 ? (
              <AdminState title="No keyword alerts" description="No recent chat messages matched active rules." kind="success" />
            ) : (
              <div className="space-y-2">
                {signals.messageAlerts.map(alert => (
                  <div key={alert.id} className="rounded-lg border border-[#F2D1C9] bg-[#FFF8F6] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[#A14635]">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <AlertTriangle size={12} /> Chat {alert.chatId}
                      </span>
                      <span className="text-[10px]">{new Date(alert.timestamp).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-[#425467]">{alert.snippet}</p>
                  </div>
                ))}
              </div>
            )}
          </AdminPanel>
        </div>
      ) : (
        <AdminPanel
          title="Automated risk rules"
          description="Rules automatically evaluate new and updated listings and scan chat alerts."
          actions={
            <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
              <Plus size={14} className="mr-1" /> New rule
            </Button>
          }
        >
          {rules.length === 0 ? (
            <AdminState
              title="No risk rules configured"
              description="Add keyword, off-platform contact, velocity, or price anomaly rules."
              action={<Button type="button" size="sm" onClick={() => setDialogOpen(true)}><ShieldAlert size={14} className="mr-1" /> Create rule</Button>}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Rule</th>
                    <th className="px-3 py-2.5 font-semibold">Type</th>
                    <th className="px-3 py-2.5 font-semibold">Pattern</th>
                    <th className="px-3 py-2.5 font-semibold">Severity</th>
                    <th className="px-3 py-2.5 font-semibold">Action</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {rules.map(rule => (
                    <tr key={rule.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3 font-semibold text-[#243447]">{rule.name}</td>
                      <td className="px-3 py-3"><Badge variant="outline" className="text-[10px]">{rule.type}</Badge></td>
                      <td className="max-w-xs truncate px-3 py-3 font-mono text-[11px] text-[#526273]">{rule.pattern}</td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${SEVERITY_STYLE[rule.severity]}`}>
                          {rule.severity}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">{rule.action}</td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button type="button" size="sm" variant={rule.enabled ? 'outline' : 'default'} onClick={() => void toggleRule(rule)}>
                            {rule.enabled ? 'Disable' : 'Enable'}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete rule ${rule.name}`}
                            onClick={() => setDeleteTarget(rule)}
                          >
                            <Trash2 size={14} className="text-red-600" />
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
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create risk rule</DialogTitle>
            <DialogDescription>Patterns for keyword/contact rules accept comma-separated terms. Velocity/price rules take a number.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void createRule(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Rule name</span>
              <Input value={form.name} onChange={event => setForm(p => ({ ...p, name: event.target.value }))} required placeholder="Suspicious gift card solicitation" />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Type</span>
                <select value={form.type} onChange={event => setForm(p => ({ ...p, type: event.target.value as RiskRule['type'] }))} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="keyword">Keyword</option>
                  <option value="off_platform_contact">Off-platform contact</option>
                  <option value="price_anomaly">Price anomaly</option>
                  <option value="velocity">Velocity (/24h)</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Severity</span>
                <select value={form.severity} onChange={event => setForm(p => ({ ...p, severity: event.target.value as RiskRule['severity'] }))} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Action</span>
                <select value={form.action} onChange={event => setForm(p => ({ ...p, action: event.target.value as RiskRule['action'] }))} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                  <option value="flag">Flag</option>
                  <option value="hold_review">Hold review</option>
                  <option value="alert">Alert</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Pattern</span>
              <Input value={form.pattern} onChange={event => setForm(p => ({ ...p, pattern: event.target.value }))} required placeholder="gift card, crypto only" />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSaving}>Create rule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete risk rule?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.name}" will be removed from automated scoring.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={event => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              Delete rule
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminRiskCenter;
