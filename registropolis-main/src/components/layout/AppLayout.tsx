import React from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import AnimatedTransition from '../common/AnimatedTransition';
import FloatingNavHub from './FloatingNavHub';
import BuzzerBadge from './BuzzerBadge';
import OfflineIndicator from '../common/OfflineIndicator';

interface AppLayoutProps {
  children: React.ReactNode;
  fullWidth?: boolean;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';
  centered?: boolean;
  noAnimation?: boolean;
  withSidebar?: boolean;
}

const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  fullWidth = false,
  maxWidth = '2xl',
  centered = false,
  noAnimation = false,
  withSidebar = true,
}) => {
  const location = useLocation();

  return (
    /*
     * Use 100dvh (dynamic viewport height) instead of h-screen (100vh).
     * On mobile browsers, 100vh includes the address bar and can be larger
     * than the visible area, pushing content off-screen.
     * 100dvh always equals the currently visible viewport.
     */
    <div
      className="flex overflow-hidden bg-background w-full"
      style={{ height: 'calc(100dvh - var(--account-view-banner-height, 0px))' }}
      data-testid="app-layout"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-lg focus:bg-[#1A3353] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <main
        id="main-content"
        tabIndex={-1}
        className={[
          'min-w-0 flex-1 min-h-0 flex flex-col overflow-hidden w-full pt-16 outline-none',
          centered ? 'items-center justify-center' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {noAnimation ? (
          children
        ) : (
          <AnimatePresence mode="wait">
            <AnimatedTransition key={location.pathname}>
              {children}
            </AnimatedTransition>
          </AnimatePresence>
        )}
      </main>

      {withSidebar && <FloatingNavHub />}
      <BuzzerBadge hideOnDesktop={withSidebar} />
      <OfflineIndicator />
    </div>
  );
};

export default AppLayout;
