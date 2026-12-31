import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'menu' }> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'menu'
            ? 'flex w-full items-center gap-3 rounded-lg px-3.5 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent/40'
            : 'inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#C9A96E]/50 bg-[#C9A96E]/15 px-3 text-xs font-semibold text-foreground transition hover:bg-[#C9A96E]/25'
        }
      >
        <Download size={14} className="text-[#C9A96E]" aria-hidden="true" />
        <span>Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'menu'
              ? 'flex w-full items-center gap-3 rounded-lg px-3.5 py-2 text-left text-xs font-semibold text-foreground transition-colors hover:bg-accent/40'
              : 'inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-2.5 text-xs font-medium text-foreground transition hover:bg-foreground/5'
          }
        >
          <Download size={14} className="text-[#C9A96E]" aria-hidden="true" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Buzzer on iPhone or iPad"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-foreground">Install Buzzer on iOS</h3>
                <button
                  type="button"
                  aria-label="Close install instructions"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted"
                >
                  <X size={16} />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <Share size={15} className="shrink-0 text-[#C9A96E]" />
                  <span>1. Tap the <strong>Share</strong> button in Safari.</span>
                </li>
                <li>2. Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>3. Tap <strong>Add</strong> to launch Buzzer full-screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#1A3353] py-2.5 text-xs font-semibold text-white hover:bg-[#142842]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export default PWAInstallButton;
