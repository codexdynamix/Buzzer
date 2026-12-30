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
  <section className={cn('mx-auto grid w-full max-w-[1560px] gap-4', className)}>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#43877F]">{eyebrow}</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-[#243447] sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 max-w-3xl text-[13px] leading-5 text-[#778596]">{description}</p>}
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
  <section className={cn('min-w-0 overflow-hidden rounded-xl border border-[#E2E8EE] bg-white shadow-sm', className)}>
    {(title || description || actions) && (
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8EDF2] px-4 py-3">
        <div className="min-w-0">
          {title && <h3 className="text-sm font-bold text-[#34475A]">{title}</h3>}
          {description && <p className="mt-1 text-xs leading-5 text-[#778596]">{description}</p>}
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
  <div className={cn('min-w-0 rounded-xl border border-[#E2E8EE] bg-white px-4 py-3 shadow-sm', className)}>
    <p className="truncate text-[11px] font-medium text-[#778596]">{label}</p>
    <p className="mt-1 text-xl font-bold leading-tight text-[#243447]">{value}</p>
    {detail && <p className="mt-1 text-[11px] leading-4 text-[#8995A2]">{detail}</p>}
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
  const iconClassName = kind === 'error' ? 'text-red-600' : 'text-[#43877F]';

  return (
    <div className={cn('flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#DCE4EA] bg-[#FAFBFC] px-4 py-8 text-center', className)}>
      <Icon aria-hidden="true" size={20} className={iconClassName} />
      <h3 className="text-sm font-semibold text-[#34475A]">{title}</h3>
      {description && <p className="max-w-lg text-xs leading-5 text-[#778596]">{description}</p>}
      {action}
    </div>
  );
};

export const AdminLoading = ({ label }: { label: string }) => (
  <div role="status" className="flex min-h-40 items-center justify-center gap-3 text-sm text-[#778596]">
    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#DCE5ED] border-t-[#43877F]" />
    {label}
  </div>
);
