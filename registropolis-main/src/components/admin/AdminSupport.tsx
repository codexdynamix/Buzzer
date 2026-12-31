import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supportService } from '@/services/supportService';
import { SupportTicket } from '@/types/supportTypes';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Clock3, Lock, MessageSquare, Search, Send, Wand2, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AdminPage, AdminState, AdminTableSkeleton } from './AdminPage';
import { AdminCasePanel } from './AdminCaseDrawer';
import { AdminSavedViewsBar } from './AdminSavedViewsBar';
import { Input } from '@/components/ui/input';
import { adminCollabAPI } from '@/services/apiService';
import type { SupportMacroItem } from '@/types/adminTypes';

const AVAILABILITY_DOT: Record<string, string> = {
  online: 'bg-emerald-500',
  busy: 'bg-rose-500',
  away: 'bg-amber-400',
  off_shift: 'bg-slate-400',
};

const ticketAgeHours = (createdAt: Date | string) => {
  const createdAtMs = Date.parse(String(createdAt));
  return Number.isFinite(createdAtMs) ? Math.max(0, (Date.now() - createdAtMs) / 3_600_000) : null;
};

const isTicketActive = (status: SupportTicket['status']) =>
  status !== 'resolved' && status !== 'closed';

const AdminSupport = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [macroNextStatus, setMacroNextStatus] = useState<SupportMacroItem['nextStatus']>(undefined);
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAssignee, setBulkAssignee] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // URL-persisted filters
  const statusFilter = searchParams.get('status') || 'active';
  const priorityFilter = searchParams.get('priority') || '';
  const ownerFilter = searchParams.get('owner') || '';
  const search = searchParams.get('q') || '';

  const updateFilter = (key: 'status' | 'priority' | 'owner' | 'q', value: string) => {
    const next = new URLSearchParams(searchParams);
    const isDefault = (key === 'status' && value === 'active') || !value;
    if (isDefault) next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('status');
    next.delete('priority');
    next.delete('owner');
    next.delete('q');
    setSearchParams(next, { replace: true });
  };

  const applySavedView = (params: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    next.delete('status');
    next.delete('priority');
    next.delete('owner');
    next.delete('q');
    for (const key of ['status', 'priority', 'owner', 'q'] as const) {
      const value = params[key];
      if (value && !(key === 'status' && value === 'active')) {
        next.set(key, value);
      }
    }
    setSearchParams(next, { replace: true });
  };

  const activeFilterCount =
    (statusFilter !== 'active' ? 1 : 0) +
    (priorityFilter ? 1 : 0) +
    (ownerFilter ? 1 : 0) +
    (search.trim() ? 1 : 0);

  const { data: macroRes } = useQuery({
    queryKey: ['support-macros'],
    queryFn: () => adminCollabAPI.getSupportMacros(),
    staleTime: 600000,
  });
  const macros: SupportMacroItem[] = macroRes?.macros ?? [];

  const handleAutoAssign = async () => {
    setAutoAssigning(true);
    try {
      const res = await adminCollabAPI.autoAssignTickets();
      toast({
        title: 'Auto-assign complete',
        description: res.message || 'Unassigned tickets routed across online staff.',
      });
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    } catch (err) {
      toast({
        title: 'Could not auto-assign',
        description: err instanceof Error ? err.message : 'Auto-assignment failed',
        variant: 'destructive',
      });
    } finally {
      setAutoAssigning(false);
    }
  };

  const { data: tickets, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['support-tickets'],
    queryFn: () => supportService.getTickets(),
    refetchInterval: 30000,
  });
  const { data: staff = [] } = useQuery({
    queryKey: ['support-staff'],
    queryFn: () => supportService.getStaff(),
    staleTime: 300000,
  });

  const staffNames = useMemo(() => new Map(staff.map(member => [member.id, member.name])), [staff]);
  const selectedTicket = useMemo(
    () => (tickets ?? []).find(t => t.ticketId === selectedTicketId) ?? null,
    [tickets, selectedTicketId],
  );

  // Deep-link URL support: ?tab=support&ticket=...
  useEffect(() => {
    const deepId = searchParams.get('ticket');
    if (deepId && tickets?.some(t => t.ticketId === deepId)) {
      setSelectedTicketId(deepId);
    }
  }, [searchParams, tickets]);

  // Default to internal note when ticket is owned by another colleague
  useEffect(() => {
    if (selectedTicket?.assignedToOtherStaff) {
      setIsInternalNote(true);
    }
  }, [selectedTicket?.ticketId, selectedTicket?.assignedToOtherStaff]);

  const openTicket = (ticketId: string | null) => {
    setSelectedTicketId(ticketId);
    setMacroNextStatus(undefined);
    const next = new URLSearchParams(searchParams);
    if (ticketId) next.set('ticket', ticketId);
    else next.delete('ticket');
    setSearchParams(next, { replace: true });
  };

  const activeTickets = (tickets ?? []).filter(ticket => isTicketActive(ticket.status));
  const visibleTickets = useMemo(() => (tickets ?? [])
    .filter(ticket => statusFilter === 'all' || (statusFilter === 'active'
      ? isTicketActive(ticket.status)
      : ticket.status === statusFilter))
    .filter(ticket => !priorityFilter || ticket.priority === priorityFilter)
    .filter(ticket => !ownerFilter || (ownerFilter === 'unassigned'
      ? !ticket.assignedTo && !ticket.assignedToOtherStaff
      : ticket.assignedTo === ownerFilter))
    .filter(ticket => {
      const query = search.trim().toLocaleLowerCase();
      return !query || ticket.subject.toLocaleLowerCase().includes(query) ||
        ticket.ticketId.toLocaleLowerCase().includes(query) ||
        ticket.category.toLocaleLowerCase().includes(query) ||
        (ticket.ownerName ?? '').toLocaleLowerCase().includes(query);
    })
    .sort((left, right) => {
      const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };
      return priorityRank[left.priority] - priorityRank[right.priority] ||
        Date.parse(String(left.createdAt)) - Date.parse(String(right.createdAt));
    }), [tickets, statusFilter, priorityFilter, ownerFilter, search]);

  const toggleSelectAll = () => {
    if (selectedIds.size === visibleTickets.length && visibleTickets.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleTickets.map(t => t.ticketId)));
    }
  };

  const toggleRow = (ticketId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(ticketId)) next.delete(ticketId);
      else next.add(ticketId);
      return next;
    });
  };

  const runBulkAction = async (updates: { status?: SupportTicket['status']; assignedTo?: string }) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    let updated = 0;
    let skipped = 0;
    try {
      for (const id of Array.from(selectedIds)) {
        const ticket = (tickets ?? []).find(t => t.ticketId === id);
        if (!ticket) continue;
        try {
          await supportService.updateTicket(id, {
            ...updates,
            expectedUpdatedAt: ticket.version,
          });
          updated += 1;
        } catch {
          skipped += 1;
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      setSelectedIds(new Set());
      setBulkAssignee('');
      toast({
        title: 'Bulk update finished',
        description: `Updated ${updated} ticket(s)${skipped ? `; ${skipped} skipped (locked or changed)` : ''}.`,
        variant: skipped && !updated ? 'destructive' : 'default',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const getPriorityColor = (priority: SupportTicket['priority']) => {
    switch (priority) {
      case 'urgent': return 'border-red-200 bg-red-50 text-red-800';
      case 'high': return 'border-orange-200 bg-orange-50 text-orange-800';
      case 'medium': return 'border-amber-200 bg-amber-50 text-amber-900';
      default: return 'border-[#DCE9E6] bg-[#EFF6F4] text-[#1F5C55]';
    }
  };

  const getStatusColor = (status: SupportTicket['status']) => {
    switch (status) {
      case 'open': return 'border-blue-200 bg-blue-50 text-blue-800';
      case 'in_progress': return 'border-amber-200 bg-amber-50 text-amber-900';
      case 'waiting_user': return 'border-slate-200 bg-slate-100 text-slate-700';
      case 'escalated': return 'border-rose-200 bg-rose-50 text-rose-800';
      case 'resolved': return 'border-[#DCE9E6] bg-[#EFF6F4] text-[#1F5C55]';
      default: return 'border-[#E1E7ED] bg-[#F1F3F6] text-[#475569]';
    }
  };

  const handleStatusChange = async (ticket: SupportTicket, newStatus: SupportTicket['status']) => {
    try {
      await supportService.updateTicket(ticket.ticketId, {
        status: newStatus,
        expectedUpdatedAt: ticket.version,
      });
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      toast({
        title: 'Status Updated',
        description: `Ticket status changed to ${newStatus.replace(/_/g, ' ')}`,
      });
    } catch (err) {
      toast({
        title: 'Could not update status',
        description: err instanceof Error ? err.message : 'Ticket update failed',
        variant: 'destructive',
      });
    }
  };

  const handleReply = async () => {
    if (!selectedTicket || !reply.trim()) return;
    try {
      await supportService.addResponse({
        ticketId: selectedTicket.ticketId,
        message: reply.trim(),
        isInternal: isInternalNote,
      });
      const nextStatusToApply = !isInternalNote && macroNextStatus && macroNextStatus !== selectedTicket.status
        ? macroNextStatus
        : undefined;
      if (nextStatusToApply) {
        await supportService.updateTicket(selectedTicket.ticketId, {
          status: nextStatusToApply,
          expectedUpdatedAt: selectedTicket.version,
        });
      }
      setReply('');
      setMacroNextStatus(undefined);
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      toast({
        title: isInternalNote ? 'Internal note added' : 'Response sent',
        description: isInternalNote
          ? 'Saved privately for staff only.'
          : nextStatusToApply
            ? `Reply sent and ticket moved to ${nextStatusToApply.replace(/_/g, ' ')}.`
            : 'Your reply was added to the support ticket.',
      });
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to send support response',
        variant: 'destructive',
      });
    }
  };

  const slaBreachCount = activeTickets.filter(t => t.sla?.state === 'breached').length;
  const slaAtRiskCount = activeTickets.filter(t => t.sla?.state === 'at_risk').length;
  const escalatedCount = activeTickets.filter(t => t.status === 'escalated').length;

  if (isLoading) {
    return (
      <AdminPage eyebrow="Customer care" title="Support tickets" description="Loading priority-based SLAs and ticket queue…">
        <AdminTableSkeleton rows={7} cols={8} />
      </AdminPage>
    );
  }

  if (isError) {
    return (
      <AdminPage eyebrow="Customer care" title="Support tickets">
        <AdminState
          kind="error"
          title="Tickets could not be loaded"
          description={error instanceof Error ? error.message : 'Unknown error'}
          action={<Button variant="outline" onClick={() => void refetch()}>Retry</Button>}
        />
      </AdminPage>
    );
  }

  return (
    <AdminPage
      eyebrow="Customer care"
      title="Support tickets"
      description={`${tickets?.length ?? 0} tickets loaded. Priority-based SLAs pause automatically when waiting on the customer.`}
      actions={(
        <Button
          size="sm"
          variant="outline"
          disabled={autoAssigning}
          onClick={() => void handleAutoAssign()}
        >
          <Wand2 className={`mr-1.5 h-3.5 w-3.5 ${autoAssigning ? 'animate-spin' : ''}`} />
          Auto-assign unassigned
        </Button>
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: 'Active queue', value: activeTickets.length, className: 'text-[#1E293B]' },
          { label: 'SLA breached', value: slaBreachCount, className: slaBreachCount ? 'text-rose-700' : 'text-[#1E293B]' },
          { label: 'SLA at risk', value: slaAtRiskCount, className: slaAtRiskCount ? 'text-amber-700' : 'text-[#1E293B]' },
          { label: 'Escalated', value: escalatedCount, className: escalatedCount ? 'text-rose-700' : 'text-[#1E293B]' },
          { label: 'Unassigned', value: activeTickets.filter(t => !t.assignedTo && !t.assignedToOtherStaff).length, className: 'text-[#1F5C55]' },
        ].map(metric => (
          <div key={metric.label} className="rounded-xl border border-[#DCE4EC] bg-white p-3.5">
            <p className="text-xs font-medium text-[#526273]">{metric.label}</p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${metric.className}`}>{metric.value}</p>
          </div>
        ))}
      </div>

      <div className="space-y-2 rounded-xl border border-[#DCE4EC] bg-white p-3">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_repeat(3,minmax(9rem,auto))_auto]">
          <label className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6D7E]" aria-hidden="true" />
            <Input
              value={search}
              onChange={event => updateFilter('q', event.target.value)}
              className="pl-9"
              placeholder="Search subject, ID, category, owner"
              aria-label="Search support tickets"
            />
          </label>
          <select id="support-status-filter" aria-label="Filter by status" value={statusFilter} onChange={event => updateFilter('status', event.target.value)} className="h-10 rounded-md border border-[#DCE4EC] bg-white px-2.5 text-sm text-[#1E293B]">
            <option value="active">All active</option>
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In progress</option>
            <option value="waiting_user">Waiting on user</option>
            <option value="escalated">Escalated</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select id="support-priority-filter" aria-label="Filter by priority" value={priorityFilter} onChange={event => updateFilter('priority', event.target.value)} className="h-10 rounded-md border border-[#DCE4EC] bg-white px-2.5 text-sm text-[#1E293B]">
            <option value="">All priorities</option>
            <option value="urgent">Urgent (1h / 4h)</option>
            <option value="high">High (4h / 24h)</option>
            <option value="medium">Medium (12h / 48h)</option>
            <option value="low">Low (24h / 72h)</option>
          </select>
          <select id="support-owner-filter" aria-label="Filter by assignee" value={ownerFilter} onChange={event => updateFilter('owner', event.target.value)} className="h-10 rounded-md border border-[#DCE4EC] bg-white px-2.5 text-sm text-[#1E293B]">
            <option value="">All owners</option>
            <option value="unassigned">Unassigned</option>
            {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
          {activeFilterCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-10 text-xs text-[#526273]">
              <X className="mr-1 h-3.5 w-3.5" /> Clear ({activeFilterCount})
            </Button>
          )}
        </div>

        <AdminSavedViewsBar
          module="support"
          currentParams={{
            status: statusFilter,
            priority: priorityFilter,
            owner: ownerFilter,
            q: search,
          }}
          onApply={applySavedView}
        />

        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C6DAD6] bg-[#EAF4F2] px-3 py-2 text-xs">
            <span className="font-semibold text-[#1F5C55] tabular-nums">{selectedIds.size} selected</span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bulk assign owner"
                value={bulkAssignee}
                onChange={e => setBulkAssignee(e.target.value)}
                className="h-8 rounded-md border border-[#C6DAD6] bg-white px-2 text-xs text-[#1E293B]"
              >
                <option value="">Assign to…</option>
                {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
              {bulkAssignee && (
                <Button size="sm" disabled={bulkBusy} onClick={() => void runBulkAction({ assignedTo: bulkAssignee })} className="h-8 bg-[#2F756D] text-white hover:bg-[#235A54]">
                  Assign
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => void runBulkAction({ status: 'waiting_user' })} className="h-8 bg-white">
                Waiting on User
              </Button>
              <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => void runBulkAction({ status: 'resolved' })} className="h-8 bg-white">
                Resolve
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())} className="h-8 text-[#526273]">
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#DCE4EC] bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  aria-label="Select all visible tickets"
                  checked={visibleTickets.length > 0 && selectedIds.size === visibleTickets.length}
                  onChange={toggleSelectAll}
                />
              </TableHead>
              <TableHead>ID</TableHead>
              <TableHead>Subject</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>SLA</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Open</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleTickets.map(ticket => {
              const age = ticketAgeHours(ticket.createdAt);
              const slaState = ticket.sla?.state ?? (age !== null && age >= 72 ? 'breached' : age !== null && age >= 24 ? 'at_risk' : 'ok');
              const slaText = ticket.sla?.label ?? (age === null ? 'Unknown' : `${Math.floor(age)}h`);
              const slaClass = slaState === 'breached'
                ? 'text-rose-700 font-semibold'
                : slaState === 'at_risk'
                  ? 'text-amber-800 font-medium'
                  : slaState === 'paused'
                    ? 'text-[#526273]'
                    : 'text-[#1F5C55]';
              return (
                <TableRow
                  key={ticket.ticketId}
                  className={`cursor-pointer hover:bg-[#F8FAFC] ${selectedIds.has(ticket.ticketId) ? 'bg-[#F0F7F6]' : ''}`}
                  onClick={() => openTicket(ticket.ticketId)}
                >
                  <TableCell onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ticket ${ticket.ticketId.slice(0, 8)}`}
                      checked={selectedIds.has(ticket.ticketId)}
                      onChange={() => toggleRow(ticket.ticketId)}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-[#475569]">{ticket.ticketId.slice(0, 8)}</TableCell>
                  <TableCell className="max-w-[260px] truncate font-medium text-[#1E293B]">{ticket.subject}</TableCell>
                  <TableCell className="text-xs text-[#475569] capitalize">{ticket.category.replace(/_/g, ' ')}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[11px] ${getPriorityColor(ticket.priority)}`}>{ticket.priority}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[11px] ${getStatusColor(ticket.status)}`}>
                      {ticket.status.replace(/_/g, ' ')}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs tabular-nums ${slaClass}`}>
                      <Clock3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {slaText}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs text-[#334155]">
                    {ticket.ownerName ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${AVAILABILITY_DOT[ticket.ownerAvailability ?? 'online']}`} />
                        <span className="font-medium text-[#0F172A]">{ticket.ownerName}</span>
                        {ticket.ownerDepartment && <span className="text-[11px] text-[#526273]">· {ticket.ownerDepartment}</span>}
                      </span>
                    ) : ticket.assignedTo ? (
                      staffNames.get(ticket.assignedTo) ?? 'Staff member'
                    ) : (
                      <span className="font-medium text-amber-800">Unassigned</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={e => {
                        e.stopPropagation();
                        openTicket(ticket.ticketId);
                      }}
                      aria-label={`Open support ticket ${ticket.ticketId.slice(0, 8)}`}
                    >
                      <MessageSquare className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {visibleTickets.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-sm text-[#526273]">
                  No tickets match these filters.
                  {activeFilterCount > 0 && (
                    <button type="button" onClick={clearFilters} className="ml-2 font-semibold text-[#1F5C55] hover:underline">
                      Clear filters
                    </button>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* 2-Column Split Ticket Workspace Dialog on Desktop */}
      <Dialog open={Boolean(selectedTicket)} onOpenChange={open => { if (!open) openTicket(null); }}>
        <DialogContent className="max-h-[92vh] w-[96vw] max-w-6xl overflow-y-auto p-5 lg:overflow-hidden">
          {selectedTicket && (
            <div className="flex flex-col gap-4 lg:h-[82vh]">
              <DialogHeader className="shrink-0 border-b border-[#E8EDF2] pb-3">
                <DialogTitle className="flex flex-wrap items-center gap-2 pr-8 text-base text-[#1E293B]">
                  <span className="min-w-0 truncate">{selectedTicket.subject}</span>
                  <Badge variant="outline" className={`text-[11px] ${getPriorityColor(selectedTicket.priority)}`}>{selectedTicket.priority}</Badge>
                  <Badge variant="outline" className={`text-[11px] ${getStatusColor(selectedTicket.status)}`}>{selectedTicket.status.replace(/_/g, ' ')}</Badge>
                  <span className="font-mono text-xs font-normal text-[#5E6D7E] tabular-nums">#{selectedTicket.ticketId.slice(0, 8)}</span>
                </DialogTitle>
              </DialogHeader>

              <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.95fr)]">
                {/* Left column: Customer Thread + Reply Composer */}
                <div className="flex min-h-0 flex-col gap-3">
                  <div className="shrink-0 rounded-lg border border-[#DCE4EC] bg-[#F8FAFC] p-3 text-sm text-[#334155]">
                    <p className="whitespace-pre-wrap">{selectedTicket.description}</p>
                    {selectedTicket.sla && (
                      <p className="mt-2 text-xs text-[#526273] tabular-nums">
                        SLA: <strong>{selectedTicket.sla.label}</strong> · First reply {selectedTicket.sla.firstResponseHoursTarget}h · Resolve {selectedTicket.sla.resolutionHoursTarget}h
                      </p>
                    )}
                  </div>

                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-[#526273]">Customer Conversation</h3>
                    {selectedTicket.responses?.length ? selectedTicket.responses.map(response => (
                      <div
                        key={response.responseId}
                        className={`rounded-lg border p-3 text-sm ${response.isInternal ? 'border-amber-200 bg-amber-50/70' : 'border-[#DCE4EC] bg-white'}`}
                      >
                        <p className="whitespace-pre-wrap text-[#1E293B]">{response.message}</p>
                        <p className="mt-1.5 text-[11px] text-[#526273] tabular-nums">
                          {response.isInternal ? 'Internal note · ' : response.isAdminResponse ? 'Public reply · ' : 'Customer · '}
                          {response.responderName ?? (response.isAdminResponse ? 'Staff' : 'Customer')}
                          {response.responderDepartment ? ` (${response.responderDepartment})` : ''}
                          {' · '}
                          {new Date(response.createdAt).toLocaleString()}
                        </p>
                      </div>
                    )) : (
                      <p className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-center text-xs text-[#526273]">No replies sent yet.</p>
                    )}
                  </div>

                  <div className="shrink-0 space-y-2 border-t border-[#E8EDF2] pt-3">
                    {selectedTicket.assignedToOtherStaff && (
                      <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Public replies are locked because <strong>{selectedTicket.ownerName ?? 'another colleague'}</strong> owns this ticket. Add an internal note, or hand over / take over on the right.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <select
                        aria-label="Insert canned reply macro"
                        value=""
                        onChange={event => {
                          const macro = macros.find(m => m.id === event.target.value);
                          if (!macro) return;
                          setReply(macro.body);
                          setMacroNextStatus(macro.nextStatus);
                        }}
                        className="h-8 rounded-md border border-[#DCE4EC] bg-white px-2 text-xs text-[#334155]"
                      >
                        <option value="">Insert macro…</option>
                        {macros.map(macro => (
                          <option key={macro.id} value={macro.id}>
                            {macro.title}{macro.nextStatus ? ` → ${macro.nextStatus.replace(/_/g, ' ')}` : ''}
                          </option>
                        ))}
                      </select>
                      {macroNextStatus && !isInternalNote && (
                        <span className="text-[11px] font-semibold text-[#1F5C55]">
                          Will set status: {macroNextStatus.replace(/_/g, ' ')}
                        </span>
                      )}
                      <label className="flex items-center gap-1.5 text-xs font-medium text-[#334155]">
                        <input
                          type="checkbox"
                          checked={isInternalNote}
                          disabled={Boolean(selectedTicket.assignedToOtherStaff)}
                          onChange={event => setIsInternalNote(event.target.checked)}
                        />
                        Internal staff-only note
                      </label>
                    </div>
                    <Textarea
                      value={reply}
                      onChange={event => setReply(event.target.value)}
                      placeholder={isInternalNote ? 'Write a private note for colleagues…' : 'Write a reply to the customer'}
                      maxLength={4000}
                      rows={3}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        onClick={() => void handleReply()}
                        disabled={!reply.trim() || (!isInternalNote && Boolean(selectedTicket.assignedToOtherStaff))}
                        variant={isInternalNote ? 'secondary' : 'default'}
                        className={!isInternalNote ? 'bg-[#2F756D] text-white hover:bg-[#235A54]' : undefined}
                      >
                        <Send className="mr-2 h-4 w-4" />
                        {isInternalNote ? 'Save internal note' : 'Send reply'}
                      </Button>

                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => void handleStatusChange(selectedTicket, 'waiting_user')}>
                          Waiting on User
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void handleStatusChange(selectedTicket, 'in_progress')}>
                          In Progress
                        </Button>
                        <Button size="sm" className="bg-[#2F756D] text-white hover:bg-[#235A54]" onClick={() => void handleStatusChange(selectedTicket, 'resolved')}>
                          Resolve
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right column: Collaboration, Ownership, Internal Notes & Subject 360 */}
                <div className="min-h-0 overflow-y-auto border-t border-[#E8EDF2] pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                  <AdminCasePanel
                    entityType="ticket"
                    entityId={selectedTicket.ticketId}
                    compact
                    onChanged={() => void queryClient.invalidateQueries({ queryKey: ['support-tickets'] })}
                  />
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminPage>
  );
};

export default AdminSupport;
