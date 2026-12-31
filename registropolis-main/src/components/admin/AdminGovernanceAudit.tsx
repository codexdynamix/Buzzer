import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, ShieldCheck, X, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { adminCollabAPI } from '@/services/apiService';
import type { GovernanceAuditEntry } from '@/types/adminTypes';
import { AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CATEGORY_STYLE: Record<GovernanceAuditEntry['category'], string> = {
  ownership: 'bg-sky-50 text-sky-800 border-sky-200',
  handover: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  escalation: 'bg-rose-50 text-rose-800 border-rose-200',
  approval: 'bg-amber-50 text-amber-800 border-amber-200',
  sla: 'bg-orange-50 text-orange-800 border-orange-200',
  offboarding: 'bg-purple-50 text-purple-800 border-purple-200',
  other: 'bg-slate-50 text-slate-700 border-slate-200',
};

const formatAction = (action: string) =>
  action
    .replace(/^collab_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase());

const summarizeDetails = (details: Record<string, unknown>) => {
  const parts: string[] = [];
  if (details.entityType && details.entityId) {
    parts.push(`${String(details.entityType)}:${String(details.entityId).slice(0, 8)}`);
  }
  if (details.name) parts.push(`Flag: ${String(details.name)}`);
  if (details.reason) parts.push(`Reason: ${String(details.reason)}`);
  if (details.note) parts.push(`Note: ${String(details.note)}`);
  if (details.toDepartment) parts.push(`Dept: ${String(details.toDepartment)}`);
  if (details.slaLabel) parts.push(String(details.slaLabel));
  if (typeof details.count === 'number') parts.push(`Count: ${details.count}`);
  if (typeof details.warningsSent === 'number') parts.push(`Alerts: ${details.warningsSent}`);
  if (typeof details.autoEscalated === 'number') parts.push(`Auto-escalated: ${details.autoEscalated}`);
  if (details.status) parts.push(String(details.status));
  if (details.breakGlass) parts.push('BREAK-GLASS');
  return parts.length > 0 ? parts.join(' · ') : '';
};

const extractDiff = (details: Record<string, unknown>): Array<{ field: string; before: unknown; after: unknown }> => {
  if (!Array.isArray(details.diff)) return [];
  return details.diff.filter(
    (d): d is { field: string; before: unknown; after: unknown } =>
      Boolean(d && typeof d === 'object' && 'field' in d),
  );
};

export const AdminGovernanceAudit: React.FC = () => {
  const [entries, setEntries] = useState<GovernanceAuditEntry[]>([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [error, setError] = useState('');

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminCollabAPI.getGovernanceAudit({ category, search, limit: 120 });
      setEntries(Array.isArray(res.entries) ? res.entries : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load governance audit trail');
    } finally {
      setLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const handleRunSweep = async () => {
    setSweeping(true);
    try {
      const res = await adminCollabAPI.runSlaSweep();
      toast.success(res.message || 'SLA sweep completed');
      await loadAudit();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'SLA sweep failed');
    } finally {
      setSweeping(false);
    }
  };

  return (
    <AdminPanel
      title="Governance & Collaboration Audit Log"
      description="Searchable trail of ownership claims, takeovers, handovers, escalations, break-glass overrides, SLA sweeps, and staff offboardings."
      actions={(
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleRunSweep()} disabled={sweeping}>
            <Zap className={`mr-1.5 h-3.5 w-3.5 text-amber-600 ${sweeping ? 'animate-pulse' : ''}`} />
            Run SLA Sweep
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadAudit()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      )}
    >
      <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(12rem,1fr)_auto_auto]">
        <label className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E6D7E]" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter by action, staff member, case ID, or reason…"
            className="h-9 pl-8 text-xs"
          />
        </label>
        <select
          value={category}
          onChange={e => setCategory(e.target.value)}
          aria-label="Filter audit category"
          className="h-9 rounded-md border border-[#DCE4EC] bg-white px-2.5 text-xs text-[#0F172A]"
        >
          <option value="all">All categories</option>
          <option value="ownership">Ownership & Claims</option>
          <option value="handover">Handovers</option>
          <option value="escalation">Escalations</option>
          <option value="approval">Approvals & Break-Glass</option>
          <option value="sla">SLA Alerts & Sweeps</option>
          <option value="offboarding">Staff, Invites & Offboarding</option>
          <option value="other">System, Flags & Config</option>
        </select>
        {(category !== 'all' || search.trim()) && (
          <Button variant="ghost" size="sm" onClick={() => { setCategory('all'); setSearch(''); }} className="h-9 text-xs text-[#526273]">
            <X className="mr-1 h-3.5 w-3.5" /> Clear
          </Button>
        )}
      </div>

      {error ? (
        <AdminState kind="error" title="Audit log restricted" description={error} />
      ) : loading ? (
        <AdminTableSkeleton rows={6} cols={5} />
      ) : entries.length === 0 ? (
        <AdminState
          kind="success"
          title="No matching governance events"
          description="Claims, takeovers, handovers, escalations, and SLA actions will appear here."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8EE] text-[11px] font-semibold uppercase tracking-wide text-[#526273]">
                <th className="pb-2 pr-3">When</th>
                <th className="pb-2 pr-3">Category</th>
                <th className="pb-2 pr-3">Action</th>
                <th className="pb-2 pr-3">Actor</th>
                <th className="pb-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1F5]">
              {entries.map(entry => (
                <tr key={entry.id} className="hover:bg-[#FAFBFC]">
                  <td className="whitespace-nowrap py-2.5 pr-3 text-[#526273] tabular-nums">
                    {entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '—'}
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant="outline" className={`text-[11px] capitalize ${CATEGORY_STYLE[entry.category]}`}>
                      {entry.category}
                    </Badge>
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-[#0F172A]">
                    <span className="inline-flex items-center gap-1.5">
                      {entry.action.includes('break_glass') && <ShieldCheck className="h-3.5 w-3.5 text-rose-600" />}
                      {formatAction(entry.action)}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-[#334155]">{entry.performedByName || entry.performedBy}</td>
                  <td className="max-w-md py-2.5 text-[#526273]">
                    {(() => {
                      const summary = summarizeDetails(entry.details);
                      const diffs = extractDiff(entry.details);
                      if (!summary && diffs.length === 0) return '—';
                      return (
                        <div className="space-y-1">
                          {summary && <div className="truncate">{summary}</div>}
                          {diffs.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {diffs.map((d, idx) => (
                                <span
                                  key={`${d.field}-${idx}`}
                                  className="inline-flex items-center gap-1 rounded border border-[#DCE4EC] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] text-[#334155]"
                                >
                                  <strong className="font-semibold">{d.field}:</strong>
                                  <span className="text-rose-700 line-through">{String(d.before ?? '—')}</span>
                                  <span>→</span>
                                  <span className="font-medium text-[#1F5C55]">{String(d.after ?? '—')}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminPanel>
  );
};
