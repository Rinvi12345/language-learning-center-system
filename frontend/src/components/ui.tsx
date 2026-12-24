import { ReactNode } from 'react';
import { Loader2, Inbox, AlertCircle, CheckCircle2 } from 'lucide-react';
import clsx from 'clsx';

// ---------------------------------------------------------------------------
// Индикатор загрузки
// ---------------------------------------------------------------------------
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('h-5 w-5 animate-spin', className)} />;
}

export function LoadingBlock({ label = 'Загрузка…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-ink-500">
      <Spinner className="h-6 w-6 text-brand-500" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Пустое состояние
// ---------------------------------------------------------------------------
export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
}: {
  title: string;
  description?: string;
  icon?: any;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded bg-ink-100 text-ink-400">
        <Icon className="h-7 w-7" />
      </div>
      <div>
        <p className="font-semibold text-ink-800">{title}</p>
        {description && <p className="mt-1 max-w-md text-sm text-ink-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Уведомления
// ---------------------------------------------------------------------------
export function Alert({
  kind = 'error',
  children,
}: {
  kind?: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  const styles = {
    error: 'border-red-200 bg-red-50 text-red-800',
    success: 'border-mint-200 bg-mint-50 text-mint-800',
    info: 'border-brand-200 bg-brand-50 text-brand-800',
  }[kind];

  const Icon = kind === 'success' ? CheckCircle2 : AlertCircle;

  return (
    <div className={clsx('flex items-start gap-2.5 rounded border px-4 py-3 text-sm', styles)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Модальное окно
// ---------------------------------------------------------------------------
export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  width = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-ink-950/40"
        onClick={onClose}
      />
      {/*
        Модалка ограничена по высоте экрана: заголовок и футер закреплены,
        прокручивается только содержимое. Иначе на невысоких окнах кнопки
        вроде «Сохранить» уходят за нижнюю границу и становятся недоступны.
      */}
      <div
        className={clsx(
          'relative flex max-h-[calc(100vh-2rem)] w-full flex-col rounded border border-ink-200 bg-white',
          width
        )}
      >
        <div className="shrink-0 border-b border-ink-200 px-5 py-3">
          <h3 className="text-lg font-semibold text-ink-900">{title}</h3>
          {description && <p className="mt-1 text-sm text-ink-500">{description}</p>}
        </div>
        {children && (
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        )}
        {footer && (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-ink-200 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Статусы заявок
// ---------------------------------------------------------------------------
const STATUS_LABELS: Record<string, string> = {
  новая: 'Новая',
  оплачена: 'Оплачена',
  одобрена: 'Студент',
  отклонена: 'Отклонена',
};

const STATUS_CLASSES: Record<string, string> = {
  новая: 'badge-new',
  оплачена: 'badge-paid',
  одобрена: 'badge-approved',
  отклонена: 'badge-rejected',
};

export function ApplicationStatus({ status }: { status: string }) {
  return (
    <span className={STATUS_CLASSES[status] || 'badge-neutral'}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Форматирование
// ---------------------------------------------------------------------------
export function formatMoney(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  // Дата без времени ('YYYY-MM-DD') — это календарная дата, а не момент времени.
  // new Date('2024-09-15') трактует её как UTC-полночь, и в зонах с
  // отрицательным смещением день уезжает на предыдущий. Поэтому разбираем вручную.
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  }
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

// ---------------------------------------------------------------------------
// Шапка страницы
// ---------------------------------------------------------------------------
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-ink-900">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
