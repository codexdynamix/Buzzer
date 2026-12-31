import React, { useCallback, useEffect, useState } from 'react';
import { Download, History, RefreshCw, Search, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI } from '@/services/apiService';
import { downloadCsv } from '@/lib/csvExport';
import { AdminMetric, AdminPage, AdminPanel, AdminState } from './AdminPage';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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

interface CatalogListingEditSnapshot {
  editedAt: string;
  editedBy: string;
  previousTitle?: string;
  newTitle?: string;
  previousPrice?: number | string;
  newPrice?: number | string;
  previousStatus?: string;
  newStatus?: string;
}

interface CatalogListing {
  id: string;
  userId: string;
  sellerName?: string;
  section: string;
  status: 'active' | 'paused' | 'sold' | 'pending_review' | 'flagged' | 'rejected';
  promotionEndAt?: string;
  riskScore?: number;
  riskFlags?: string[];
  createdAt?: string;
  data?: {
    title?: string;
    name?: string;
    description?: string;
    price?: number | string;
    location?: string;
  };
  editHistory?: CatalogListingEditSnapshot[];
}

const VERTICALS = ['all', 'marketplace', 'real-estate', 'job', 'transport', 'service', 'event'] as const;
const STATUSES = ['all', 'active', 'pending_review', 'flagged', 'paused', 'sold', 'rejected'] as const;

const STATUS_STYLE: Record<CatalogListing['status'], string> = {
  active: 'bg-[#EFF6F4] text-[#34776F]',
  pending_review: 'bg-[#FFF3D7] text-[#806221]',
  flagged: 'bg-[#FCECE9] text-[#A14635]',
  paused: 'bg-[#EEF2F8] text-[#4C5C6D]',
  sold: 'bg-[#F1F3F6] text-[#66798D]',
  rejected: 'bg-[#FCECE9] text-[#8A2E21]',
};

export const AdminAllListings: React.FC<{ canDeleteListings?: boolean }> = ({ canDeleteListings = false }) => {
  const [listings, setListings] = useState<CatalogListing[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [historyTarget, setHistoryTarget] = useState<CatalogListing | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogListing | null>(null);

  const loadListings = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await adminBackofficeAPI.getAllListings({
        status: statusFilter,
        section: sectionFilter,
        search: search.trim() || undefined,
      });
      setListings((response.listings as CatalogListing[] | undefined) ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load catalog listings');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, sectionFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadListings();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadListings]);

  const updateStatus = async (listing: CatalogListing, status: CatalogListing['status']) => {
    setBusyId(listing.id);
    try {
      await adminBackofficeAPI.updateListing(listing.id, { status });
      toast.success(`Listing status changed to ${status.replace('_', ' ')}`);
      await loadListings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update listing status');
    } finally {
      setBusyId(null);
    }
  };

  const toggleFeatured = async (listing: CatalogListing) => {
    const isFeatured = Boolean(listing.promotionEndAt && Date.parse(listing.promotionEndAt) > Date.now());
    setBusyId(listing.id);
    try {
      await adminBackofficeAPI.updateListing(listing.id, { featured: !isFeatured });
      toast.success(!isFeatured ? 'Listing featured for 7 days' : 'Featured highlight removed');
      await loadListings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update featured state');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await adminBackofficeAPI.deleteListing(deleteTarget.id);
      toast.success('Listing deleted');
      setDeleteTarget(null);
      await loadListings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete listing');
    } finally {
      setBusyId(null);
    }
  };

  const exportListingsCsv = () => {
    downloadCsv(
      `buzzer-listings-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Listing ID', 'Title', 'Vertical', 'Seller', 'Price', 'Location', 'Status', 'Risk Score', 'Featured Until', 'Created At'],
      listings.map(l => [
        l.id,
        l.data?.title || l.data?.name || 'Untitled listing',
        l.section,
        l.sellerName || l.userId,
        l.data?.price ?? '',
        l.data?.location ?? '',
        l.status,
        l.riskScore ?? 0,
        l.promotionEndAt ?? '',
        l.createdAt ?? '',
      ]),
    );
    toast.success(`Exported ${listings.length} listings to CSV`);
  };

  const activeCount = listings.filter(l => l.status === 'active').length;
  const pendingCount = listings.filter(l => l.status === 'pending_review').length;
  const flaggedCount = listings.filter(l => l.status === 'flagged').length;
  const featuredCount = listings.filter(l => l.promotionEndAt && Date.parse(l.promotionEndAt) > Date.now()).length;

  return (
    <AdminPage
      eyebrow="Catalog & Content"
      title="All listings"
      description="Inspect and manage every listing across all six verticals, regardless of status. View edit history diffs and toggle featured highlights."
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Loaded listings" value={listings.length} detail="Matching current filters" />
        <AdminMetric label="Active" value={activeCount} detail="Visible to buyers" />
        <AdminMetric label="Pending / Flagged" value={`${pendingCount} / ${flaggedCount}`} detail="Needs moderation attention" />
        <AdminMetric label="Featured" value={featuredCount} detail="Highlighted in discovery" />
      </div>

      <AdminPanel
        title="Full catalog ledger"
        description="Filter by vertical, status, or keyword. Every staff edit appends an audit snapshot to edit history."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8995A2]" />
              <Input
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search title, seller, ID…"
                aria-label="Search listings"
                className="h-9 pl-8 text-xs"
              />
            </div>
            <select
              aria-label="Filter by vertical"
              value={sectionFilter}
              onChange={event => setSectionFilter(event.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              {VERTICALS.map(v => (
                <option key={v} value={v}>{v === 'all' ? 'All verticals' : v}</option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            >
              {STATUSES.map(s => (
                <option key={s} value={s}>{s === 'all' ? 'All statuses' : s.replace('_', ' ')}</option>
              ))}
            </select>
            <Button type="button" variant="outline" size="sm" onClick={exportListingsCsv} disabled={listings.length === 0}>
              <Download size={14} className="mr-1" /> Export CSV
            </Button>
            <Button type="button" variant="outline" size="icon" aria-label="Refresh listings" onClick={() => void loadListings()} disabled={isLoading}>
              <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
            </Button>
          </div>
        }
      >
        {isLoading ? (
          <AdminState title="Loading catalog" description="Fetching listings across all verticals." />
        ) : listings.length === 0 ? (
          <AdminState title="No listings match" description="Try clearing the search query or changing status and vertical filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Listing</th>
                  <th className="px-3 py-2.5 font-semibold">Vertical</th>
                  <th className="px-3 py-2.5 font-semibold">Seller</th>
                  <th className="px-3 py-2.5 font-semibold">Risk</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {listings.map(listing => {
                  const title = listing.data?.title || listing.data?.name || 'Untitled listing';
                  const isFeatured = Boolean(listing.promotionEndAt && Date.parse(listing.promotionEndAt) > Date.now());
                  const historyCount = listing.editHistory?.length ?? 0;
                  return (
                    <tr key={listing.id} className="hover:bg-[#FAFCFC]">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#243447]">{title}</span>
                          {isFeatured && (
                            <Badge variant="secondary" className="bg-[#EAF4F2] text-[10px] text-[#246D65]">
                              Featured
                            </Badge>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#8995A2]">{listing.id}</div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant="outline" className="text-[10px]">{listing.section}</Badge>
                      </td>
                      <td className="px-3 py-3 text-[#526273]">{listing.sellerName || listing.userId}</td>
                      <td className="px-3 py-3">
                        <span className={`font-semibold ${
                          (listing.riskScore ?? 0) >= 60 ? 'text-[#A14635]'
                            : (listing.riskScore ?? 0) >= 35 ? 'text-[#806221]'
                              : 'text-[#66798D]'
                        }`}>
                          {listing.riskScore ?? 0}/100
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <select
                          aria-label={`Status for ${title}`}
                          value={listing.status}
                          disabled={busyId === listing.id}
                          onChange={event => void updateStatus(listing, event.target.value as CatalogListing['status'])}
                          className={`rounded-md border border-transparent px-2 py-1 text-[11px] font-semibold ${STATUS_STYLE[listing.status] || 'bg-[#F1F3F6] text-[#66798D]'}`}
                        >
                          {STATUSES.filter(s => s !== 'all').map(status => (
                            <option key={status} value={status}>{status.replace('_', ' ')}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={isFeatured ? 'default' : 'outline'}
                            disabled={busyId === listing.id}
                            onClick={() => void toggleFeatured(listing)}
                            title={isFeatured ? 'Remove featured highlight' : 'Feature for 7 days'}
                          >
                            <Star size={13} className="mr-1" />
                            {isFeatured ? 'Featured' : 'Feature'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setHistoryTarget(listing)}
                            title="View edit history"
                            aria-label={`View edit history for ${title}`}
                          >
                            <History size={14} />
                            {historyCount > 0 && <span className="ml-1 text-[10px]">{historyCount}</span>}
                          </Button>
                          {canDeleteListings && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={busyId === listing.id}
                              onClick={() => setDeleteTarget(listing)}
                              aria-label={`Delete listing ${title}`}
                            >
                              <Trash2 size={14} className="text-red-600" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminPanel>

      <Dialog open={!!historyTarget} onOpenChange={open => { if (!open) setHistoryTarget(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit history</DialogTitle>
            <DialogDescription>
              {historyTarget?.data?.title || historyTarget?.data?.name || historyTarget?.id}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {historyTarget?.editHistory && historyTarget.editHistory.length > 0 ? (
              [...historyTarget.editHistory].reverse().map((snap, idx) => (
                <div key={`${snap.editedAt}-${idx}`} className="rounded-lg border border-[#E2E8EE] bg-[#FAFBFC] p-3 text-xs">
                  <div className="flex items-center justify-between text-[#526273]">
                    <span className="font-semibold">{snap.editedBy}</span>
                    <span className="text-[11px] text-[#8995A2]">{new Date(snap.editedAt).toLocaleString()}</span>
                  </div>
                  <div className="mt-2 space-y-1 text-[#425467]">
                    {snap.previousStatus !== snap.newStatus && (
                      <p>Status: <span className="line-through text-[#8995A2]">{snap.previousStatus ?? '—'}</span> → <strong>{snap.newStatus ?? '—'}</strong></p>
                    )}
                    {snap.previousTitle !== snap.newTitle && (snap.previousTitle || snap.newTitle) && (
                      <p>Title: <span className="line-through text-[#8995A2]">{snap.previousTitle ?? '—'}</span> → <strong>{snap.newTitle ?? '—'}</strong></p>
                    )}
                    {String(snap.previousPrice ?? '') !== String(snap.newPrice ?? '') && (snap.previousPrice !== undefined || snap.newPrice !== undefined) && (
                      <p>Price: <span className="line-through text-[#8995A2]">{String(snap.previousPrice ?? '—')}</span> → <strong>{String(snap.newPrice ?? '—')}</strong></p>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-[#778596]">No edit snapshots recorded for this listing yet.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {canDeleteListings && (
        <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Permanently delete listing?</AlertDialogTitle>
              <AlertDialogDescription>
                "{deleteTarget?.data?.title || deleteTarget?.data?.name || deleteTarget?.id}" will be removed from the platform. This action is logged and cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busyId !== null}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={busyId !== null}
                onClick={event => {
                  event.preventDefault();
                  void confirmDelete();
                }}
              >
                Delete listing
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </AdminPage>
  );
};

export default AdminAllListings;
