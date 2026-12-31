import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Inbox,
  RefreshCw,
  UserCheck,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminCardSkeleton, AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { AdminGovernanceAudit } from './AdminGovernanceAudit';
import { adminCollabAPI } from '@/services/apiService';
import type { MyQueueItem, MyQueueResponse, WorkloadStaffRow } from '@/types/adminTypes';

const SLA_STYLES: Record<string, string> = {
  breached: 'bg-rose-100 text-rose-800 border-rose-200',
  at_risk: 'bg-amber-100 text-amber-800 border-amber-200',
  paused: 'bg-slate-100 text-slate-600 border-slate-200',
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const AVAIL_DOT: Record<string, string> = {
  online: 'bg-emerald-500',
  busy: 'bg-rose-500',
  away: 'bg-amber-400',
  off_shift: 'bg-slate-400',
};

export const AdminMyQueue: React.FC = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<MyQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminCollabAPI.getMyQueue();
      if (!res.success) throw new Error(res.message || 'Could not load queue');
      setData({
        assignedToMe: res.assignedToMe ?? [],
        pendingHandoversForMe: res.pendingHandoversForMe ?? [],
        pendingHandoversByMe: res.pendingHandoversByMe ?? [],
        escalationsForMyScope: res.escalationsForMyScope ?? [],
        unassignedInMyDept: res.unassignedInMyDept ?? [],
        slaAtRisk: res.slaAtRisk ?? [],
        summary: res.summary ?? {
          assignedToMe: 0,
          pendingHandoversForMe: 0,
          escalationsForMyScope: 0,
          unassignedInMyDept: 0,
          slaAtRisk: 0,
          unreadNotifications: 0,
        },
      });
    } catch (err: any) {
      setError(err?.message || 'Could not load your queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const respondHandover = async (id: string, decision: 'accept' | 'decline') => {
    setBusyId(id);
    try {
      const res = await adminCollabAPI.respondToHandover(id, decision);
      if (!res.success) throw new Error(res.message || 'Action failed');
      toast.success(decision === 'accept' ? 'Accepted — case is now yours' : 'Request declined');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const claimItem = async (item: MyQueueItem) => {
    setBusyId(item.entityId);
    try {
      const res = await adminCollabAPI.claimCase(item.entityType, item.entityId);
      if (!res.success) throw new Error(res.message || 'Could not claim item');
      toast.success('Claimed into your queue');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not claim item');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminPage
      eyebrow="Staff workspace"
      title="My Queue"
      description="Everything assigned to you, waiting for your acceptance, escalated to your authority level, or nearing SLA."
      actions={(
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      )}
    >
      {error && <AdminState title="Could not load My Queue" description={error} />}
      {!data && loading && (
        <div className="space-y-4">
          <AdminCardSkeleton count={4} />
          <AdminTableSkeleton rows={5} cols={4} />
        </div>
      )}

      {data && (
        <div className="space-y-5">
          {/* Summary strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Assigned to me', value: data.summary.assignedToMe, tone: 'text-[#0F172A]' },
              { label: 'Handovers waiting', value: data.summary.pendingHandoversForMe, tone: data.summary.pendingHandoversForMe ? 'text-indigo-700' : 'text-[#0F172A]' },
              { label: 'Escalations', value: data.summary.escalationsForMyScope, tone: data.summary.escalationsForMyScope ? 'text-amber-700' : 'text-[#0F172A]' },
              { label: 'SLA at risk', value: data.summary.slaAtRisk, tone: data.summary.slaAtRisk ? 'text-rose-700' : 'text-[#0F172A]' },
              { label: 'Dept unassigned', value: data.summary.unassignedInMyDept, tone: 'text-[#286C65]' },
            ].map(card => (
              <div key={card.label} className="rounded-lg border border-[#E2E8EE] bg-white p-3">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#64748B]">{card.label}</p>
                <p className={`mt-1 text-2xl font-bold tabular-nums ${card.tone}`}>{card.value}</p>
              </div>
            ))}
          </div>

          {/* Pending Handovers for Me */}
          {data.pendingHandoversForMe.length > 0 && (
            <AdminPanel title="Pending Handovers Waiting for Your Response">
              <div className="divide-y divide-[#E2E8EE]">
                {data.pendingHandoversForMe.map(h => (
                  <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A]">{h.entityTitle}</p>
                      <p className="text-xs text-[#64748B]">
                        From <strong>{h.fromUserName}</strong> ({h.fromDepartment}) · {h.reason}
                      </p>
                      {h.summary && <p className="mt-0.5 text-xs text-[#475569]">{h.summary}</p>}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" className="bg-[#34776F] text-white hover:bg-[#286C65]" disabled={busyId === h.id} onClick={() => void respondHandover(h.id, 'accept')}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Accept
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === h.id} onClick={() => void respondHandover(h.id, 'decline')}>
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </AdminPanel>
          )}

          {/* Escalations for My Authority */}
          {data.escalationsForMyScope.length > 0 && (
            <AdminPanel title="Escalations Requiring Your Authority">
              <div className="divide-y divide-[#E2E8EE]">
                {data.escalationsForMyScope.map(e => (
                  <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <ArrowUpRight className="h-4 w-4 text-amber-600" />
                        <p className="text-sm font-semibold text-[#0F172A]">{e.entityTitle}</p>
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          Tier {e.toMinTier ?? 2}+ · {e.toDepartmentLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        Escalated by <strong>{e.fromUserName}</strong>: {e.reason}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" className="bg-amber-600 text-white hover:bg-amber-700" disabled={busyId === e.id} onClick={() => void respondHandover(e.id, 'accept')}>
                        Take Ownership
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => navigate(`/admin?tab=${e.entityType === 'ticket' ? 'support&ticket=' + encodeURIComponent(e.entityId) : e.entityType === 'dispute' ? 'orders' : 'moderation'}`)}>
                        Inspect <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </AdminPanel>
          )}

          {/* SLA At-Risk */}
          {data.slaAtRisk.length > 0 && (
            <AdminPanel title="SLA At-Risk & Breached">
              <div className="divide-y divide-[#E2E8EE]">
                {data.slaAtRisk.map(item => (
                  <div key={`${item.entityType}-${item.entityId}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className={`h-3.5 w-3.5 ${item.slaState === 'breached' ? 'text-rose-600' : 'text-amber-500'}`} />
                        <span className="truncate text-sm font-medium text-[#0F172A]">{item.title}</span>
                        {item.slaLabel && (
                          <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${SLA_STYLES[item.slaState ?? 'ok']}`}>
                            {item.slaLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B]">
                        Owner: {item.ownerName ? `${item.ownerName} (${item.ownerDepartment})` : 'Unassigned'}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => navigate(item.href)}>
                      Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </AdminPanel>
          )}

          {/* Assigned to Me & Unassigned in Dept */}
          <div className="grid gap-5 lg:grid-cols-2">
            <AdminPanel title="Assigned to Me">
              {data.assignedToMe.length === 0 ? (
                <div className="flex items-center gap-2 py-4 text-xs text-[#64748B]">
                  <Inbox className="h-4 w-4" /> Your personal queue is clear. Claim an item from your department queue to begin.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8EE]">
                  {data.assignedToMe.map(item => (
                    <div key={`${item.entityType}-${item.entityId}`} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#0F172A]">{item.title}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                          <span className="uppercase">{item.entityType}</span>
                          <span>·</span>
                          <span>{item.status.replace(/_/g, ' ')}</span>
                          {item.slaLabel && (
                            <span className={`rounded border px-1.5 py-0.25 text-[11px] font-medium ${SLA_STYLES[item.slaState ?? 'ok']}`}>
                              <Clock className="mr-0.5 inline h-2.5 w-2.5" />{item.slaLabel}
                            </span>
                          )}
                        </div>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => navigate(item.href)}>Open</Button>
                    </div>
                  ))}
                </div>
              )}
            </AdminPanel>

            <AdminPanel title="Unassigned in Your Department">
              {data.unassignedInMyDept.length === 0 ? (
                <div className="flex items-center gap-2 py-4 text-xs text-[#64748B]">
                  <Users className="h-4 w-4" /> No unclaimed items in your department queue.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8EE]">
                  {data.unassignedInMyDept.map(item => (
                    <div key={`${item.entityType}-${item.entityId}`} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#0F172A]">{item.title}</p>
                        <p className="text-[11px] text-[#64748B]">
                          <span className="uppercase">{item.entityType}</span> · {item.subtitle || item.status}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" className="bg-[#34776F] text-white hover:bg-[#286C65]" disabled={busyId === item.entityId} onClick={() => void claimItem(item)}>
                          <UserCheck className="mr-1 h-3.5 w-3.5" /> Claim
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AdminPanel>
          </div>
        </div>
      )}
    </AdminPage>
  );
};

export const AdminWorkloadPanel: React.FC = () => {
  const [rows, setRows] = useState<WorkloadStaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [viewMode, setViewMode] = useState<'workload' | 'audit'>('workload');
  const [error, setError] = useState<string | null>(null);
  const [deptFilter, setDeptFilter] = useState('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminCollabAPI.getWorkload();
      if (!res.success) throw new Error(res.message || 'Could not load workload data');
      setRows(res.rows ?? []);
    } catch (err: any) {
      setError(err?.message || 'Could not load workload data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const departments = [...new Map(rows.map(r => [r.department, r.departmentLabel])).entries()];
  const visible = deptFilter === 'all' ? rows : rows.filter(r => r.department === deptFilter);
  const totals = visible.reduce(
    (acc, r) => ({
      open: acc.open + r.totalOpen,
      breached: acc.breached + r.slaBreached,
      resolved: acc.resolved + r.resolvedTickets,
    }),
    { open: 0, breached: 0, resolved: 0 },
  );

  const handleSlaSweep = async () => {
    setSweeping(true);
    try {
      const res = await adminCollabAPI.runSlaSweep();
      toast.success(res.message || 'SLA sweep completed');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'SLA sweep failed');
    } finally {
      setSweeping(false);
    }
  };

  return (
    <AdminPage
      eyebrow="Operations & SLAs"
      title="Team Workload & SLAs"
      description="Monitor live ownership load, SLA breaches, first-response speed, handovers, and the governance audit trail."
      actions={(
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#E2E8EE] bg-[#F7F9FA] p-0.5">
            <Button size="sm" variant={viewMode === 'workload' ? 'default' : 'ghost'} onClick={() => setViewMode('workload')}>
              Workload
            </Button>
            <Button size="sm" variant={viewMode === 'audit' ? 'default' : 'ghost'} onClick={() => setViewMode('audit')}>
              Governance Audit
            </Button>
          </div>
          {viewMode === 'workload' && (
            <>
              <select
                className="h-9 rounded-md border border-[#E2E8EE] bg-white px-2.5 text-xs text-[#0F172A]"
                value={deptFilter}
                onChange={e => setDeptFilter(e.target.value)}
              >
                <option value="all">All departments</option>
                {departments.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
              <Button variant="outline" size="sm" onClick={() => void handleSlaSweep()} disabled={sweeping}>
                <Zap className={`mr-1.5 h-3.5 w-3.5 text-amber-600 ${sweeping ? 'animate-pulse' : ''}`} /> Run SLA Sweep
              </Button>
              <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
              </Button>
            </>
          )}
        </div>
      )}
    >
      {viewMode === 'audit' ? (
        <AdminGovernanceAudit />
      ) : error ? (
        <AdminState title="Restricted view" description={error} />
      ) : loading && rows.length === 0 ? (
        <div className="space-y-4">
          <AdminCardSkeleton count={3} />
          <AdminTableSkeleton rows={5} cols={7} />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#DCE4EC] bg-white p-3.5">
              <p className="text-xs font-medium text-[#526273]">Active Owned Cases</p>
              <p className="mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">{totals.open}</p>
            </div>
            <div className="rounded-xl border border-[#DCE4EC] bg-white p-3.5">
              <p className="text-xs font-medium text-[#526273]">SLA Breaches</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${totals.breached > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{totals.breached}</p>
            </div>
            <div className="rounded-xl border border-[#DCE4EC] bg-white p-3.5">
              <p className="text-xs font-medium text-[#526273]">Tickets Resolved</p>
              <p className="mt-1 text-2xl font-bold text-[#1F5C55] tabular-nums">{totals.resolved}</p>
            </div>
          </div>

          <AdminPanel title="Per-Staff Workload & Response Metrics">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8EE] text-[11px] uppercase tracking-wider text-[#64748B]">
                    <th className="pb-2 pr-3">Staff Member</th>
                    <th className="pb-2 pr-3">Department / Tier</th>
                    <th className="pb-2 pr-3">Tickets</th>
                    <th className="pb-2 pr-3">Disputes</th>
                    <th className="pb-2 pr-3">Listings</th>
                    <th className="pb-2 pr-3">SLA Breach</th>
                    <th className="pb-2 pr-3">Avg 1st Reply</th>
                    <th className="pb-2 pr-3">Handovers</th>
                    <th className="pb-2">Escalations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8EE]">
                  {visible.map(row => (
                    <tr key={row.id} className="hover:bg-[#FAFBFC]">
                      <td className="py-2.5 pr-3 font-medium text-[#0F172A]">
                        <span className={`mr-2 inline-block h-2 w-2 rounded-full ${AVAIL_DOT[row.availability] ?? 'bg-slate-400'}`} />
                        {row.name}
                      </td>
                      <td className="py-2.5 pr-3 text-[#475569]">
                        {row.departmentLabel} · <span className="font-semibold">T{row.staffTier}</span>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">{row.openTickets}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{row.openDisputes}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{row.claimedListings}</td>
                      <td className={`py-2.5 pr-3 tabular-nums font-semibold ${row.slaBreached > 0 ? 'text-rose-700' : 'text-[#64748B]'}`}>{row.slaBreached}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{row.avgFirstResponseHours !== null ? `${row.avgFirstResponseHours}h` : '—'}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{row.handoversSent}</td>
                      <td className="py-2.5 tabular-nums">{row.escalationsSent}</td>
                    </tr>
                  ))}
                  {!loading && visible.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-[#64748B]">No staff members found in this scope.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </AdminPanel>
        </div>
      )}
    </AdminPage>
  );
};
