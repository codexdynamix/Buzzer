import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Info, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { adminCollabAPI } from '@/services/apiService';

type BannerState = {
  message: string;
  severity: 'info' | 'warning' | 'critical';
  audience: 'all' | 'sellers' | 'staff';
  readOnlyMode: boolean;
};

export const PlatformAnnouncementBanner: React.FC = () => {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [dismissedKey, setDismissedKey] = useState('');

  useEffect(() => {
    let active = true;
    adminCollabAPI.getPublicBanner()
      .then(res => {
        if (active && res.success) setBanner(res.banner ?? null);
      })
      .catch(() => {
        // Non-critical announcement check
      });
    return () => { active = false; };
  }, []);

  if (!banner || pathname.startsWith('/admin')) return null;

  const isSeller = user?.sellerModeEnabled === true;
  const isStaff = Boolean(user?.staffRole);
  if (banner.audience === 'sellers' && !isSeller) return null;
  if (banner.audience === 'staff' && !isStaff) return null;

  const key = `${banner.severity}:${banner.message}:${banner.readOnlyMode}`;
  if (dismissedKey === key && !banner.readOnlyMode) return null;

  const style =
    banner.severity === 'critical'
      ? 'border-rose-200 bg-rose-50 text-rose-900'
      : banner.severity === 'warning'
        ? 'border-amber-200 bg-amber-50 text-amber-950'
        : 'border-[#DCE6F2] bg-[#F0F5FA] text-[#1A3353]';

  const Icon =
    banner.severity === 'critical'
      ? ShieldAlert
      : banner.severity === 'warning'
        ? AlertTriangle
        : Info;

  return (
    <div role="status" className={`relative z-[65] flex items-center justify-between gap-3 border-b px-4 py-2 text-xs font-medium ${style}`}>
      <div className="flex min-w-0 items-center gap-2">
        <Icon size={14} className="shrink-0" />
        <p className="min-w-0 break-words">
          {banner.readOnlyMode ? 'Maintenance (read-only mode) · ' : ''}
          {banner.message}
        </p>
      </div>
      {!banner.readOnlyMode && (
        <button
          type="button"
          onClick={() => setDismissedKey(key)}
          aria-label="Dismiss announcement"
          className="shrink-0 rounded p-1 opacity-70 transition hover:bg-black/5 hover:opacity-100"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
};

export default PlatformAnnouncementBanner;
