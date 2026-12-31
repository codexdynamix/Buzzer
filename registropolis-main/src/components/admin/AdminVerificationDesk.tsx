import React, { useState, useEffect, useCallback } from 'react';
import { 
  BadgeCheck, 
  FileText, 
  Check, 
  X, 
  ExternalLink, 
  AlertCircle, 
  Award, 
  Building2, 
  Wrench, 
  Car, 
  ShoppingBag,
  ShieldCheck,
  Eye,
  MessageSquare
} from 'lucide-react';
import { toast } from 'sonner';
import { adminCRMAPI } from '@/services/apiService';
import { AdminPage, AdminPanel, AdminState, AdminTableSkeleton } from './AdminPage';
import { AdminCaseDrawer } from './AdminCaseDrawer';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export interface VerificationRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  vertical: string;
  badgeTitle: string;
  documentType: string;
  documentNumber: string;
  documentImage: string;
  submittedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}

export const AdminVerificationDesk: React.FC = () => {
  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [selectedReq, setSelectedReq] = useState<VerificationRequest | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [collabReq, setCollabReq] = useState<VerificationRequest | null>(null);

  const fetchVerifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await adminCRMAPI.getVerifications();
      if (data.success) {
        const verificationRequests = (data.requests as VerificationRequest[] | undefined) || [];
        setRequests(verificationRequests);
        if (verificationRequests.length > 0 && !selectedReq) {
          setSelectedReq(verificationRequests[0]);
        }
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to load verification requests');
    } finally {
      setIsLoading(false);
    }
  }, [selectedReq]);

  useEffect(() => {
    fetchVerifications();
  }, [fetchVerifications]);

  const handleDecision = async (requestId: string, decision: 'approved' | 'rejected') => {
    try {
      const data = await adminCRMAPI.decideVerification({ requestId, decision, notes: reviewNotes });
      if (data.success) {
        toast.success(
          decision === 'approved' 
            ? 'Gold Verified Badge awarded to provider!' 
            : 'Verification application rejected with notes'
        );
        setRequests(prev => prev.map(r => r.id === requestId ? { ...r, status: decision, reviewNotes } : r));
        if (selectedReq?.id === requestId) {
          setSelectedReq(prev => prev ? { ...prev, status: decision, reviewNotes } : null);
        }
        setReviewNotes('');
      }
    } catch {
      toast.error('Failed to process verification decision');
    }
  };

  const getVerticalIcon = (vertical: string) => {
    switch (vertical) {
      case 'real-estate': return <Building2 size={16} className="text-[#43877F]" />;
      case 'service': return <Wrench size={16} className="text-[#66798D]" />;
      case 'transport': return <Car size={16} className="text-[#66798D]" />;
      default: return <ShoppingBag size={16} className="text-[#43877F]" />;
    }
  };

  const pendingCount = requests.filter(request => request.status === 'pending').length;
  const approvedCount = requests.filter(request => request.status === 'approved').length;

  return (
    <AdminPage
      eyebrow="Trust & safety"
      title="Verification desk"
      description="Review submitted documents and record an approval decision."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#E2E8EE] bg-white px-4 py-3 shadow-sm">
          <p className="text-[11px] text-[#526273]">Pending review</p>
          <p className="mt-1 text-xl font-bold text-[#243447]">{pendingCount}</p>
        </div>
        <div className="rounded-xl border border-[#E2E8EE] bg-white px-4 py-3 shadow-sm">
          <p className="text-[11px] text-[#526273]">Approved</p>
          <p className="mt-1 text-xl font-bold text-[#243447]">{approvedCount}</p>
        </div>
      </div>

      {isLoading ? (
        <AdminTableSkeleton rows={5} cols={4} />
      ) : requests.length === 0 ? (
        <AdminState title="No verification requests" description="Submitted verification documents will appear here." kind="success" />
      ) : (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
          <AdminPanel title="Applications" description={`${requests.length} submitted requests`}>
            <div className="space-y-2">
              {requests.map(request => {
                const isSelected = selectedReq?.id === request.id;
                const statusClass = request.status === 'approved'
                  ? 'bg-[#EFF6F4] text-[#34776F]'
                  : request.status === 'rejected'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-[#FFF7E8] text-[#85651F]';
                return (
                  <button
                    key={request.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedReq(request)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${isSelected ? 'border-[#7EAAA4] bg-[#F4F9F8]' : 'border-[#E7ECF0] bg-white hover:bg-[#FAFBFC]'}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[#34475A]">
                        {getVerticalIcon(request.vertical)}
                        <span className="truncate">{request.userName}</span>
                      </span>
                      <span className={`rounded-md px-2 py-1 text-[11px] font-semibold uppercase ${statusClass}`}>{request.status}</span>
                    </span>
                    <span className="mt-2 block truncate text-xs text-[#34776F]">{request.badgeTitle}</span>
                    <span className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#5E6D7E]">
                      <span className="truncate">Document {request.documentNumber}</span>
                      <span className="shrink-0">{new Date(request.submittedAt).toLocaleDateString()}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </AdminPanel>

          <AdminPanel
            title={selectedReq?.userName || 'Select a request'}
            description={selectedReq?.userEmail}
            actions={selectedReq ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setCollabReq(selectedReq)}>
                <MessageSquare size={13} className="mr-1.5" /> Collaborate
              </Button>
            ) : undefined}
          >
            {selectedReq ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EFF6F4] px-2 py-1 text-[11px] font-semibold capitalize text-[#34776F]">
                      <BadgeCheck size={13} /> {selectedReq.vertical}
                    </span>
                    <p className="mt-2 text-sm font-semibold text-[#34475A]">{selectedReq.badgeTitle}</p>
                  </div>
                  <p className="text-right text-[11px] text-[#526273]">
                    Submitted<br />
                    <span className="font-medium text-[#526273]">{new Date(selectedReq.submittedAt).toLocaleString()}</span>
                  </p>
                </div>

                <div className="rounded-lg border border-[#E7ECF0] bg-[#FAFBFC] p-3 text-xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#526273]">Document registry</p>
                  <p className="mt-1 font-mono text-[#34475A]">{selectedReq.documentNumber}</p>
                </div>

                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold text-[#526273]"><FileText size={14} /> Submitted credential</h4>
                    <a href={selectedReq.documentImage} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-medium text-[#34776F] hover:underline">
                      Open full size <ExternalLink size={12} />
                    </a>
                  </div>
                  <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-lg border border-[#E2E8EE] bg-[#F5F7FA]">
                    <img src={selectedReq.documentImage} alt="Submitted credential" className="h-full w-full object-contain" />
                    <span className="absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 font-mono text-[11px] text-[#526273]">Request {selectedReq.id}</span>
                  </div>
                </div>

                <label className="block space-y-1.5 text-xs font-medium text-[#526273]">
                  Review notes
                  <Textarea
                    value={reviewNotes}
                    onChange={event => setReviewNotes(event.target.value)}
                    placeholder="Record the verification checks or reason for rejection."
                    rows={3}
                  />
                </label>

                {selectedReq.status === 'pending' && (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-[#E8EDF2] pt-3">
                    <Button type="button" variant="outline" onClick={() => void handleDecision(selectedReq.id, 'rejected')}>
                      <X size={14} className="mr-1.5" /> Reject
                    </Button>
                    <Button type="button" onClick={() => void handleDecision(selectedReq.id, 'approved')} className="bg-[#347C74] hover:bg-[#286C65]">
                      <Award size={14} className="mr-1.5" /> Approve request
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <AdminState title="Choose a request" description="Select an application to inspect its credential." />
            )}
          </AdminPanel>
        </div>
      )}
      <AdminCaseDrawer
        open={Boolean(collabReq)}
        onOpenChange={open => { if (!open) setCollabReq(null); }}
        entityType="verification"
        entityId={collabReq?.id ?? ''}
        title={collabReq ? `Verification: ${collabReq.userName}` : 'Verification case'}
        onChanged={() => void fetchVerifications()}
      />
    </AdminPage>
  );
};
