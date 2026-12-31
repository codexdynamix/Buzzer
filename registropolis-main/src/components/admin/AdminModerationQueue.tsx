import React, { useState, useEffect, useCallback } from 'react';
import { 
  ShieldAlert, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  ArrowRight, 
  ArrowLeft, 
  Filter, 
  Tag, 
  DollarSign, 
  MapPin, 
  User, 
  Sparkles,
  ExternalLink,
  Layers,
  CheckCheck,
  History,
  MessageSquare,
  RefreshCw
} from 'lucide-react';
import { toast } from 'sonner';
import { adminCollabAPI, adminCRMAPI } from '@/services/apiService';
import { AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { AdminCaseDrawer } from './AdminCaseDrawer';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export interface ModerationItem {
  id: string;
  section: string;
  userId: string;
  status: string;
  createdAt: string;
  seller: string;
  sellerAvatar?: string;
  activeRestrictionCount: number;
  riskScore: number | null;
  riskFlags: string[];
  riskSummary: string;
  claimedBy?: string;
  claimedByName?: string;
  claimedByDepartment?: string;
  escalatedToDepartment?: string;
  escalationReason?: string;
  data: {
    image?: string;
    title?: string;
    name?: string;
    price?: string | number;
    salary?: string | number;
    location?: string;
    description?: string;
    [key: string]: string | number | boolean | undefined;
  };
  editHistory?: Array<{
    editedAt: string;
    editedBy: string;
    previousTitle?: string;
    newTitle?: string;
    previousPrice?: number | string;
    newPrice?: number | string;
    previousStatus?: string;
    newStatus?: string;
  }>;
}

export const AdminModerationQueue: React.FC = () => {
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedVertical, setSelectedVertical] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'speed' | 'table'>('speed');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [cannedReason, setCannedReason] = useState('Violates platform community pricing/authenticity guidelines');
  const [escalateTarget, setEscalateTarget] = useState<ModerationItem | null>(null);
  const [escDept, setEscDept] = useState('trust_safety');
  const [escTier, setEscTier] = useState<'1' | '2' | '3'>('2');
  const [escReason, setEscReason] = useState('');
  const [collabListing, setCollabListing] = useState<ModerationItem | null>(null);

  const fetchQueue = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await adminCRMAPI.getModerationQueue();
      if (data.success) {
        setItems((data.items as ModerationItem[] | undefined) || []);
        setCurrentIndex(0);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load moderation queue');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchQueue();
    const handleLiveUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ module?: string }>).detail;
      if (detail?.module === 'moderation') {
        void fetchQueue();
      }
    };
    window.addEventListener('admin:queue_updated', handleLiveUpdate);
    return () => window.removeEventListener('admin:queue_updated', handleLiveUpdate);
  }, [fetchQueue]);

  // Filter items by vertical
  const filteredItems = items.filter(item => {
    if (selectedVertical === 'all') return true;
    return item.section === selectedVertical;
  });

  const currentItem = filteredItems[currentIndex];

  const handleDecision = async (
    listingId: string,
    decision: 'approve' | 'reject' | 'flag' | 'escalate',
    reason?: string,
    escalateDepartment?: string,
    escalateMinTier?: 1 | 2 | 3,
  ) => {
    try {
      const data = await adminCRMAPI.decideModeration({
        listingId,
        decision,
        reason: reason || cannedReason,
        ...(escalateDepartment ? { escalateDepartment, escalateMinTier } : {}),
      });
      if (data.success) {
        toast.success(
          data.message || (
            decision === 'approve'
              ? 'Listing approved & published'
              : decision === 'reject'
                ? 'Listing rejected & archived'
                : 'Listing escalated to authorized team'
          ),
        );
        if (decision === 'approve' || decision === 'reject') {
          setItems(prev => prev.filter(i => i.id !== listingId));
          if (currentIndex >= filteredItems.length - 1 && currentIndex > 0) {
            setCurrentIndex(prev => prev - 1);
          }
        } else {
          void fetchQueue();
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit moderation decision');
    }
  };

  const handleClaim = async (listingId: string) => {
    try {
      const res = await adminCollabAPI.claimCase('listing', listingId);
      if (res.success) {
        toast.success('Claimed listing for review');
        void fetchQueue();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not claim listing');
    }
  };

  const submitEscalation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!escalateTarget || escReason.trim().length < 5) {
      toast.error('Provide a clear escalation reason (at least 5 characters)');
      return;
    }
    await handleDecision(escalateTarget.id, 'escalate', escReason.trim(), escDept, Number(escTier) as 1 | 2 | 3);
    setEscalateTarget(null);
    setEscReason('');
  };

  const handleBulkApprove = async () => {
    if (selectedIds.size === 0) return;
    try {
      const data = await adminCRMAPI.bulkDecideModeration({ listingIds: Array.from(selectedIds), decision: 'approve' });
      if (data.success) {
        toast.success(data.message || `Batch processed ${data.modifiedCount} listings`);
        const modified = new Set<string>(data.modifiedIds || []);
        setItems(prev => prev.filter(item => !modified.has(item.id)));
        setSelectedIds(new Set(data.failedIds || []));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Bulk approval failed');
    }
  };

  // Keyboard shortcut listener (A = Approve, R = Reject, F = Flag, J/→ = Next, K/← = Prev)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!currentItem || viewMode !== 'speed') return;

      const key = e.key.toLowerCase();
      if (key === 'a') {
        e.preventDefault();
        void handleDecision(currentItem.id, 'approve');
      } else if (key === 'r') {
        e.preventDefault();
        void handleDecision(currentItem.id, 'reject');
      } else if (key === 'f') {
        e.preventDefault();
        setEscalateTarget(currentItem);
      } else if (e.key === 'ArrowRight' || key === 'j') {
        e.preventDefault();
        if (currentIndex < filteredItems.length - 1) setCurrentIndex(prev => prev + 1);
      } else if (e.key === 'ArrowLeft' || key === 'k') {
        e.preventDefault();
        if (currentIndex > 0) setCurrentIndex(prev => prev - 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentItem, currentIndex, filteredItems.length, viewMode, cannedReason]);

  return (
    <AdminPage
      eyebrow="Operations"
      title="Catalog moderation"
      description="Review listings, inspect risk signals, and decide what can be published."
    >
      <AdminPanel
        title="Review queue"
        description={`${filteredItems.length.toLocaleString()} listings waiting in this view`}
        actions={
          <>
            <select
              aria-label="Filter moderation by category"
              value={selectedVertical}
              onChange={event => { setSelectedVertical(event.target.value); setCurrentIndex(0); }}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs capitalize"
            >
              {['all', 'marketplace', 'real-estate', 'job', 'transport', 'service', 'event'].map(section => (
                <option key={section} value={section}>{section === 'all' ? 'All categories' : section.replace('-', ' ')}</option>
              ))}
            </select>
            <div className="flex items-center gap-1 rounded-md border border-[#E1E7ED] bg-[#F7F9FA] p-1">
              <Button type="button" size="sm" variant={viewMode === 'speed' ? 'default' : 'ghost'} onClick={() => setViewMode('speed')}>Review</Button>
              <Button type="button" size="sm" variant={viewMode === 'table' ? 'default' : 'ghost'} onClick={() => setViewMode('table')}>Batch</Button>
            </div>
            <Button type="button" variant="outline" size="icon" aria-label="Refresh moderation queue" onClick={() => void fetchQueue()} disabled={isLoading}>
              <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            </Button>
          </>
        }
      >
        <span className="sr-only">Moderation queue controls</span>
      </AdminPanel>

      {isLoading ? (
        <AdminTableSkeleton rows={6} cols={5} />
      ) : filteredItems.length === 0 ? (
        <AdminState
          kind="success"
          title="Queue is clear"
          description="All submitted listings for this category have been reviewed."
          action={<Button type="button" variant="outline" onClick={() => void fetchQueue()}>Refresh queue</Button>}
        />
      ) : viewMode === 'speed' ? (
        /* Speed Deck Review Mode */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Inspection Card (7 cols) */}
          <div className="min-w-0 overflow-hidden rounded-xl border border-[#E2E8EE] bg-white shadow-sm lg:col-span-8">
            {/* Item Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[#E8EDF2] p-4">
              <div className="flex items-center gap-3">
                <span className="rounded-md bg-[#EFF6F4] px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-[#34776F]">
                  {currentItem.section}
                </span>
                <span className="font-mono text-[11px] text-[#5E6D7E]">
                  ID: {currentItem.id}
                </span>
                <span className="hidden text-[11px] text-[#5E6D7E] sm:inline">
                  Posted {new Date(currentItem.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px] text-[#526273]">
                {currentItem.claimedByName ? (
                  <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                    Claimed by {currentItem.claimedByName}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleClaim(currentItem.id)}
                    className="rounded-md border border-[#D6E8E5] bg-[#EAF4F2] px-2 py-0.5 text-[11px] font-semibold text-[#286C65] hover:bg-[#DCECE9]"
                  >
                    Claim
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCollabListing(currentItem)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D7E2EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                >
                  <MessageSquare size={11} /> Collaborate
                </button>
                <span>Item <span className="font-bold text-[#34776F]">{currentIndex + 1}</span> of {filteredItems.length}</span>
              </div>
            </div>

            {/* Automated Risk Alert Banner */}
            <div className={`p-4 border-b flex items-start gap-3 ${
              currentItem.riskScore !== null && currentItem.riskScore > 75
                ? 'border-red-200 bg-red-50 text-red-800'
                : currentItem.riskScore !== null && currentItem.riskScore > 50
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-[#E8EDF2] bg-[#F8FAFB] text-[#526273]'
            }`}>
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-bold text-sm">
                    {currentItem.riskScore === null ? 'No automated risk assessment' : `Automated Risk Score: ${currentItem.riskScore}/100`}
                  </span>
                  <div className="flex gap-1.5 flex-wrap">
                    {currentItem.riskFlags.map((flag, idx) => (
                      <span key={idx} className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] font-bold">
                        {flag}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-xs opacity-90 leading-relaxed">
                  {currentItem.riskSummary}
                </p>
              </div>
            </div>

            {/* Content Preview */}
            <div className="p-6 space-y-6">
              <div className="flex flex-col md:flex-row gap-6">
                {/* Visual Image */}
                {currentItem.data?.image && (
                  <div className="h-48 w-full shrink-0 overflow-hidden rounded-lg border border-[#E2E8EE] bg-[#F5F7FA] md:w-64">
                    <img 
                      src={currentItem.data.image} 
                      alt="" 
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                {/* Title & Metadata */}
                <div className="flex-1 space-y-3">
                  <h3 className="text-xl font-bold leading-tight text-[#243447]">
                    {currentItem.data?.title || currentItem.data?.name || 'Untitled Listing'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-[#34776F]">
                    <span className="flex items-center gap-1 text-base">
                      <DollarSign size={16} />
                      {currentItem.data?.price || currentItem.data?.salary || 'Contact for price'}
                    </span>
                    {currentItem.data?.location && (
                      <span className="flex items-center gap-1 text-xs font-normal text-[#66798D]">
                        <MapPin size={13} /> {currentItem.data.location}
                      </span>
                    )}
                  </div>
                  <p className="rounded-lg border border-[#E8EDF2] bg-[#F8FAFB] p-4 text-sm leading-relaxed text-[#526273]">
                    {currentItem.data?.description || 'No description provided.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Actions Footer with Hotkey Legend */}
            <div className="flex flex-col items-center justify-between gap-3 border-t border-[#E8EDF2] bg-[#FAFBFC] p-4 sm:flex-row">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#526273]">
                <span className="rounded border border-[#E1E7ED] bg-white px-1.5 py-0.5 font-mono font-bold text-[#526273]">A</span> Approve
                <span className="rounded border border-[#E1E7ED] bg-white px-1.5 py-0.5 font-mono font-bold text-[#526273]">R</span> Reject
                <span className="rounded border border-[#E1E7ED] bg-white px-1.5 py-0.5 font-mono font-bold text-[#526273]">F</span> Escalate
                <span className="rounded border border-[#E1E7ED] bg-white px-1.5 py-0.5 font-mono font-bold text-[#526273]">J/K · ←/→</span> Browse
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDecision(currentItem.id, 'reject')}
                  className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
                >
                  <XCircle size={15} /> Reject [R]
                </button>
                <button
                  type="button"
                  onClick={() => setEscalateTarget(currentItem)}
                  className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                >
                  <AlertTriangle size={15} /> Escalate [F]
                </button>
                <button
                  onClick={() => handleDecision(currentItem.id, 'approve')}
                  className="flex items-center gap-1.5 rounded-lg bg-[#347C74] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#286C65]"
                >
                  <CheckCircle2 size={15} /> Approve & Publish [A]
                </button>
              </div>
            </div>
          </div>

          {/* Seller & Context Panel (4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            {/* Poster Reputation */}
            <div className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#34475A]">
                <User size={15} className="text-[#43877F]" /> Poster profile & trust history
              </h4>
              <div className="flex items-center gap-3 mb-4">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[#E2E8EE] bg-[#F1F4F6]">
                  {currentItem.sellerAvatar ? (
                    <img src={currentItem.sellerAvatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-bold text-[#526273]">
                      {currentItem.seller[0]}
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#34475A]">{currentItem.seller}</div>
                  <div className="text-[11px] text-[#5E6D7E]">Contact details hidden for moderation</div>
                </div>
              </div>

              <div className="space-y-2 border-t border-[#E8EDF2] pt-3 text-xs">
                <div className="flex justify-between text-[#526273]">
                  <span>Account Trust Rating:</span>
                  <span className="font-semibold text-[#34475A]">
                    {currentItem.riskScore === null ? 'Not assessed' : `${currentItem.riskScore} risk score`}
                  </span>
                </div>
                <div className="flex justify-between text-[#526273]">
                  <span>Active restrictions:</span>
                  <span className="font-semibold text-[#34475A]">{currentItem.activeRestrictionCount}</span>
                </div>
                <div className="flex justify-between text-[#526273]">
                  <span>Community Longevity:</span>
                  <span className="font-semibold text-[#34475A]">Active Member</span>
                </div>
              </div>
            </div>

            {/* Canned Rejection Reason Presets */}
            <div className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm">
              <h4 className="mb-2 text-sm font-bold text-[#34475A]">Rejection reason</h4>
              <select
                value={cannedReason}
                onChange={(e) => setCannedReason(e.target.value)}
                className="mb-2 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="Violates platform community pricing/authenticity guidelines">Price Outlier / Authenticity Concern</option>
                <option value="Contains external contact info or escrow bypass attempt">External Contact / Escrow Bypass</option>
                <option value="Duplicate image or copyright reproduction detected">Duplicate Image / Stolen Photo</option>
                <option value="Prohibited item or regulated service category">Prohibited Item / Service Category</option>
              </select>
              <p className="text-[11px] leading-5 text-[#526273]">
                Selecting a canned reason will automatically notify the seller via in-app message with policy details.
              </p>
            </div>

            {currentItem.editHistory && currentItem.editHistory.length > 0 && (
              <div className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm">
                <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-[#34475A]">
                  <History size={15} className="text-[#43877F]" /> Edit history ({currentItem.editHistory.length})
                </h4>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1 text-[11px]">
                  {[...currentItem.editHistory].reverse().slice(0, 5).map((snap, idx) => (
                    <div key={`${snap.editedAt}-${idx}`} className="rounded-lg border border-[#E8EDF2] bg-[#FAFBFC] p-2.5">
                      <div className="flex items-center justify-between gap-2 text-[#66798D]">
                        <span className="truncate font-semibold">{snap.editedBy}</span>
                        <span className="shrink-0 text-[11px]">{new Date(snap.editedAt).toLocaleString()}</span>
                      </div>
                      <div className="mt-1 space-y-0.5 text-[#425467]">
                        {snap.previousTitle !== snap.newTitle && (snap.previousTitle || snap.newTitle) && (
                          <p>Title: <span className="line-through text-[#5E6D7E]">{snap.previousTitle ?? '—'}</span> → <strong>{snap.newTitle ?? '—'}</strong></p>
                        )}
                        {String(snap.previousPrice ?? '') !== String(snap.newPrice ?? '') && (snap.previousPrice !== undefined || snap.newPrice !== undefined) && (
                          <p>Price: <span className="line-through text-[#5E6D7E]">{String(snap.previousPrice ?? '—')}</span> → <strong>{String(snap.newPrice ?? '—')}</strong></p>
                        )}
                        {snap.previousStatus !== snap.newStatus && (snap.previousStatus || snap.newStatus) && (
                          <p>Status: <span className="line-through text-[#5E6D7E]">{snap.previousStatus ?? '—'}</span> → <strong>{snap.newStatus ?? '—'}</strong></p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Batch Table Mode */
        <div className="overflow-hidden rounded-xl border border-[#E2E8EE] bg-white shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-[#E8EDF2] p-3">
            <div className="text-xs text-[#66798D]">
              Selected <span className="font-bold text-[#34776F]">{selectedIds.size}</span> listings
            </div>
            {selectedIds.size > 0 && (
              <button
                onClick={handleBulkApprove}
                className="rounded-md bg-[#347C74] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#286C65]"
              >
                Bulk Approve Selected ({selectedIds.size})
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs text-[#526273]">
              <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[11px] uppercase tracking-wider text-[#526273]">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedIds.size === filteredItems.length && filteredItems.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedIds(new Set(filteredItems.map(i => i.id)));
                        else setSelectedIds(new Set());
                      }}
                    />
                  </th>
                  <th className="p-3">Vertical</th>
                  <th className="p-3">Title & Price</th>
                  <th className="p-3">Poster</th>
                  <th className="p-3">Risk Assessment</th>
                  <th className="p-3">Date</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5]">
                {filteredItems.map(item => (
                  <tr key={item.id} className="transition-colors hover:bg-[#FAFCFC]">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(item.id)}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          setSelectedIds(next);
                        }}
                      />
                    </td>
                    <td className="p-3">
                      <span className="rounded-md bg-[#EFF6F4] px-2 py-0.5 font-semibold capitalize text-[#34776F]">
                        {item.section}
                      </span>
                    </td>
                    <td className="p-3 font-semibold text-[#34475A]">
                      <div>{item.data?.title || item.data?.name}</div>
                      <div className="text-[11px] text-[#34776F]">{item.data?.price || item.data?.salary}</div>
                    </td>
                    <td className="p-3">
                      <div>{item.seller}</div>
                      <div className="text-[11px] text-[#5E6D7E]">Contact details hidden</div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                          item.riskScore !== null && item.riskScore > 75 ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                        }`}>
                          {item.riskScore === null ? 'Not scored' : `Score: ${item.riskScore}`}
                        </span>
                        <span className="max-w-xs truncate text-[11px] text-[#66798D]">{item.riskSummary}</span>
                      </div>
                    </td>
                    <td className="p-3 text-[#526273]">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="p-3 text-right space-x-1 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setCollabListing(item)}
                        className="rounded-md border border-[#D7E2EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC]"
                      >
                        Collaborate
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(item.id, 'approve')}
                        className="rounded-md bg-[#EFF6F4] px-2.5 py-1 text-[11px] font-semibold text-[#34776F] transition-colors hover:bg-[#E1F0EC]"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(item.id, 'reject')}
                        className="rounded-md bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={Boolean(escalateTarget)} onOpenChange={open => { if (!open) setEscalateTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Escalate listing to authorized team</DialogTitle>
            <DialogDescription>
              Send "{escalateTarget?.data?.title || escalateTarget?.data?.name || escalateTarget?.id}" directly to a department lead or specialist queue instead of just flagging it.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void submitEscalation(event)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Target team</span>
                <select value={escDept} onChange={e => setEscDept(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                  <option value="trust_safety">Trust & Safety / Fraud</option>
                  <option value="compliance">Legal & Compliance</option>
                  <option value="operations">Operations Lead</option>
                  <option value="executive">Super Admin / Director</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Minimum tier</span>
                <select value={escTier} onChange={e => setEscTier(e.target.value as '1' | '2' | '3')} className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                  <option value="1">Tier 1 · Specialist</option>
                  <option value="2">Tier 2 · Lead</option>
                  <option value="3">Tier 3 · Director</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Escalation reason</span>
              <Input
                value={escReason}
                onChange={e => setEscReason(e.target.value)}
                required
                minLength={5}
                placeholder="Explain the suspected violation or policy edge case…"
              />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEscalateTarget(null)}>Cancel</Button>
              <Button type="submit" className="bg-amber-600 text-white hover:bg-amber-700">Escalate Listing</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AdminCaseDrawer
        open={Boolean(collabListing)}
        onOpenChange={open => { if (!open) setCollabListing(null); }}
        entityType="listing"
        entityId={collabListing?.id ?? ''}
        title={collabListing?.data?.title || collabListing?.data?.name || 'Listing moderation case'}
        onChanged={() => void fetchQueue()}
      />
    </AdminPage>
  );
};
