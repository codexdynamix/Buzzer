import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Pause, Play } from 'lucide-react';
import { useLocalization } from '@/i18n/LocalizationContext';
import LandingHeroSearch from '@/components/landing/LandingHeroSearch';
import heroMarketImg from '@/assets/images/hero_neighborhood_market_1798738583658.jpg';
import heroApartmentImg from '@/assets/images/hero_apartment_living_1798738584203.jpg';
import heroCafeImg from '@/assets/images/hero_community_cafe_1798738584575.jpg';
import heroEveningImg from '@/assets/images/hero_evening_gathering_1798738585699.jpg';

interface HeroScene {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  path: string;
  image: string;
  alt: string;
  objectPosition: string;
}

const HERO_SCENES: HeroScene[] = [
  {
    id: 'marketplace',
    index: '01',
    title: 'Weekend Markets',
    subtitle: 'Local goods, makers & finds',
    ctaLabel: 'Browse marketplace',
    path: '/dashboard/marketplace',
    image: heroMarketImg,
    alt: 'Sunlit cobblestone neighborhood street hosting a weekend artisan market with handmade ceramics, flowers, and an espresso cart',
    objectPosition: '62% 52%',
  },
  {
    id: 'homes',
    index: '02',
    title: 'Homes & Spaces',
    subtitle: 'Apartments, studios & rentals',
    ctaLabel: 'Explore real estate',
    path: '/dashboard/real-estate',
    image: heroApartmentImg,
    alt: 'Bright modern apartment living room with tall steel-framed windows overlooking leafy neighborhood trees',
    objectPosition: '58% 48%',
  },
  {
    id: 'community',
    index: '03',
    title: 'Cafés & Events',
    subtitle: 'Tables, talks & meetups nearby',
    ctaLabel: 'See events',
    path: '/dashboard/events',
    image: heroCafeImg,
    alt: 'Neighbors talking warmly over coffee at a sunlit outdoor neighborhood cafe patio beneath olive trees',
    objectPosition: '60% 34%',
  },
  {
    id: 'evenings',
    index: '04',
    title: 'After Hours',
    subtitle: 'Night markets & local gatherings',
    ctaLabel: 'Explore community',
    path: '/dashboard/reels',
    image: heroEveningImg,
    alt: 'Outdoor evening neighborhood gathering and pop-up design market beneath warm string lights in a stone courtyard',
    objectPosition: '55% 48%',
  },
];

const ROTATE_MS = 6500;

export default function LandingHero() {
  const navigate = useNavigate();
  const { t } = useLocalization();
  const reduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activeScene = HERO_SCENES[activeIndex];

  useEffect(() => {
    if (reduceMotion || isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex(prev => (prev + 1) % HERO_SCENES.length);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [reduceMotion, isPaused]);

  const handleImageError = (id: string) => {
    setFailedImages(prev => ({ ...prev, [id]: true }));
  };

  return (
    <section
      aria-label="Welcome to Buzzer"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="relative bg-[#FAFAF7]"
    >
      {/* Full-bleed dark architectural canvas */}
      <div className="relative overflow-hidden bg-[#0B1623] text-white pt-[68px]">
        {/* Full-bleed crossfading editorial backdrop */}
        <div className="absolute inset-0">
          <AnimatePresence mode="sync" initial={false}>
            <motion.div
              key={activeScene.id}
              initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 1.04 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.01 : 0.85, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0"
            >
              {!failedImages[activeScene.id] ? (
                <img
                  src={activeScene.image}
                  alt={activeScene.alt}
                  referrerPolicy="no-referrer"
                  loading="eager"
                  decoding="async"
                  onError={() => handleImageError(activeScene.id)}
                  className="h-full w-full object-cover"
                  style={{ objectPosition: activeScene.objectPosition }}
                />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-[#13263B] via-[#0B1623] to-[#1D2D3A]" />
              )}
            </motion.div>
          </AnimatePresence>

          {/* Calibrated directional editorial scrims for WCAG AA contrast & cinematic depth */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(100deg, rgba(11,22,35,0.96) 0%, rgba(11,22,35,0.88) 38%, rgba(11,22,35,0.48) 68%, rgba(11,22,35,0.28) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11,22,35,0.52) 0%, rgba(11,22,35,0) 26%, rgba(11,22,35,0.35) 72%, rgba(11,22,35,0.92) 100%)',
            }}
          />
          {/* Subtle warm architectural glow anchored near bottom horizon */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-45"
            style={{
              background:
                'radial-gradient(ellipse 55% 40% at 22% 85%, rgba(201,169,110,0.22) 0%, transparent 70%)',
            }}
          />
        </div>

        {/* Fine architectural hairline framing inside canvas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-[68px] h-px bg-white/10"
        />

        {/* Main Canvas Content */}
        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-6 pt-8 sm:pt-20 lg:pt-24 pb-8 sm:pb-32 lg:pb-36">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-end">
            {/* Left: Signature Editorial Statement */}
            <div className="lg:col-span-8">
              <p className="text-[13px] font-medium text-[#E5C990] tracking-[0.02em] mb-5 sm:mb-6">
                {t('Local marketplace · Jobs · Homes · Community')}
              </p>

              <h1
                className="font-bold text-[#FBF9F4] leading-[0.99] tracking-[-0.04em] [text-wrap:balance] max-w-[14ch]"
                style={{ fontSize: 'clamp(2.85rem, 6vw, 5.25rem)' }}
              >
                {t('Good things')}
                <br />
                {t('happen')}{' '}
                <span
                  className="font-normal italic text-[#E5C37E] tracking-[-0.02em]"
                  style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}
                >
                  {t('around here.')}
                </span>
              </h1>

              <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-2 md:hidden">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard/home')}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#DFC07A] hover:bg-[#E9CE8E] text-[#0B1623] text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[50px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C37E]"
                >
                  <span>{t('Explore your city')}</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/auth?mode=signup')}
                  className="inline-flex items-center gap-1.5 py-2 text-[15px] font-medium text-[#F5F2EC] hover:text-[#E5C37E] border-b border-white/40 hover:border-[#E5C37E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C37E]"
                >
                  <span>{t('Join for free')}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 md:hidden">
                <LandingHeroSearch idPrefix="mobile-hero" />
              </div>

              <p className="mt-6 sm:mt-7 text-[16px] sm:text-[18px] leading-[1.62] text-[#D7DFEA] max-w-[46ch]">
                {t(
                  'Find your people, your next place, and the little things that make a city feel like yours — all in one place.'
                )}
              </p>

              <div className="mt-8 sm:mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard/home')}
                  className="hidden md:inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-[#DFC07A] hover:bg-[#E9CE8E] text-[#0B1623] text-[15px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[50px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C37E]"
                >
                  <span>{t('Explore your city')}</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/auth?mode=signup')}
                  className="hidden md:inline-flex items-center gap-1.5 py-2 text-[15px] font-medium text-[#F5F2EC] hover:text-[#E5C37E] border-b border-white/40 hover:border-[#E5C37E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C37E]"
                >
                  <span>{t('Join for free')}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Right: Active Scene Editorial Caption & Action */}
            <div className="lg:col-span-4 lg:flex lg:justify-end">
              <div className="border-t border-white/25 pt-4 lg:max-w-[290px] w-full">
                <div className="flex items-center justify-between gap-3 text-[11px] font-medium text-white/75 tabular-nums">
                  <span>
                    {activeScene.index} / 0{HERO_SCENES.length} · {t(activeScene.title)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPaused(prev => !prev)}
                    aria-label={isPaused ? 'Resume backdrop rotation' : 'Pause backdrop rotation'}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/25 text-white/85 hover:bg-white/15 hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    {isPaused ? <Play size={11} /> : <Pause size={11} />}
                  </button>
                </div>

                <p className="mt-1.5 text-[15px] font-medium text-white leading-snug">
                  {t(activeScene.subtitle)}
                </p>

                <button
                  type="button"
                  onClick={() => navigate(activeScene.path)}
                  className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#E5C37E] hover:text-[#F4DDA8] transition-colors cursor-pointer"
                >
                  <span>{t(activeScene.ctaLabel)}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Editorial Chapter Switcher Rail (changes the full-bleed canvas backdrop) */}
          <div
            role="tablist"
            aria-label="Featured neighborhood scenes"
            className="mt-6 sm:mt-14 pt-5 border-t border-white/15 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4"
          >
            {HERO_SCENES.map((scene, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={scene.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveIndex(idx)}
                  className="group relative text-left pt-2.5 pb-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5C37E]"
                >
                  {/* Animated hairline indicator along top of active chapter */}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-[2px] transition-colors duration-200 ${
                      isActive ? 'bg-[#E5C37E]' : 'bg-white/20 group-hover:bg-white/45'
                    }`}
                  />
                  <div className="flex items-baseline gap-2.5">
                    <span
                      className={`text-[11px] font-semibold tabular-nums transition-colors ${
                        isActive ? 'text-[#E5C37E]' : 'text-white/55 group-hover:text-white/80'
                      }`}
                    >
                      {scene.index}
                    </span>
                    <span
                      className={`text-[13px] sm:text-[14px] font-semibold truncate transition-colors ${
                        isActive ? 'text-white' : 'text-white/70 group-hover:text-white'
                      }`}
                    >
                      {t(scene.title)}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-[12px] truncate transition-colors ${
                      isActive ? 'text-white/80' : 'text-white/50 group-hover:text-white/70'
                    }`}
                  >
                    {t(scene.subtitle)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Floating Search Dock bridging the midnight hero canvas and alabaster page */}
      <div className="relative z-20 max-w-7xl mx-auto px-5 sm:px-6 -mt-14 sm:-mt-12 lg:-mt-[46px] pb-8 sm:pb-10 hidden md:block">
        <LandingHeroSearch idPrefix="desktop-hero" />
      </div>
    </section>
  );
}
