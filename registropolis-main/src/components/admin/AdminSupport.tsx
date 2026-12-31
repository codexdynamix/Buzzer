
import React, { useMemo, useState } from 'react';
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
import { Clock3, MessageSquare, Search, Send, UserRound } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { AdminPage, AdminState } from './AdminPage';
import { Input } from '@/components/ui/input';

const ticketAgeHours = (createdAt: Date | string) => {
  const createdAtMs = Date.parse(String(createdAt));
  return Number.isFinite(createdAtMs) ? Math.max(0, (Date.now() - createdAtMs) / 3_600_000) : null;
};

const AdminSupport = () => {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [reply, setReply] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');

  const CANNED_REPLIES = [
    'Thank you for contacting Buzzer Support. We are reviewing your request and will update you shortly.',
    'Reminder: Buzzer connects buyers and sellers directly and does not process peer-to-peer payments.',
    'Could you share the listing ID or a screenshot so we can investigate this further?',
    'This issue has been resolved. Please let us know if you need any further help.',
  ];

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
  const activeTickets = (tickets ?? []).filter(ticket => ticket.status === 'open' || ticket.status === 'in_progress');
  const visibleTickets = useMemo(() => (tickets ?? [])
    .filter(ticket => statusFilter === 'all' || (statusFilter === 'active'
      ? ticket.status === 'open' || ticket.status === 'in_progress'
      : ticket.status === statusFilter))
    .filter(ticket => !priorityFilter || ticket.priority === priorityFilter)
    .filter(ticket => !ownerFilter || (ownerFilter === 'unassigned'
      ? !ticket.assignedTo && !ticket.assignedToOtherStaff
      : ticket.assignedTo === ownerFilter))
    .filter(ticket => {
      const query = search.trim().toLocaleLowerCase();
      return !query || ticket.subject.toLocaleLowerCase().includes(query) ||
        ticket.ticketId.toLocaleLowerCase().includes(query) ||
        ticket.category.toLocaleLowerCase().includes(query);
    })
    .sort((left, right) => {
      const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };
      return priorityRank[left.priority] - priorityRank[right.priority] ||
        Date.parse(String(left.createdAt)) - Date.parse(String(right.createdAt));
    }), [tickets, statusFilter, priorityFilter, ownerFilter, search]);

  const getPriorityColor = (priority: SupportTicket['priority']) => {
    switch (priority) {
      case 'urgent':
        return 'border-red-200 bg-red-50 text-red-700';
      case 'high':
        return 'border-orange-200 bg-orange-50 text-orange-800';
      case 'medium':
        return 'border-amber-200 bg-amber-50 text-amber-800';
      default:
        return 'border-[#DCE9E6] bg-[#EFF6F4] text-[#34776F]';
    }
  };

  const getStatusColor = (status: SupportTicket['status']) => {
    switch (status) {
      case 'open':
        return 'border-blue-200 bg-blue-50 text-blue-700';
      case 'in_progress':
        return 'border-amber-200 bg-amber-50 text-amber-800';
      case 'resolved':
        return 'border-[#DCE9E6] bg-[#EFF6F4] text-[#34776F]';
      default:
        return 'border-[#E1E7ED] bg-[#F1F3F6] text-[#66798D]';
    }
  };

  const handleStatusChange = async (ticketId: string, newStatus: SupportTicket['status']) => {
    try {
      await supportService.updateTicket(ticketId, { status: newStatus });
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      setSelectedTicket(current => current?.ticketId === ticketId ? { ...current, status: newStatus } : current);
      toast({
        title: "Status Updated",
        description: `Ticket status changed to ${newStatus}`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update ticket status",
        variant: "destructive",
      });
    }
  };

  const handleAssignmentChange = async (ticketId: string, assignedTo: string) => {
    try {
      await supportService.updateTicket(ticketId, { assignedTo });
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      const nextAssignee = assignedTo || undefined;
      setSelectedTicket(current => current?.ticketId === ticketId
        ? { ...current, assignedTo: nextAssignee, assignedToOtherStaff: false }
        : current);
      toast({
        title: 'Assignment updated',
        description: nextAssignee ? `Assigned to ${staffNames.get(nextAssignee) ?? 'staff member'}` : 'Ticket returned to the unassigned queue',
      });
    } catch (error) {
      toast({
        title: 'Assignment failed',
        description: error instanceof Error ? error.message : 'Could not update ticket assignment',
        variant: 'destructive',
      });
    }
  };

  const handleReply = async () => {
    if (!selectedTicket || !reply.trim()) return;
    try {
      const response = await supportService.addResponse({
        ticketId: selectedTicket.ticketId,
        message: reply.trim(),
        isInternal: isInternalNote,
      });
      setSelectedTicket(current => current?.ticketId === selectedTicket.ticketId
        ? { ...current, responses: [...(current.responses ?? []), response] }
        : current);
      setReply('');
      setIsInternalNote(false);
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      toast({
        title: isInternalNote ? 'Internal note added' : 'Response sent',
        description: isInternalNote ? 'Saved privately for staff only.' : 'Your reply was added to the support ticket.',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to send support response',
        variant: 'destructive',
      });
    }
  };

  if (isLoading) {
    return <AdminPage eyebrow="Customer care" title="Support tickets"><AdminState title="Loading tickets" description="Fetching the support queue." /></AdminPage>;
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
      description={`${tickets?.length ?? 0} tickets loaded. Refreshes every 30 seconds; prioritize urgent tickets and aged open work.`}
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Active queue', value: activeTickets.length, className: 'text-[#34475A]' },
          { label: 'Open over 24 hours', value: activeTickets.filter(ticket => (ticketAgeHours(ticket.createdAt) ?? 0) >= 24).length, className: 'text-[#806221]' },
          { label: 'Open over 72 hours', value: activeTickets.filter(ticket => (ticketAgeHours(ticket.createdAt) ?? 0) >= 72).length, className: 'text-[#A14635]' },
          { label: 'Unassigned', value: activeTickets.filter(ticket => !ticket.assignedTo && !ticket.assignedToOtherStaff).length, className: 'text-[#526273]' },
        ].map(metric => (
          <div key={metric.label} className="rounded-xl border border-[#E2E8EE] bg-white p-3 shadow-sm">
            <p className="text-[11px] font-medium text-[#778596]">{metric.label}</p>
            <p className={`mt-1 text-xl font-bold ${metric.className}`}>{metric.value}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-2 rounded-xl border border-[#E2E8EE] bg-white p-3 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_repeat(3,minmax(9rem,auto))]">
        <label className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A2]" aria-hidden="true" />
          <Input value={search} onChange={event => setSearch(event.target.value)} className="pl-9" placeholder="Search subject, ticket ID, category" aria-label="Search support tickets" />
        </label>
        <label className="sr-only" htmlFor="support-status-filter">Filter by status</label>
        <select id="support-status-filter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-[#E1E7ED] bg-white px-2.5 text-sm">
          <option value="active">Open and in progress</option>
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
        <label className="sr-only" htmlFor="support-priority-filter">Filter by priority</label>
        <select id="support-priority-filter" value={priorityFilter} onChange={event => setPriorityFilter(event.target.value)} className="h-10 rounded-md border border-[#E1E7ED] bg-white px-2.5 text-sm">
          <option value="">All priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <label className="sr-only" htmlFor="support-owner-filter">Filter by assignee</label>
        <select id="support-owner-filter" value={ownerFilter} onChange={event => setOwnerFilter(event.target.value)} className="h-10 rounded-md border border-[#E1E7ED] bg-white px-2.5 text-sm">
          <option value="">All owners</option>
          <option value="unassigned">Unassigned</option>
          {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto rounded-xl border border-[#E2E8EE] bg-white shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead>Subject</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Age</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleTickets.map((ticket) => (
            <TableRow key={ticket.ticketId}>
              <TableCell>{ticket.ticketId.slice(0, 8)}</TableCell>
              <TableCell>{ticket.subject}</TableCell>
              <TableCell>
                <Badge variant="outline" className="border-[#E1E7ED] bg-[#F7F9FA] text-[#66798D]">{ticket.category}</Badge>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className={getPriorityColor(ticket.priority)}>
                  {ticket.priority}
                </Badge>
              </TableCell>
              <TableCell>
                <Badge variant="outline" className={getStatusColor(ticket.status)}>
                  {ticket.status}
                </Badge>
              </TableCell>
              <TableCell>
                {(() => {
                  const age = ticketAgeHours(ticket.createdAt);
                  const slaClass = age === null
                    ? 'text-[#66798D]'
                    : age >= 72
                      ? 'text-red-700 font-semibold'
                      : age >= 24
                        ? 'text-amber-700 font-medium'
                        : 'text-[#34776F]';
                  return (
                    <span className={`inline-flex items-center gap-1 text-xs ${slaClass}`}>
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                      {age === null ? 'Unknown' : age >= 72 ? `${Math.floor(age / 24)}d (SLA breach)` : age >= 24 ? `${Math.floor(age)}h (At risk)` : `${Math.floor(age)}h`}
                    </span>
                  );
                })()}
              </TableCell>
              <TableCell className="text-xs text-[#66798D]">
                {ticket.assignedToOtherStaff
                  ? 'Assigned to another staff member'
                  : ticket.assignedTo ? staffNames.get(ticket.assignedTo) ?? 'Former staff member' : 'Unassigned'}
              </TableCell>
              <TableCell>
                <Dialog>
                  <DialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedTicket(ticket)}
                      aria-label={`Open support ticket ${ticket.ticketId.slice(0, 8)}`}
                    >
                      <MessageSquare className="h-4 w-4" />
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>Ticket Details</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                      <div>
                        <h3 className="font-semibold">Subject</h3>
                        <p>{selectedTicket?.subject}</p>
                      </div>
                      <div>
                        <h3 className="font-semibold">Description</h3>
                        <p>{selectedTicket?.description}</p>
                      </div>
                      <label className="block space-y-1 text-sm font-medium">
                        <span className="flex items-center gap-1.5"><UserRound className="h-4 w-4" aria-hidden="true" />Ticket owner</span>
                        <select
                          value={selectedTicket?.assignedTo ?? (selectedTicket?.assignedToOtherStaff ? '__other_staff__' : '')}
                          onChange={event => selectedTicket && void handleAssignmentChange(selectedTicket.ticketId, event.target.value)}
                          className="h-10 w-full rounded-md border border-[#E1E7ED] bg-white px-3 text-sm"
                        >
                          <option value="">Unassigned</option>
                          {selectedTicket?.assignedToOtherStaff && (
                            <option value="__other_staff__" disabled>Assigned to another staff member</option>
                          )}
                          {staff.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
                        </select>
                      </label>
                      <div className="space-y-2">
                        <h3 className="font-semibold">Conversation</h3>
                        {selectedTicket?.responses?.map(response => (
                          <div
                            key={response.responseId}
                            className={`rounded-md border p-3 ${response.isInternal ? 'border-amber-200 bg-amber-50/70' : ''}`}
                          >
                            <p>{response.message}</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {response.isInternal ? 'Internal staff note' : response.isAdminResponse ? 'Staff reply' : 'Customer'} · {new Date(response.createdAt).toLocaleString()}
                            </p>
                          </div>
                        ))}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <select
                            aria-label="Insert canned reply macro"
                            value=""
                            onChange={event => {
                              if (event.target.value) setReply(event.target.value);
                            }}
                            className="h-8 rounded-md border border-[#E1E7ED] bg-white px-2 text-xs text-[#526273]"
                          >
                            <option value="">Insert macro…</option>
                            {CANNED_REPLIES.map((macro, idx) => (
                              <option key={idx} value={macro}>{macro.slice(0, 48)}…</option>
                            ))}
                          </select>
                          <label className="flex items-center gap-1.5 text-xs font-medium text-[#526273]">
                            <input
                              type="checkbox"
                              checked={isInternalNote}
                              onChange={event => setIsInternalNote(event.target.checked)}
                            />
                            Internal staff-only note
                          </label>
                        </div>
                        <Textarea
                          value={reply}
                          onChange={event => setReply(event.target.value)}
                          placeholder={isInternalNote ? 'Write a private note for other staff…' : 'Write a reply to the customer'}
                          maxLength={4000}
                        />
                        <Button onClick={handleReply} disabled={!reply.trim()} variant={isInternalNote ? 'secondary' : 'default'}>
                          <Send className="mr-2 h-4 w-4" />
                          {isInternalNote ? 'Save internal note' : 'Send reply'}
                        </Button>
                      </div>
                      <div className="flex space-x-2">
                        <Button
                          onClick={() => selectedTicket && handleStatusChange(selectedTicket.ticketId, 'in_progress')}
                        >
                          Mark In Progress
                        </Button>
                        <Button
                          onClick={() => selectedTicket && handleStatusChange(selectedTicket.ticketId, 'resolved')}
                        >
                          Mark Resolved
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              </TableCell>
            </TableRow>
          ))}
          {tickets?.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                No tickets match these filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      </div>
    </AdminPage>
  );
};

export default AdminSupport;
