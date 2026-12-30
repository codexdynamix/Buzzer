import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, Phone, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { adminCRMAPI, businessesAPI } from '@/services/apiService';
import { AdminMetric, AdminPage, AdminPanel, AdminState } from './AdminPage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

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

export const AdminMerchantPortal: React.FC = () => {
  const [merchants, setMerchants] = useState<MerchantItem[]>([]);
  const [search, setSearch] = useState('');
  const [filterTier, setFilterTier] = useState<'all' | 'sponsored' | 'standard'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [pendingSponsorIds, setPendingSponsorIds] = useState<Set<string>>(new Set());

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

  useEffect(() => {
    fetchMerchants();
  }, [fetchMerchants]);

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
  const totalImpressions = merchants.reduce((total, merchant) => total + merchant.impressions, 0);
  const totalClicks = merchants.reduce((total, merchant) => total + merchant.clicks, 0);

  return (
    <AdminPage
      eyebrow="Operations"
      title="Business & advertising"
      description="Review merchant profiles and manage sponsored placement."
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetric label="Businesses" value={merchants.length} detail="Registered merchant profiles" />
        <AdminMetric label="Sponsored partners" value={sponsoredCount} detail="Receiving premium placement" />
        <AdminMetric label="Ad impressions" value={totalImpressions.toLocaleString()} detail="Sponsored cards viewed by visitors" />
        <AdminMetric label="Ad clicks" value={totalClicks.toLocaleString()} detail="Inquiries and contact actions" />
      </div>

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
    </AdminPage>
  );
};
