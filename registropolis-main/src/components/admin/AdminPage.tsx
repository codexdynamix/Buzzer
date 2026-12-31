import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type AdminPageProps = {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
};

export const AdminPage = ({
  eyebrow,
  title,
  description,
  actions,
  className,
  children,
}: AdminPageProps) => (
  <section className={cn('grid w-full min-w-0 gap-4', className)}>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#2F756D]">{eyebrow}</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-[#1E293B] sm:text-2xl text-balance">{title}</h2>
        {description && <p className="mt-1 max-w-3xl text-[13px] leading-5 text-[#526273]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    {children}
  </section>
);

type AdminPanelProps = {
  title?: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
};

export const AdminPanel = ({ title, description, actions, className, children }: AdminPanelProps) => (
  <section className={cn('min-w-0 overflow-hidden rounded-xl border border-[#DCE4EC] bg-white', className)}>
    {(title || description || actions) && (
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8EDF2] px-4 py-3">
        <div className="min-w-0">
          {title && <h3 className="text-sm font-bold text-[#1E293B]">{title}</h3>}
          {description && <p className="mt-0.5 text-xs leading-5 text-[#526273]">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
    )}
    <div className={cn('min-w-0', (title || description || actions) && 'p-4')}>{children}</div>
  </section>
);

type AdminMetricProps = {
  label: ReactNode;
  value: ReactNode;
  detail?: string;
  className?: string;
};

export const AdminMetric = ({ label, value, detail, className }: AdminMetricProps) => (
  <div className={cn('min-w-0 rounded-xl border border-[#DCE4EC] bg-white px-4 py-3.5', className)}>
    <p className="truncate text-xs font-medium text-[#526273]">{label}</p>
    <p className="mt-1 text-2xl font-bold leading-tight text-[#1E293B] tabular-nums">{value}</p>
    {detail && <p className="mt-1 text-[11px] leading-4 text-[#5E6D7E]">{detail}</p>}
  </div>
);

type AdminStateProps = {
  title: string;
  description?: string;
  kind?: 'empty' | 'success' | 'error';
  action?: ReactNode;
  className?: string;
};

export const AdminState = ({ title, description, kind = 'empty', action, className }: AdminStateProps) => {
  const Icon = kind === 'success' ? CheckCircle2 : AlertCircle;
  const iconClassName = kind === 'error' ? 'text-red-600' : 'text-[#2F756D]';

  return (
    <div className={cn('flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-8 text-center', className)}>
      <Icon aria-hidden="true" size={20} className={iconClassName} />
      <h3 className="text-sm font-semibold text-[#1E293B]">{title}</h3>
      {description && <p className="max-w-lg text-xs leading-5 text-[#526273]">{description}</p>}
      {action}
    </div>
  );
};

export const AdminLoading = ({ label }: { label: string }) => (
  <div role="status" className="flex min-h-40 items-center justify-center gap-3 text-sm text-[#526273]">
    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#DCE5ED] border-t-[#2F756D]" />
    {label}
  </div>
);

export const AdminTableSkeleton = ({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) => (
  <div role="status" aria-label="Loading rows" className="overflow-hidden rounded-xl border border-[#DCE4EC] bg-white">
    <div className="border-b border-[#E8EDF2] bg-[#F8FAFC] px-4 py-3">
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, idx) => (
          <div key={idx} className="h-3 w-2/3 animate-pulse rounded bg-[#E2E8F0]" />
        ))}
      </div>
    </div>
    <div className="divide-y divide-[#EDF1F5]">
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div key={rowIdx} className="px-4 py-3.5">
          <div className="grid items-center gap-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((_, colIdx) => (
              <div
                key={colIdx}
                className={`h-3.5 animate-pulse rounded bg-[#EDF2F7] ${colIdx === 0 ? 'w-3/5' : colIdx === 1 ? 'w-5/6' : 'w-1/2'}`}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const AdminCardSkeleton = ({ count = 4 }: { count?: number }) => (
  <div role="status" aria-label="Loading cards" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="rounded-xl border border-[#DCE4EC] bg-white p-4">
        <div className="h-3 w-1/2 animate-pulse rounded bg-[#E2E8F0]" />
        <div className="mt-3 h-7 w-1/3 animate-pulse rounded bg-[#EDF2F7]" />
        <div className="mt-2 h-2.5 w-2/3 animate-pulse rounded bg-[#EDF2F7]" />
      </div>
    ))}
  </div>
);
