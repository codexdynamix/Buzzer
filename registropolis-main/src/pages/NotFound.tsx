import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { ArrowRight, Compass, Home, ShoppingBag } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.warn("404: User navigated to unknown route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F0E8] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#E8E2D8] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F0EBE1] text-[#1A3353]">
          <Compass size={24} />
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#C9A96E]">Error 404</p>
        <h1 className="mt-1 text-2xl font-bold text-[#0F1923]">Page not found</h1>
        <p className="mt-2 text-sm text-[#5A6577]">
          The page <span className="font-mono text-xs text-[#1A3353]">{location.pathname}</span> doesn&apos;t exist or may have moved.
        </p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1A3353] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#142740]"
          >
            <Home size={15} /> Back to Home
          </Link>
          <Link
            to="/dashboard/marketplace"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E8E2D8] bg-[#FAF8F4] px-5 py-2.5 text-sm font-semibold text-[#1A3353] transition hover:bg-[#F0EBE1]"
          >
            <ShoppingBag size={15} /> Browse Marketplace <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
