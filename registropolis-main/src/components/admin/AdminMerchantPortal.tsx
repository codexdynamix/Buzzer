import React, { useState, useEffect, useCallback } from 'react';
import { CalendarDays, MapPin, Megaphone, Phone, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { adminBackofficeAPI, adminCRMAPI, businessesAPI } from '@/services/apiService';
import type { AdCampaign } from '@/types/adminTypes';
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

export interface MerchantItem {
  id: string;
  name: string;
  category: string;
  rating: number;
  reviews: number;
  location: string;
  phone: string;
  email: string;
  image: string;
  isSponsored: boolean;
  adHeadline?: string;
  adTag?: string;
  impressions: number;
  clicks: number;
  ctr: string;
  leadsGenerated: number | null;
  tier: string;
}

const SLOTS: Array<{ value: AdCampaign['slot']; label: string }> = [
  { value: 'hero_banner', label: 'Hero banner' },
  { value: 'feed_card', label: 'Feed card' },
  { value: 'search_top', label: 'Top of search' },
  { value: 'sidebar_spotlight', label: 'Sidebar spotlight' },
];

const STATUSES: Array<{ value: AdCampaign['status']; label: string }> = [
  { value: 'draft', label: 'Draft' },
  { value: 'pending', label: 'Pending review' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'ended', label: 'Ended' },
];

const VERTICALS = ['marketplace', 'real-estate', 'job', 'transport', 'service', 'event'] as const;

const STATUS_BADGE: Record<AdCampaign['status'], string> = {
  draft: 'bg-[#F1F3F6] text-[#66798D]',
  pending: 'bg-[#FFF3D7] text-[#806221]',
  active: 'bg-[#EFF6F4] text-[#34776F]',
  paused: 'bg-[#EEF2F8] text-[#4C5C6D]',
  ended: 'bg-[#FCECE9] text-[#A14635]',
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const plusDaysIso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export const AdminMerchantPortal: React.FC = () => {
  const [subTab, setSubTab] = useState<'directory' | 'campaigns'>('directory');
  const [merchants, setMerchants] = useState<MerchantItem[]>([]);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [search, setSearch] = useState('');
  const [filterTier, setFilterTier] = useState<'all' | 'sponsored' | 'standard'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingCampaigns, setIsLoadingCampaigns] = useState(false);
  const [pendingSponsorIds, setPendingSponsorIds] = useState<Set<string>>(new Set());

  // Campaign dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<AdCampaign | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdCampaign | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<{
    businessId: string;
    slot: AdCampaign['slot'];
    tag: string;
    headline: string;
    targetVerticals: string[];
    startDate: string;
    endDate: string;
    status: AdCampaign['status'];
  }>({
    businessId: '',
    slot: 'feed_card',
    tag: 'Sponsored Partner',
    headline: '',
    targetVerticals: ['marketplace'],
    startDate: todayIso(),
    endDate: plusDaysIso(30),
    status: 'draft',
  });

  const fetchMerchants = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await adminCRMAPI.getMerchants();
      if (data.success) {
        setMerchants((data.merchants as MerchantItem[] | undefined) || []);
      } else {
        toast.error('The merchant directory could not be loaded');
      }
    } catch {
      toast.error('Failed to load merchant data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchCampaigns = useCallback(async () => {
    setIsLoadingCampaigns(true);
    try {
      const data = await adminBackofficeAPI.getAdCampaigns();
      setCampaigns(Array.isArray(data.campaigns) ? data.campaigns : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load ad campaigns');
    } finally {
      setIsLoadingCampaigns(false);
    }
  }, []);

  useEffect(() => {
    void fetchMerchants();
    void fetchCampaigns();
  }, [fetchMerchants, fetchCampaigns]);

  const toggleSponsor = async (merchantId: string) => {
    if (pendingSponsorIds.has(merchantId)) return;
    setPendingSponsorIds(previous => new Set(previous).add(merchantId));
    try {
      const data = await businessesAPI.toggleSponsor(merchantId, { adTag: 'Sponsored Partner', adHeadline: 'Featured Community Partner • Verified Buzzer Merchant' });
      if (data.success) {
        toast.success(data.message || 'Updated merchant ad status');
        setMerchants(previous => previous.map(merchant => merchant.id === merchantId
          ? {
            ...merchant,
            isSponsored: Boolean(data.isSponsored),
            tier: data.isSponsored ? 'Premium Partner' : 'Standard Merchant',
          }
          : merchant));
      } else {
        toast.error(data.message || 'Failed to update merchant placement');
      }
    } catch {
      toast.error('Failed to toggle merchant ad tier');
    } finally {
      setPendingSponsorIds(previous => {
        const next = new Set(previous);
        next.delete(merchantId);
        return next;
      });
    }
  };

  const openCreateCampaign = () => {
    setEditingCampaign(null);
    setForm({
      businessId: merchants[0]?.id ?? '',
      slot: 'feed_card',
      tag: 'Sponsored Partner',
      headline: '',
      targetVerticals: ['marketplace'],
      startDate: todayIso(),
      endDate: plusDaysIso(30),
      status: 'draft',
    });
    setDialogOpen(true);
  };

  const openEditCampaign = (campaign: AdCampaign) => {
    setEditingCampaign(campaign);
    setForm({
      businessId: campaign.businessId,
      slot: campaign.slot,
      tag: campaign.tag,
      headline: campaign.headline,
      targetVerticals: [...campaign.targetVerticals],
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      status: campaign.status,
    });
    setDialogOpen(true);
  };

  const saveCampaign = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.businessId || !form.headline.trim()) {
      toast.error('Select a business and enter a campaign headline');
      return;
    }
    try {
      setIsSaving(true);
      if (editingCampaign) {
        await adminBackofficeAPI.updateAdCampaign(editingCampaign.id, {
          slot: form.slot,
          tag: form.tag.trim() || 'Sponsored Partner',
          headline: form.headline.trim(),
          targetVerticals: form.targetVerticals,
          startDate: form.startDate,
          endDate: form.endDate,
          status: form.status,
        });
        toast.success('Campaign updated');
      } else {
        await adminBackofficeAPI.createAdCampaign({
          businessId: form.businessId,
          slot: form.slot,
          tag: form.tag.trim() || 'Sponsored Partner',
          headline: form.headline.trim(),
          targetVerticals: form.targetVerticals,
          startDate: form.startDate,
          endDate: form.endDate,
          status: form.status,
        });
        toast.success('Campaign created');
      }
      setDialogOpen(false);
      await Promise.all([fetchCampaigns(), fetchMerchants()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save campaign');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeleteCampaign = async () => {
    if (!deleteTarget) return;
    try {
      setIsSaving(true);
      await adminBackofficeAPI.deleteAdCampaign(deleteTarget.id);
      toast.success('Campaign removed');
      setDeleteTarget(null);
      await fetchCampaigns();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete campaign');
    } finally {
      setIsSaving(false);
    }
  };

  const updateCampaignStatus = async (campaign: AdCampaign, status: AdCampaign['status']) => {
    try {
      await adminBackofficeAPI.updateAdCampaign(campaign.id, { status });
      toast.success(`Campaign marked ${status}`);
      await Promise.all([fetchCampaigns(), fetchMerchants()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update campaign status');
    }
  };

  const filteredMerchants = merchants.filter(m => {
    const matchesSearch = m.name.toLowerCase().includes(search.toLowerCase()) ||
                          m.category.toLowerCase().includes(search.toLowerCase()) ||
                          m.location.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (filterTier === 'sponsored') return m.isSponsored;
    if (filterTier === 'standard') return !m.isSponsored;
    return true;
  });

  const sponsoredCount = merchants.filter(m => m.isSponsored).length;
  const activeCampaigns = campaigns.filter(c => c.status === 'active').length;
  const totalImpressions = merchants.reduce((total, merchant) => total + merchant.impressions, 0);
  const totalClicks = merchants.reduce((total, merchant) => total + merchant.clicks, 0);

  return (
    <AdminPage
      eyebrow="Catalog & Content"
      title="Business & advertising"
      description="Review merchant profiles and manage non-payment sponsored placements and campaign schedules."
      actions={
        <div className="flex items-center gap-1 rounded-lg border border-[#E2E8EE] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('directory')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subTab === 'directory' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
            }`}
          >
            Directory ({merchants.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('campaigns')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subTab === 'campaigns' ? 'bg-[#EAF4F2] text-[#246D65]' : 'text-[#59697A] hover:bg-[#F5F7FA]'
            }`}
          >
            Ad Campaigns ({campaigns.length})
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Businesses" value={merchants.length} detail="Registered merchant profiles" />
        <AdminMetric label="Sponsored partners" value={sponsoredCount} detail={`${activeCampaigns} active campaigns`} />
        <AdminMetric label="Ad impressions" value={totalImpressions.toLocaleString()} detail="Sponsored cards viewed by visitors" />
        <AdminMetric label="Ad clicks" value={totalClicks.toLocaleString()} detail="Inquiries and contact actions" />
      </div>

      {subTab === 'directory' ? (
        <AdminPanel
          title="Merchant directory"
          description={`${filteredMerchants.length.toLocaleString()} of ${merchants.length.toLocaleString()} businesses`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search aria-hidden="true" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8995A2]" />
                <Input
                  aria-label="Search merchants"
                  placeholder="Search merchants"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  className="h-9 pl-9 text-xs"
                />
              </div>
              <select
                aria-label="Filter merchants by tier"
                value={filterTier}
                onChange={event => setFilterTier(event.target.value as typeof filterTier)}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
              >
                <option value="all">All tiers</option>
                <option value="sponsored">Sponsored</option>
                <option value="standard">Standard</option>
              </select>
              <Button type="button" variant="outline" size="icon" aria-label="Refresh merchants" onClick={() => void fetchMerchants()} disabled={isLoading}>
                <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
              </Button>
            </div>
          }
        >
          {isLoading ? (
            <AdminState title="Loading merchants" description="Fetching merchant directory." />
          ) : filteredMerchants.length === 0 ? (
            <AdminState
              title="No merchants found"
              description={search || filterTier !== 'all' ? 'Try a different search or tier filter.' : 'Merchant profiles will appear here.'}
              kind={search || filterTier !== 'all' ? 'empty' : 'success'}
            />
          ) : (
            <>
              <div className="grid gap-3 lg:hidden">
                {filteredMerchants.map(merchant => (
                  <article key={merchant.id} className="rounded-xl border border-[#E2E8EE] bg-white p-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <img src={merchant.image} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-[#E5EAF0] bg-[#F5F7FA] object-cover" />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold text-[#34475A]">{merchant.name}</h3>
                        <p className="truncate text-xs text-[#778596]">{merchant.category}</p>
                      </div>
                      <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold ${merchant.isSponsored ? 'bg-[#EFF6F4] text-[#34776F]' : 'bg-[#F1F3F6] text-[#66798D]'}`}>
                        {merchant.tier}
                      </span>
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-[#617184]">
                      <p className="flex items-center gap-1.5"><MapPin size={12} aria-hidden="true" />{merchant.location}</p>
                      <p className="flex items-center gap-1.5"><Phone size={12} aria-hidden="true" />{merchant.phone || 'No phone listed'}</p>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-[#F8FAFB] p-2 text-center">
                      <div><p className="text-[10px] text-[#8995A2]">Impressions</p><p className="mt-0.5 font-semibold text-[#526273]">{merchant.impressions.toLocaleString()}</p></div>
                      <div><p className="text-[10px] text-[#8995A2]">Clicks</p><p className="mt-0.5 font-semibold text-[#526273]">{merchant.clicks.toLocaleString()}</p></div>
                      <div><p className="text-[10px] text-[#8995A2]">CTR</p><p className="mt-0.5 font-semibold text-[#526273]">{merchant.ctr}</p></div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={merchant.isSponsored ? 'outline' : 'default'}
                      className="mt-3 w-full"
                      disabled={pendingSponsorIds.has(merchant.id)}
                      onClick={() => void toggleSponsor(merchant.id)}
                    >
                      {pendingSponsorIds.has(merchant.id) ? 'Updating…' : merchant.isSponsored ? 'Remove promotion' : 'Promote'}
                    </Button>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Business</th>
                      <th className="px-3 py-2.5 font-semibold">Location & contact</th>
                      <th className="px-3 py-2.5 font-semibold">Impressions</th>
                      <th className="px-3 py-2.5 font-semibold">Clicks</th>
                      <th className="px-3 py-2.5 font-semibold">CTR</th>
                      <th className="px-3 py-2.5 font-semibold">Tier</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Placement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F5]">
                    {filteredMerchants.map(merchant => (
                      <tr key={merchant.id} className="transition-colors hover:bg-[#FAFCFC]">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <img src={merchant.image} alt="" className="h-9 w-9 shrink-0 rounded-lg border border-[#E5EAF0] bg-[#F5F7FA] object-cover" />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#34475A]">{merchant.name}</div>
                              <div className="mt-0.5 text-[11px] text-[#778596]">{merchant.category}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[#526273]">
                          <div className="flex items-center gap-1.5"><MapPin size={12} />{merchant.location}</div>
                          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#8995A2]"><Phone size={11} />{merchant.phone || 'No phone listed'}</div>
                        </td>
                        <td className="px-3 py-3 text-[#526273]">{merchant.impressions.toLocaleString()}</td>
                        <td className="px-3 py-3 text-[#526273]">{merchant.clicks.toLocaleString()}</td>
                        <td className="px-3 py-3 text-[#526273]">{merchant.ctr}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex rounded-md px-2 py-1 text-[10px] font-semibold ${merchant.isSponsored ? 'bg-[#EFF6F4] text-[#34776F]' : 'bg-[#F1F3F6] text-[#66798D]'}`}>
                            {merchant.tier}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={merchant.isSponsored ? 'outline' : 'default'}
                            disabled={pendingSponsorIds.has(merchant.id)}
                            onClick={() => void toggleSponsor(merchant.id)}
                          >
                            {pendingSponsorIds.has(merchant.id) ? 'Updating…' : merchant.isSponsored ? 'Remove promotion' : 'Promote'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </AdminPanel>
      ) : (
        <AdminPanel
          title="Placement campaigns"
          description="Schedule banner, feed card, search, and spotlight placements. No billing or payment processing is handled here."
          actions={
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="icon" aria-label="Refresh campaigns" onClick={() => void fetchCampaigns()} disabled={isLoadingCampaigns}>
                <RefreshCw size={15} className={isLoadingCampaigns ? 'animate-spin' : ''} />
              </Button>
              <Button type="button" size="sm" onClick={openCreateCampaign} disabled={merchants.length === 0}>
                <Plus size={14} className="mr-1.5" /> New campaign
              </Button>
            </div>
          }
        >
          {isLoadingCampaigns ? (
            <AdminState title="Loading campaigns" description="Fetching scheduled placements." />
          ) : campaigns.length === 0 ? (
            <AdminState
              title="No ad campaigns yet"
              description="Create a sponsored placement campaign to highlight a verified partner across selected verticals."
              action={
                <Button type="button" size="sm" onClick={openCreateCampaign} disabled={merchants.length === 0}>
                  <Megaphone size={14} className="mr-1.5" /> Create first campaign
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-[#E8EDF2] bg-[#F8FAFB] text-[10px] uppercase tracking-wide text-[#778596]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Campaign</th>
                    <th className="px-3 py-2.5 font-semibold">Slot & verticals</th>
                    <th className="px-3 py-2.5 font-semibold">Schedule</th>
                    <th className="px-3 py-2.5 font-semibold">Performance</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5]">
                  {campaigns.map(campaign => {
                    const ctr = campaign.impressions > 0
                      ? `${((campaign.clicks / campaign.impressions) * 100).toFixed(1)}%`
                      : '0.0%';
                    return (
                      <tr key={campaign.id} className="hover:bg-[#FAFCFC]">
                        <td className="px-3 py-3">
                          <div className="font-semibold text-[#243447]">{campaign.headline}</div>
                          <div className="mt-0.5 text-[11px] text-[#778596]">
                            {campaign.businessName || campaign.businessId} · {campaign.tag}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-[#425467]">
                            {SLOTS.find(s => s.value === campaign.slot)?.label ?? campaign.slot}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(campaign.targetVerticals.length ? campaign.targetVerticals : ['all']).map(v => (
                              <Badge key={v} variant="outline" className="text-[10px]">{v}</Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[#526273]">
                          <div className="flex items-center gap-1.5">
                            <CalendarDays size={12} />
                            <span>{campaign.startDate} → {campaign.endDate}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[#526273]">
                          <div>{campaign.impressions.toLocaleString()} imp · {campaign.clicks.toLocaleString()} clicks</div>
                          <div className="text-[11px] text-[#8995A2]">CTR {ctr}</div>
                        </td>
                        <td className="px-3 py-3">
                          <select
                            aria-label={`Status for ${campaign.headline}`}
                            value={campaign.status}
                            onChange={event => void updateCampaignStatus(campaign, event.target.value as AdCampaign['status'])}
                            className={`rounded-md border border-transparent px-2 py-1 text-[11px] font-semibold ${STATUS_BADGE[campaign.status]}`}
                          >
                            {STATUSES.map(status => (
                              <option key={status.value} value={status.value}>{status.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button type="button" size="sm" variant="outline" onClick={() => openEditCampaign(campaign)}>
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Delete campaign ${campaign.headline}`}
                              onClick={() => setDeleteTarget(campaign)}
                            >
                              <Trash2 size={14} className="text-red-600" />
                            </Button>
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
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingCampaign ? 'Edit placement campaign' : 'New placement campaign'}</DialogTitle>
            <DialogDescription>
              Configure sponsored placement slot, creative copy, and target verticals. No billing information is collected.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={event => void saveCampaign(event)} className="space-y-3">
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Business partner</span>
              <select
                value={form.businessId}
                disabled={Boolean(editingCampaign)}
                onChange={event => setForm(prev => ({ ...prev, businessId: event.target.value }))}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                required
              >
                <option value="">Select a business…</option>
                {merchants.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.category})</option>
                ))}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Placement slot</span>
                <select
                  value={form.slot}
                  onChange={event => setForm(prev => ({ ...prev, slot: event.target.value as AdCampaign['slot'] }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  {SLOTS.map(slot => <option key={slot.value} value={slot.value}>{slot.label}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Status</span>
                <select
                  value={form.status}
                  onChange={event => setForm(prev => ({ ...prev, status: event.target.value as AdCampaign['status'] }))}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  {STATUSES.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Badge tag</span>
              <Input
                value={form.tag}
                maxLength={40}
                onChange={event => setForm(prev => ({ ...prev, tag: event.target.value }))}
                placeholder="Sponsored Partner"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-[#34475A]">
              <span>Headline</span>
              <Input
                value={form.headline}
                maxLength={140}
                required
                onChange={event => setForm(prev => ({ ...prev, headline: event.target.value }))}
                placeholder="Featured Community Partner • Verified Local Service"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>Start date</span>
                <Input type="date" value={form.startDate} onChange={event => setForm(prev => ({ ...prev, startDate: event.target.value }))} />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#34475A]">
                <span>End date</span>
                <Input type="date" value={form.endDate} onChange={event => setForm(prev => ({ ...prev, endDate: event.target.value }))} />
              </label>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#34475A]">Target verticals</span>
              <div className="flex flex-wrap gap-1.5">
                {VERTICALS.map(vertical => {
                  const active = form.targetVerticals.includes(vertical);
                  return (
                    <button
                      key={vertical}
                      type="button"
                      onClick={() => setForm(prev => ({
                        ...prev,
                        targetVerticals: prev.targetVerticals.includes(vertical)
                          ? prev.targetVerticals.filter(v => v !== vertical)
                          : [...prev.targetVerticals, vertical],
                      }))}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                        active ? 'border-[#43877F] bg-[#EAF4F2] text-[#246D65]' : 'border-[#E2E8EE] bg-white text-[#59697A]'
                      }`}
                    >
                      {vertical}
                    </button>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? 'Saving…' : editingCampaign ? 'Save changes' : 'Create campaign'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleteTarget?.headline}" will be removed from the placement schedule.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={event => {
                event.preventDefault();
                void confirmDeleteCampaign();
              }}
            >
              Delete campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};
