import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, MapPin, ChevronDown, Navigation, X, LayoutGrid } from 'lucide-react';
import { toast } from 'sonner';

const POPULAR_CITIES = [
  'All Cities',
  'New York, NY',
  'London, UK',
  'Harare, ZW',
  'Berlin, DE',
  'Toronto, CA',
  'San Francisco, CA',
  'Tokyo, JP',
  'Sydney, AU',
  'Johannesburg, ZA',
];

const SECTORS = [
  { id: 'marketplace', label: 'Marketplace' },
  { id: 'jobs', label: 'Careers & Jobs' },
  { id: 'services', label: 'Services' },
  { id: 'real-estate', label: 'Real Estate' },
  { id: 'transport', label: 'Transport' },
  { id: 'events', label: 'Events' },
];

const POPULAR_SEARCHES = [
  { label: 'MacBook Pro', sector: 'marketplace' },
  { label: 'Studio Apartment', sector: 'real-estate' },
  { label: 'Electrician', sector: 'services' },
  { label: 'Full Stack Dev', sector: 'jobs' },
  { label: 'Vintage Watch', sector: 'marketplace' },
];

export default function LandingHeroSearch({ idPrefix = 'hero' }: { idPrefix?: string }) {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSector, setSelectedSector] = useState('all');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [isDetecting, setIsDetecting] = useState(false);
  const queryId = `${idPrefix}-search-query`;
  const sectorId = `${idPrefix}-search-sector`;
  const cityId = `${idPrefix}-search-city`;

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetSection = selectedSector === 'all' ? 'marketplace' : selectedSector;
    const params = new URLSearchParams();
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    if (selectedCity && selectedCity !== 'All Cities') params.set('city', selectedCity);

    const queryStr = params.toString() ? `?${params.toString()}` : '';
    navigate(`/dashboard/${targetSection}${queryStr}`);
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.info('Geolocation is not supported by your browser.');
      return;
    }
    setIsDetecting(true);
    navigator.geolocation.getCurrentPosition(
      () => {
        setIsDetecting(false);
        setSelectedCity('Near Me (Local Area)');
        toast.success('Location set to your current area.');
      },
      () => {
        setIsDetecting(false);
        setSelectedCity('New York, NY');
        toast.info('Defaulting to New York metro area.');
      },
      { timeout: 6000 }
    );
  };

  const handleQuickSearch = (item: (typeof POPULAR_SEARCHES)[number]) => {
    navigate(`/dashboard/${item.sector}?search=${encodeURIComponent(item.label)}`);
  };

  return (
    <div className="w-full">
      <form
        onSubmit={handleSearch}
        role="search"
        aria-label="Search local listings"
        className="w-full rounded-2xl bg-white border border-[#DED6C6] shadow-[0_22px_54px_rgba(11,22,35,0.16)] p-2 flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-0 transition-shadow focus-within:border-[#C9A96E] focus-within:shadow-[0_24px_60px_rgba(11,22,35,0.2)]"
      >
        {/* Keyword Input */}
        <div className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-2.5 lg:py-3">
          <Search size={18} className="text-[#8F6A2E] shrink-0" aria-hidden="true" />
          <label htmlFor={queryId} className="sr-only">
            Search listings
          </label>
          <input
            id={queryId}
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search items, apartments, jobs, or local services..."
            className="w-full min-w-0 bg-transparent text-[15px] text-[#0F1923] placeholder:text-[#73808E] focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="p-1 rounded-md text-[#6E7A8A] hover:text-[#0F1923] hover:bg-[#F3EFE6] transition-colors shrink-0"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Hairline Divider */}
        <div className="hidden lg:block w-px h-8 bg-[#EAE4D9] shrink-0" aria-hidden="true" />
        <div className="lg:hidden h-px bg-[#EFEAE0] mx-2" aria-hidden="true" />

        {/* Category + City Row on Mobile/Tablet, Inline on Desktop */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-0 lg:shrink-0">
          {/* Category Selector */}
          <div className="relative flex-1 sm:min-w-[175px] flex items-center gap-2.5 px-3.5 py-2.5 lg:py-3">
            <LayoutGrid size={16} className="text-[#8F6A2E] shrink-0" aria-hidden="true" />
            <label htmlFor={sectorId} className="sr-only">
              Category
            </label>
            <select
              id={sectorId}
              value={selectedSector}
              onChange={e => setSelectedSector(e.target.value)}
              className="w-full bg-transparent appearance-none pr-6 text-sm font-medium text-[#0F1923] focus:outline-none cursor-pointer"
            >
              <option value="all">All categories</option>
              {SECTORS.map(sec => (
                <option key={sec.id} value={sec.id}>
                  {sec.label}
                </option>
              ))}
            </select>
            <ChevronDown
              size={15}
              className="text-[#64748B] absolute right-3.5 pointer-events-none"
              aria-hidden="true"
            />
          </div>

          <div className="hidden sm:block w-px h-8 bg-[#EAE4D9] shrink-0" aria-hidden="true" />

          {/* City Selector + Detect Location */}
          <div className="relative flex-1 sm:min-w-[205px] flex items-center gap-2 px-3.5 py-2.5 lg:py-3">
            <MapPin size={16} className="text-[#8F6A2E] shrink-0" aria-hidden="true" />
            <label htmlFor={cityId} className="sr-only">
              City
            </label>
            <select
              id={cityId}
              value={selectedCity}
              onChange={e => setSelectedCity(e.target.value)}
              className="w-full bg-transparent appearance-none pr-6 text-sm font-medium text-[#0F1923] focus:outline-none cursor-pointer"
            >
              {POPULAR_CITIES.map(city => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
              {selectedCity === 'Near Me (Local Area)' && (
                <option value="Near Me (Local Area)">Near Me (Local Area)</option>
              )}
            </select>
            <ChevronDown
              size={15}
              className="text-[#64748B] absolute right-11 pointer-events-none"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={handleDetectLocation}
              disabled={isDetecting}
              title="Use current location"
              aria-label="Use current location"
              className="p-1.5 rounded-lg text-[#52606D] hover:text-[#1A3353] hover:bg-[#F3EFE6] transition-colors shrink-0 disabled:opacity-50"
            >
              <Navigation size={15} className={isDetecting ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          className="lg:ml-2 px-7 py-3.5 rounded-xl bg-[#1A3353] hover:bg-[#12263F] text-white text-sm font-semibold transition-colors shrink-0 flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer min-h-[46px]"
        >
          <Search size={16} aria-hidden="true" />
          <span>Search</span>
        </button>
      </form>

      {/* Quiet Unboxed Quick Searches & Trust Row */}
      <div className="mt-4 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 px-1 text-[13px] text-[#52606D]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="font-medium text-[#6B5A3B]">Popular:</span>
          {POPULAR_SEARCHES.map((item, idx) => (
            <React.Fragment key={item.label}>
              {idx > 0 && (
                <span aria-hidden="true" className="text-[#C8BFB0]">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={() => handleQuickSearch(item)}
                className="text-[#2D3B48] hover:text-[#8F6A2E] underline-offset-4 hover:underline transition-colors whitespace-nowrap cursor-pointer"
              >
                {item.label}
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#647180] shrink-0">
          <span>Free to browse</span>
          <span aria-hidden="true" className="text-[#C8BFB0]">
            ·
          </span>
          <span>Direct messaging</span>
          <span aria-hidden="true" className="text-[#C8BFB0]">
            ·
          </span>
          <span>Zero commission</span>
        </div>
      </div>
    </div>
  );
}
