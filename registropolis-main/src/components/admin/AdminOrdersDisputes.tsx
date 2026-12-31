import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, RefreshCw, Scale } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import { downloadCsv } from '@/lib/csvExport';
import type { AdminDispute, AdminOrder } from '@/types/adminTypes';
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

const ORDER_STATUSES: AdminOrder['status'][] = ['new', 'confirmed', 'fulfilled', 'cancelled'];
const DISPUTE_REASONS: Array<{ value: AdminDispute['reason']; label: string }> = [
  { value: 'no_show', label: 'No-show' },
  { value: 'item_mismatch', label: 'Item mismatch' },
  { value: 'wrong_details', label: 'Wrong details' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'scam_attempt', label: 'Scam attempt' },
  { value: 'other', label: 'Other' },
];

const ORDER_BADGE: Record<AdminOrder['status'], string> = {
  new: 'bg-[#FFF3D7] text-[#806221]',
  confirmed: 'bg-[#EEF2F8] text-[#4C5C6D]',
  fulfilled: 'bg-[#EFF6F4] text-[#34776F]',
  cancelled: 'bg-[#FCECE9] text-[#A14635]',
};

const DISPUTE_BADGE: Record<AdminDispute['status'], string> = {
  open: 'bg-[#FCECE9] text-[#A14635]',
  investigating: 'bg-[#FFF3D7] text-[#806221]',
  escalated: 'bg-rose-100 text-rose-800',
  resolved: 'bg-[#EFF6F4] text-[#34776F]',
  dismissed: 'bg-[#F1F3F6] text-[#66798D]',
};

export const AdminOrdersDisputes: React.FC = () => {
  const [subTab, setSubTab] = useState<'orders' | 'disputes'>('orders');
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [disputes, setDisputes] = useState<AdminDispute[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create dispute modal
  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);
  const [disputeOrderId, setDisputeOrderId] = useState('');
  const [disputeReason, setDisputeReason] = useState<AdminDispute['reason']>('item_mismatch');
  const [disputeDetails, setDisputeDetails] = useState('');

  // Resolve dispute modal
  const [resolveTarget, setResolveTarget] = useState<AdminDispute | null>(null);
  const [resolveStatus, setResolveStatus] = useState<AdminDispute['status']>('investigating');
  const [resolveNote, setResolveNote] = useState('');
  const [collabTarget, setCollabTarget] = useState<AdminDispute | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ordersRes, disputesRes] = await Promise.all([
        adminBackofficeAPI.getOrders(statusFilter),
        adminBackofficeAPI.getDisputes(),
      ]);
      setOrders(Array.isArray(ordersRes.orders) ? ordersRes.orders : []);
      setDisputes(Array.isArray(disputesRes.disputes) ? disputesRes.disputes : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load orders and disputes');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadData();
    const handleLiveUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ module?: string }>).detail;
      if (detail?.module === 'orders' || detail?.module === 'disputes') {
        void loadData();
      }
    };
    window.addEventListener('admin:queue_updated', handleLiveUpdate);
    return () => window.removeEventListener('admin:queue_updated', handleLiveUpdate);
  }, [loadData]);

  const exportOrdersCsv = () => {
    downloadCsv(
      `buzzer-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Order ID', 'Listing Title', 'Buyer', 'Seller', 'Status', 'Updated At'],
      orders.map(o => [o.id, o.listingTitle, o.buyerName, o.sellerName || o.sellerId, o.status, o.updatedAt]),
    );
    toast.success(`Exported ${orders.length} orders to CSV`);
  };

  const exportDisputesCsv = () => {
    downloadCsv(
      `buzzer-disputes-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Dispute ID', 'Order ID', 'Listing Title', 'Reporter', 'Against User', 'Reason', 'Status', 'Details', 'Resolution Note'],
      disputes.map(d => [
        d.id,
        d.orderId,
        d.listingTitle || '',
        d.reporterName || d.reporterId,
        d.againstUserName || '',
        d.reason,
        d.status,
        d.details || '',
        d.resolutionNote || '',
      ]),
    );
    toast.success(`Exported ${disputes.length} disputes to CSV`);
  };

  const changeOrderStatus = async (order: AdminOrder, status: AdminOrder['status']) => {
    setBusyId(order.id);
    try {
      await adminBackofficeAPI.updateOrderStatus(order.id, status);
      toast.success(`Order marked ${status}`);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update order status');
    } finally {
      setBusyId(null);
    }
  };

  const openCreateDispute = (orderId = '') => {
    setDisputeOrderId(orderId || orders[0]?.id || '');
    setDisputeReason('item_mismatch');
    setDisputeDetails('');
    setDisputeDialogOpen(true);
  };

  const submitDispute = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!disputeOrderId.trim()) {
      toast.error('Enter or select an order ID');
      return;
    }
    try {
      setBusyId('new-dispute');
      await adminBackofficeAPI.createDispute({
        orderId: disputeOrderId.trim(),
        reason: disputeReason,
        details: disputeDetails.trim(),
      });
      toast.success('Dispute case opened');
      setDisputeDialogOpen(false);
      setSubTab('disputes');
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open dispute');
    } finally {
      setBusyId(null);
    }
  };

  const openResolveDialog = (dispute: AdminDispute) => {
    setResolveTarget(dispute);
    setResolveStatus(dispute.status);
    setResolveNote(dispute.resolutionNote || '');
  };

  const saveDisputeUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resolveTarget) return;
    try {
      setBusyId(resolveTarget.id);
      await adminBackofficeAPI.updateDispute(resolveTarget.id, {
        status: resolveStatus,
        resolutionNote: resolveNote.trim(),
      });
      toast.success('Dispute updated');
      setResolveTarget(null);
      await loadData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update dispute');
    } finally {
      setBusyId(null);
    }
  };

  const openDisputesCount = disputes.filter(d => d.status === 'open' || d.status === 'investigating').length;

  return (
    <AdminPage
      eyebrow="Operations"
      title="Orders & disputes"
      description="Track buyer–seller inquiry orders and arbitrate non-payment disputes (no-shows, mismatches, harassment, or scam reports). Buyers and sellers arrange payments independently off-platform."
      actions={
        <div className="flex items-center gap-1 rounded-lg border border-[#E2E8EE] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subTab === 'orders' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('disputes')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subTab === 'disputes' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
            }`}
          >
            Disputes ({openDisputesCount} open)
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Total orders" value={orders.length} detail="Showing current filter" />
        <AdminMetric label="Fulfilled" value={orders.filter(o => o.status === 'fulfilled').length} detail="Completed handoffs" />
        <AdminMetric label="Open disputes" value={openDisputesCount} detail="Pending or investigating" />
        <AdminMetric label="Resolved disputes" value={disputes.filter(d => d.status === 'resolved').length} detail="Arbitration completed" />
      </div>

      {subTab === 'orders' ? (
        <AdminPanel
          title="Order ledger"
          description="Inquiry-based orders between buyers and sellers. No platform checkout or payment processing."
          actions={
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter orders by status"
                value={statusFilter}
                onChange={event => setStatusFilter(event.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="all">All statuses</option>
                {ORDER_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
              </select>
              <Button type="button" variant="outline" size="sm" onClick={exportOrdersCsv} disabled={orders.length === 0}>
                <Download size={14} className="mr-1" /> Export CSV
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="Refresh orders" onClick={() => void loadData()} disabled={isLoading}>
                <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
              </Button>
            </div>
          }
        >
          {isLoading ? (
            <AdminTableSkeleton rows={5} cols={6} />
          ) : orders.length === 0 ? (
            <AdminState title="No orders found" description="Orders will appear here when buyers inquire on listings." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[11px] uppercase tracking-wide text-[#526273]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Order / Listing</th>
                    <th className="px-3 py-2.5 font-semibold">Buyer</th>
                    <th className="px-3 py-2.5 font-semibold">Seller</th>
                    <th className="px-3 py-2.5 font-semibold">Updated</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Dispute</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {orders.map(order => (
                    <tr key={order.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-[#243447]">{order.listingTitle}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#5E6D7E]">{order.id}</div>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">{order.buyerName}</td>
                      <td className="px-3 py-3 text-[#526273]">{order.sellerName || order.sellerId}</td>
                      <td className="px-3 py-3 text-[#66798D]">{new Date(order.updatedAt).toLocaleDateString()}</td>
                      <td className="px-3 py-3">
                        <select
                          aria-label={`Order status for ${order.id}`}
                          value={order.status}
                          disabled={busyId === order.id}
                          onChange={event => void changeOrderStatus(order, event.target.value as AdminOrder['status'])}
                          className={`rounded-md border border-transparent px-2 py-1 text-[11px] font-semibold ${ORDER_BADGE[order.status]}`}
                        >
                          {ORDER_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Button type="button" size="sm" variant="outline" onClick={() => openCreateDispute(order.id)}>
                          <Scale size={13} className="mr-1" /> Open dispute
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminPanel>
      ) : (
        <AdminPanel
          title="Non-payment dispute queue"
          description="Arbitrate behavioral or fulfillment disputes such as no-shows, wrong details, or scam attempts."
          actions={
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={exportDisputesCsv} disabled={disputes.length === 0}>
                <Download size={14} className="mr-1" /> Export CSV
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="Refresh disputes" onClick={() => void loadData()} disabled={isLoading}>
                <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
              </Button>
              <Button type="button" size="sm" onClick={() => openCreateDispute()}>
                <Plus size={14} className="mr-1" /> New dispute
              </Button>
            </div>
          }
        >
          {isLoading ? (
            <AdminTableSkeleton rows={5} cols={6} />
          ) : disputes.length === 0 ? (
            <AdminState title="No disputes open" description="Behavioral or fulfillment dispute cases will appear here." kind="success" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[11px] uppercase tracking-wide text-[#526273]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Case / Order</th>
                    <th className="px-3 py-2.5 font-semibold">Parties</th>
                    <th className="px-3 py-2.5 font-semibold">Reason</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {disputes.map(dispute => (
                    <tr key={dispute.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-[#243447]">{dispute.listingTitle || dispute.orderId}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#5E6D7E]">{dispute.id} · Order {dispute.orderId}</div>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">
                        <div>Reporter: {dispute.reporterName || dispute.reporterId}</div>
                        {dispute.againstUserName && (
                          <div className="text-[11px] text-[#5E6D7E]">Against: {dispute.againstUserName}</div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant="outline" className="text-[11px]">
                          {DISPUTE_REASONS.find(r => r.value === dispute.reason)?.label ?? dispute.reason}
                        </Badge>
                        {dispute.details && <p className="mt-1 max-w-xs truncate text-[11px] text-[#526273]">{dispute.details}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-semibold ${DISPUTE_BADGE[dispute.status]}`}>
                          {dispute.status}
                        </span>
                        <div className="mt-1 text-[11px] text-[#64748B]">
                          {dispute.ownerName ? `${dispute.ownerName}${dispute.ownerDepartment ? ` · ${dispute.ownerDepartment}` : ''}` : 'Unassigned'}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button type="button" size="sm" variant="ghost" onClick={() => setCollabTarget(dispute)}>
                            Collaborate
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => openResolveDialog(dispute)}>
                            Review case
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

      <Dialog open={disputeDialogOpen} onOpenChange={setDisputeDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Open non-payment dispute</DialogTitle>
            <DialogDescription>Record a case for staff investigation against an existing inquiry order.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void submitDispute(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Order ID</span>
              <Input
                value={disputeOrderId}
                onChange={event => setDisputeOrderId(event.target.value)}
                placeholder="Order ID"
                required
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Reason</span>
              <select
                value={disputeReason}
                onChange={event => setDisputeReason(event.target.value as AdminDispute['reason'])}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {DISPUTE_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Case details</span>
              <textarea
                value={disputeDetails}
                onChange={event => setDisputeDetails(event.target.value)}
                rows={4}
                maxLength={2000}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Summarize what happened…"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDisputeDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busyId === 'new-dispute'}>Open case</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resolveTarget} onOpenChange={open => { if (!open) setResolveTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review dispute case</DialogTitle>
            <DialogDescription>Update investigation status and record a resolution note.</DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void saveDisputeUpdate(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Case status</span>
              <select
                value={resolveStatus}
                onChange={event => setResolveStatus(event.target.value as AdminDispute['status'])}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                <option value="open">Open</option>
                <option value="investigating">Investigating</option>
                <option value="escalated">Escalated</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Resolution note</span>
              <textarea
                value={resolveNote}
                onChange={event => setResolveNote(event.target.value)}
                rows={4}
                maxLength={2000}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                placeholder="Document findings and outcome…"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResolveTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={busyId !== null}>Save decision</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AdminCaseDrawer
        open={Boolean(collabTarget)}
        onOpenChange={open => { if (!open) setCollabTarget(null); }}
        entityType="dispute"
        entityId={collabTarget?.id ?? null}
        title={collabTarget ? `Dispute Collaboration: ${collabTarget.listingTitle || collabTarget.orderId}` : undefined}
        onChanged={() => void loadData()}
      />
    </AdminPage>
  );
};

export default AdminOrdersDisputes;
