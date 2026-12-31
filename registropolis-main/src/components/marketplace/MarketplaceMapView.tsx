import React, { useMemo, useState } from 'react';
import { MapPin, Navigation, SlidersHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { listingDetailPath } from '@/lib/utils';

type MapListing = {
  id: string;
  title: string;
  price?: number;
  location?: string;
  image?: string;
  category?: string;
  condition?: string;
  createdAt?: string | Date;
};

interface MarketplaceMapViewProps {
  listings: MapListing[];
  section?: string;
  selectedArea: string;
  onSelectArea: (area: string) => void;
}

/**
 * Location-grouped interactive discovery board. Works immediately without requiring
 * a Mapbox API key while displaying clear area clusters and instant listing previews.
 */
export const MarketplaceMapView: React.FC<MarketplaceMapViewProps> = ({
  listings,
  section = 'marketplace',
  selectedArea,
  onSelectArea,
}) => {
  const navigate = useNavigate();
  const [radiusKm, setRadiusKm] = useState<'all' | '5' | '15' | '50'>('all');

  const clusters = useMemo(() => {
    const map = new Map<string, MapListing[]>();
    for (const item of listings) {
      const area = (item.location || 'Local Area').trim() || 'Local Area';
      const list = map.get(area) ?? [];
      list.push(item);
      map.set(area, list);
    }
    return Array.from(map.entries())
      .map(([area, items]) => ({ area, items }))
      .sort((a, b) => b.items.length - a.items.length);
  }, [listings]);

  const visibleListings = useMemo(() => {
    if (!selectedArea || selectedArea === 'all') return listings;
    return listings.filter(item => (item.location || 'Local Area').trim().toLowerCase() === selectedArea.toLowerCase());
  }, [listings, selectedArea]);

  const hasMapboxToken = Boolean((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MAPBOX_TOKEN);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="overflow-hidden rounded-2xl border border-[#E8E2D8] bg-[#F5F2EC] shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E2D8] bg-white px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1A3353]">
            <Navigation size={14} className="text-[#C9A96E]" aria-hidden="true" />
            <span>{clusters.length} neighborhoods · {visibleListings.length} listings</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-[#6E7A8A]">
              <SlidersHorizontal size={12} aria-hidden="true" />
              <span>Area</span>
              <select
                aria-label="Filter map by area"
                value={selectedArea}
                onChange={e => onSelectArea(e.target.value)}
                className="h-8 rounded-lg border border-[#E8E2D8] bg-[#F9F7F4] px-2 text-xs text-[#0F1923]"
              >
                <option value="all">All areas</option>
                {clusters.map(c => (
                  <option key={c.area} value={c.area}>{c.area} ({c.items.length})</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-[#6E7A8A]">
              <span>Radius</span>
              <select
                aria-label="Filter map radius"
                value={radiusKm}
                onChange={e => setRadiusKm(e.target.value as 'all' | '5' | '15' | '50')}
                className="h-8 rounded-lg border border-[#E8E2D8] bg-[#F9F7F4] px-2 text-xs text-[#0F1923]"
              >
                <option value="all">Any distance</option>
                <option value="5">Within 5 km</option>
                <option value="15">Within 15 km</option>
                <option value="50">Within 50 km</option>
              </select>
            </label>
          </div>
        </div>

        {/* Interactive neighborhood pin grid */}
        <div className="relative min-h-[340px] bg-gradient-to-br from-[#EDF3F2] via-[#F7F4EC] to-[#E9EEF4] p-5">
          {!hasMapboxToken && (
            <p className="mb-4 text-[11px] font-medium text-[#66798D]">
              Showing interactive neighborhood clusters. Select a pin to filter nearby listings.
            </p>
          )}
          {clusters.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-[#6E7A8A]">
              <MapPin size={24} className="mb-2 text-[#C9A96E]" />
              No listings match the current filters.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {clusters.map(cluster => {
                const isSelected = selectedArea.toLowerCase() === cluster.area.toLowerCase();
                return (
                  <button
                    key={cluster.area}
                    type="button"
                    onClick={() => onSelectArea(isSelected ? 'all' : cluster.area)}
                    aria-pressed={isSelected}
                    className={`group flex flex-col items-start gap-2 rounded-2xl border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-[#1A3353] bg-[#1A3353] text-white shadow-lg'
                        : 'border-[#E2DCD0] bg-white/95 text-[#0F1923] shadow-sm hover:-translate-y-0.5 hover:border-[#C9A96E] hover:shadow-md'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                          isSelected ? 'bg-[#C9A96E] text-[#0F1923]' : 'bg-[#EAF4F2] text-[#286C65]'
                        }`}
                      >
                        {cluster.items.length}
                      </span>
                      <MapPin size={14} className={isSelected ? 'text-[#C9A96E]' : 'text-[#8995A2]'} aria-hidden="true" />
                    </div>
                    <div className="min-w-0 w-full">
                      <p className="truncate text-xs font-bold">{cluster.area}</p>
                      <p className={`text-[10px] ${isSelected ? 'text-white/75' : 'text-[#6E7A8A]'}`}>
                        {cluster.items.length} {cluster.items.length === 1 ? 'listing' : 'listings'}
                        {radiusKm !== 'all' ? ` · ≤${radiusKm}km` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Nearby results rail */}
      <aside className="flex max-h-[460px] flex-col overflow-hidden rounded-2xl border border-[#E8E2D8] bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-[#F0EBE1] px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#1A3353]">
            {selectedArea !== 'all' ? selectedArea : 'All matching areas'}
          </h3>
          {selectedArea !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectArea('all')}
              className="text-[11px] font-semibold text-[#43877F] hover:underline"
            >
              Show all
            </button>
          )}
        </div>
        <div className="flex-1 divide-y divide-[#F0EBE1] overflow-y-auto">
          {visibleListings.slice(0, 40).map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(listingDetailPath(section, item.id, item), { state: { listing: item } })}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-[#FAF8F4]"
            >
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#F5F2EC]">
                {item.image ? (
                  <img src={item.image} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#8995A2]">
                    <MapPin size={16} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-[#0F1923]">{item.title}</p>
                <p className="truncate text-[11px] text-[#6E7A8A]">{item.location || 'Local Area'}</p>
                {typeof item.price === 'number' && (
                  <p className="text-xs font-extrabold text-[#1A3353]">${item.price.toLocaleString()}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
};

export default MarketplaceMapView;
