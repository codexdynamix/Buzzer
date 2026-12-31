import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Flag, MessageSquare, RefreshCw, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { adminCRMAPI } from '@/services/apiService';
import { AdminPage, AdminState, AdminTableSkeleton } from './AdminPage';
import { AdminCaseDrawer } from './AdminCaseDrawer';
import { Button } from '@/components/ui/button';

type ReportStatus = 'pending' | 'reviewed' | 'dismissed';
type ReportFilter = 'pending' | 'reviewed' | 'all';
type ReviewAction = 'dismiss' | 'flag_listing';

interface ListingReportItem {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage?: string;
  section: string;
  listingStatus: string;
  reporterName: string;
  sellerName: string;
  reason: string;
  details: string;
  status: ReportStatus;
  createdAt: string;
  reviewNotes?: string;
}

const REASON_LABELS: Record<string, string> = {
  spam: 'Spam or scam',
  misleading: 'Misleading information',
  prohibited: 'Prohibited item',
  wrong_cat: 'Wrong category',
  inappropriate: 'Inappropriate content',
  other: 'Other',
};

export const AdminListingReports: React.FC = () => {
  const [items, setItems] = useState<ListingReportItem[]>([]);
  const [filter, setFilter] = useState<ReportFilter>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [collabReport, setCollabReport] = useState<ListingReportItem | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await adminCRMAPI.getListingReports(filter);
      if (!Array.isArray(response.items)) throw new Error('The server returned an invalid report queue');
      setItems(response.items as ListingReportItem[]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load customer reports';
      setLoadError(message);
      console.error('Could not load customer reports:', error);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const review = async (item: ListingReportItem, action: ReviewAction) => {
    setReviewingId(item.id);
    try {
      await adminCRMAPI.reviewListingReport(item.id, action, notes[item.id] ?? '');
      toast.success(action === 'dismiss' ? 'Report dismissed' : 'Listing flagged for moderation');
      setItems(previous => previous.filter(report => report.id !== item.id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not review this report');
      console.error('Could not review customer report:', error);
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <AdminPage
      eyebrow="Trust & safety"
      title="Customer reports"
      description="Review reports submitted against marketplace listings."
      actions={<Button
        type="button"
        variant="outline"
        size="sm"
        disabled={loading}
        onClick={() => void loadReports()}
      >
        <RefreshCw size={14} className={loading ? 'mr-2 animate-spin' : 'mr-2'} />
        Refresh
      </Button>}
    >
      <div className="flex flex-wrap gap-2">
        {([
          ['pending', 'Pending'],
          ['reviewed', 'Reviewed'],
          ['all', 'All reports'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            aria-pressed={filter === value}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === value
                ? 'border-[#43877F] bg-[#EFF6F4] text-[#34776F]'
                : 'border-[#E1E7ED] bg-white text-[#66798D] hover:bg-[#F7F9FA]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <AdminTableSkeleton rows={5} cols={5} />
      ) : loadError ? (
        <AdminState kind="error" title="Reports could not be loaded" description={loadError} />
      ) : items.length === 0 ? (
        <AdminState kind="success" title="No reports in this view" description="Submitted customer reports will appear here for review." />
      ) : (
        <div className="space-y-3">
          {items.map(item => (
            <article key={item.id} className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row">
                {item.listingImage && (
                  <img src={item.listingImage} alt="" className="h-20 w-24 rounded-xl object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-[#34475A]">{item.listingTitle}</h3>
                    <span className="rounded-md bg-[#F1F3F6] px-2 py-0.5 text-[11px] font-semibold capitalize text-[#66798D]">
                      {item.section.replace('-', ' ')}
                    </span>
                    <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      item.status === 'pending' ? 'bg-amber-50 text-amber-800' :
                        item.status === 'dismissed' ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-700'
                    }`}>
                      {item.status}
                    </span>
                  </div>
                  <p className="mt-2 flex items-center gap-2 text-sm font-medium text-red-700">
                    <AlertTriangle size={14} /> {REASON_LABELS[item.reason] ?? item.reason}
                  </p>
                  {item.details && <p className="mt-2 whitespace-pre-wrap text-sm text-[#526070]">{item.details}</p>}
                  <p className="mt-3 text-xs text-[#6E7A8A]">
                    Reported by {item.reporterName} · Seller {item.sellerName} · {new Date(item.createdAt).toLocaleString()}
                  </p>
                  {item.reviewNotes && (
                    <p className="mt-2 text-xs text-[#526070]">Review notes: {item.reviewNotes}</p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCollabReport(item)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D7E2EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                    >
                      <MessageSquare size={13} /> Collaborate / Claim / Escalate
                    </button>
                  </div>
                  {item.status === 'pending' && (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        value={notes[item.id] ?? ''}
                        onChange={event => setNotes(previous => ({ ...previous, [item.id]: event.target.value }))}
                        maxLength={500}
                        placeholder="Optional review note"
                        aria-label={`Review note for ${item.listingTitle}`}
                        className="min-w-0 flex-1 rounded-md border border-[#E1E7ED] px-3 py-2 text-xs outline-none focus:border-[#6FA49E]"
                      />
                      <button
                        type="button"
                        disabled={reviewingId === item.id}
                        onClick={() => void review(item, 'flag_listing')}
                        className="flex items-center justify-center gap-1.5 rounded-md bg-[#347C74] px-3 py-2 text-xs font-semibold text-white hover:bg-[#286C65] disabled:opacity-50"
                      >
                        <Flag size={13} /> Flag listing
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === item.id}
                        onClick={() => void review(item, 'dismiss')}
                        className="flex items-center justify-center gap-1.5 rounded-md border border-[#E1E7ED] px-3 py-2 text-xs font-semibold text-[#66798D] hover:bg-[#F7F9FA] disabled:opacity-50"
                      >
                        <XCircle size={13} /> Dismiss
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <AdminCaseDrawer
        open={Boolean(collabReport)}
        onOpenChange={open => { if (!open) setCollabReport(null); }}
        entityType="report"
        entityId={collabReport?.id ?? ''}
        title={collabReport ? `Report: ${collabReport.listingTitle}` : 'Customer report'}
        onChanged={() => void loadReports()}
      />
    </AdminPage>
  );
};
