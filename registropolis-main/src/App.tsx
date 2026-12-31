import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { GuestGateProvider } from "@/context/GuestGateContext";
import { SidebarProvider } from "@/context/SidebarContext";
import { UserListingsProvider } from "@/context/UserListingsContext";
import { ChatProvider } from "@/context/ChatContext";
import { SavedProvider } from "@/context/SavedContext";
import { RecentlyViewedProvider } from "@/context/RecentlyViewedContext";
import { ReviewsProvider } from "@/context/ReviewsContext";
import { SellerCompareProvider } from "@/context/SellerCompareContext";
import { PriceAlertProvider } from "@/context/PriceAlertContext";
import { LocalizationProvider } from "@/i18n/LocalizationContext";
import { NotificationProvider } from "@/context/NotificationContext";
import { adminAnalyticsService } from "@/services/adminAnalyticsService";
import AccountMenu from "@/components/layout/AccountMenu";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import ListingDetailRoute from "./pages/ListingDetailRoute";
import SavedListingsPage from "./pages/SavedListingsPage";
import RecentlyViewedPage from "./pages/RecentlyViewedPage";
import SellerProfilePage from "./pages/SellerProfilePage";
import PublicStorePage from "./pages/PublicStorePage";
import SellerComparePage from "./pages/SellerComparePage";
import PriceAlertsPage from "./pages/PriceAlertsPage";
import NotFound from "./pages/NotFound";
import Admin from "./pages/Admin";
import AdminLoginPage from "./pages/AdminLoginPage";
import AdminBootstrapPage from "./pages/AdminBootstrapPage";
import AuthPage from "./pages/AuthPage";
import AdminRouteGuard from "@/components/admin/AdminRouteGuard";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import BuyerOrdersPage from "./pages/BuyerOrdersPage";
import ProfilePage from "./pages/ProfilePage";
import SellerCompareBar from "@/components/compare/SellerCompareBar";
import AppErrorBoundary from "@/components/common/AppErrorBoundary";
import PlatformAnnouncementBanner from "@/components/common/PlatformAnnouncementBanner";
import { AnimatePresence } from "framer-motion";
import { useEffect, useLayoutEffect, useRef } from "react";

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F0E8] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#1a1f36] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!isAuthenticated) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/auth?redirect=${encodeURIComponent(returnTo)}`} replace />;
  }
  return <>{children}</>;
};

const BrowseRoute = ({ children }: { children: React.ReactNode }) => {
  const { isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F0E8] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#1a1f36] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  return <>{children}</>;
};

const GUEST_BROWSE_SECTIONS = new Set([
  'home', 'marketplace', 'jobs', 'services', 'events', 'transport', 'real-estate', 'reels', 'business',
]);

const SectionRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const params = useParams<{ section?: string }>();
  const section = params.section ?? '';
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F0E8] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-[#1a1f36] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  if (!GUEST_BROWSE_SECTIONS.has(section) && !isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
};

const AccountViewRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAccountView } = useAuth();
  return isAccountView ? <Navigate to="/" replace /> : <>{children}</>;
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5 * 60 * 1000 },
  },
});

const ThemeInitializer = () => {
  useEffect(() => {
    const theme = localStorage.getItem('buzzer-theme') === 'dark' ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme === 'light');
    const language = localStorage.getItem('buzzer-language') ?? 'en';
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, []);
  return null;
};

const ANALYTICS_PAGE_CATEGORIES = new Set([
  'home', 'saved', 'recently-viewed', 'compare', 'price-alerts', 'profile', 'orders',
  'reels', 'messages', 'marketplace', 'jobs', 'services', 'real-estate', 'transport',
  'events', 'my-listings', 'settings', 'help', 'business',
]);

const getAnalyticsPageCategory = (pathname: string) => {
  if (pathname === '/') return 'home';
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/auth')) return 'auth';
  if (pathname.startsWith('/shop/') || pathname.startsWith('/dashboard/seller/')) return 'storefront';
  if (pathname.startsWith('/dashboard/')) {
    const section = pathname.split('/')[2];
    return ANALYTICS_PAGE_CATEGORIES.has(section) ? section : 'listing-detail';
  }
  return 'listing-detail';
};

const PageViewTracker = () => {
  const { isAccountView } = useAuth();
  const { pathname } = useLocation();

  useEffect(() => {
    if (isAccountView) return;
    void adminAnalyticsService.recordPageView(getAnalyticsPageCategory(pathname));
  }, [isAccountView, pathname]);

  return null;
};

const AccountViewBanner = () => {
  const { user, isAccountView, accountViewActor, accountViewExpiresAt, stopAccountView } = useAuth();
  const navigate = useNavigate();
  const bannerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const banner = bannerRef.current;
    if (!isAccountView || !banner) {
      document.documentElement.style.removeProperty('--account-view-banner-height');
      return;
    }

    const updateHeight = () => {
      document.documentElement.style.setProperty(
        '--account-view-banner-height',
        `${banner.getBoundingClientRect().height}px`,
      );
    };
    const observer = new ResizeObserver(updateHeight);
    observer.observe(banner);
    updateHeight();

    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty('--account-view-banner-height');
    };
  }, [isAccountView]);

  if (!isAccountView) return null;

  const expiresAt = accountViewExpiresAt ? new Date(accountViewExpiresAt).toLocaleTimeString() : 'soon';
  return (
    <div ref={bannerRef} role="status" className="sticky top-0 z-[70] flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-100 px-4 py-2 text-sm text-amber-950 shadow-sm">
      <p className="font-medium">
        Read-only account view: {user?.name ?? 'account'} · opened by {accountViewActor?.name ?? 'staff'} · expires {expiresAt}
      </p>
      <button
        type="button"
        className="rounded-md border border-amber-700 px-3 py-1 text-xs font-semibold hover:bg-amber-200"
        onClick={() => {
          void stopAccountView().then(returnPath => navigate(returnPath || '/admin', { replace: true }));
        }}
      >
        Exit account view
      </button>
    </div>
  );
};

const App = () => (
  <AppErrorBoundary>
  <QueryClientProvider client={queryClient}>
    <ThemeInitializer />
    <LocalizationProvider>
    <AuthProvider>
      <BrowserRouter>
        <PageViewTracker />
        <GuestGateProvider>
        <ChatProvider>
        <UserListingsProvider>
        <SavedProvider>
        <ReviewsProvider>
        <RecentlyViewedProvider>
        <PriceAlertProvider>
        <SellerCompareProvider>
        <SidebarProvider>
          <div className="w-full h-full">
            <TooltipProvider>
              <Toaster />
              <Sonner />
              <NotificationProvider>
                <AccountViewBanner />
                <PlatformAnnouncementBanner />
                <AccountMenu />
                <AnimatePresence mode="wait">
                  <Routes>
                  <Route path="/" element={<Index />} />

                  {/* Dashboard sections — browse sections open to guests, others require auth */}
                  <Route path="/dashboard/saved"           element={<ProtectedRoute><SavedListingsPage /></ProtectedRoute>} />
                  <Route path="/dashboard/recently-viewed" element={<ProtectedRoute><RecentlyViewedPage /></ProtectedRoute>} />
                  <Route path="/dashboard/compare"         element={<ProtectedRoute><SellerComparePage /></ProtectedRoute>} />
                  <Route path="/dashboard/price-alerts"    element={<ProtectedRoute><PriceAlertsPage /></ProtectedRoute>} />
                  <Route path="/dashboard/orders"          element={<ProtectedRoute><BuyerOrdersPage /></ProtectedRoute>} />
                  <Route path="/dashboard/profile"         element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
                  <Route path="/dashboard"                 element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                  <Route path="/dashboard/:section"        element={<SectionRoute><Dashboard /></SectionRoute>} />

                  {/* Listing detail + seller profile — browsable, interactions gated */}
                  <Route path="/shop/:slug" element={<BrowseRoute><PublicStorePage /></BrowseRoute>} />
                  <Route path="/dashboard/seller/:sellerName" element={<BrowseRoute><SellerProfilePage /></BrowseRoute>} />
                  <Route path="/dashboard/:section/:id"       element={<BrowseRoute><ListingDetailRoute /></BrowseRoute>} />

                  <Route path="/admin/login" element={<AccountViewRoute><AdminLoginPage /></AccountViewRoute>} />
                  <Route path="/admin/setup" element={<AccountViewRoute><AdminBootstrapPage /></AccountViewRoute>} />
                  <Route path="/admin/accounts/:id" element={<AdminRouteGuard><Admin /></AdminRouteGuard>} />
                  <Route path="/admin" element={<AdminRouteGuard><Admin /></AdminRouteGuard>} />

                  {/* Auth */}
                  <Route path="/auth"               element={<AccountViewRoute><AuthPage /></AccountViewRoute>} />
                  <Route path="/auth/reset-password" element={<AccountViewRoute><ResetPasswordPage /></AccountViewRoute>} />
                  <Route path="/setup" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/food"  element={<Navigate to="/dashboard" replace />} />
                  <Route path="/taxi"  element={<Navigate to="/dashboard" replace />} />

                  {/* Legacy section redirects */}
                  <Route path="/messages"    element={<Navigate to="/dashboard/messages"    replace />} />
                  <Route path="/marketplace" element={<Navigate to="/dashboard/marketplace" replace />} />
                  <Route path="/jobs"        element={<Navigate to="/dashboard/jobs"        replace />} />
                  <Route path="/services"    element={<Navigate to="/dashboard/services"    replace />} />
                  <Route path="/real-estate" element={<Navigate to="/dashboard/real-estate" replace />} />
                  <Route path="/transport"   element={<Navigate to="/dashboard/transport"   replace />} />
                  <Route path="/events"      element={<Navigate to="/dashboard/events"      replace />} />
                  <Route path="/settings"    element={<Navigate to="/dashboard/settings"    replace />} />

                  <Route path="*" element={<NotFound />} />
                  </Routes>
                </AnimatePresence>
              </NotificationProvider>
              <SellerCompareBar />
            </TooltipProvider>
          </div>
        </SidebarProvider>
        </SellerCompareProvider>
        </PriceAlertProvider>
        </RecentlyViewedProvider>
        </ReviewsProvider>
        </SavedProvider>
        </UserListingsProvider>
        </ChatProvider>
        </GuestGateProvider>
      </BrowserRouter>
    </AuthProvider>
    </LocalizationProvider>
  </QueryClientProvider>
  </AppErrorBoundary>
);

export default App;
