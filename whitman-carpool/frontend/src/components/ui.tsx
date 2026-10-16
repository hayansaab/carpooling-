import { ReactNode, RefObject, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Minus, Plus, RefreshCw, X } from 'lucide-react';
import { splitPlace } from '../utils/format';

/* ------------------------------------------------------------------ */
/* Brand                                                               */
/* ------------------------------------------------------------------ */

/** Route mark: an origin dot joined to a destination pin by a road curve. */
export function Logo({ tone = 'dark', size = 36 }: { tone?: 'dark' | 'light'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" className="shrink-0">
      <rect width="36" height="36" rx="10" fill={tone === 'dark' ? '#002855' : '#FFFFFF'} />
      {/* A rubber duck, facing right */}
      <path
        d="M6.5 19.5c1.6 1.4 3.6 2 6 2h4.2c-1.9-1.3-3-3.3-3-5.6a6.8 6.8 0 0 1 13.6 0c0 1.2-.3 2.3-.9 3.3 2.2.4 3.6 1.8 3.6 4 0 4.6-5.2 7.3-11.5 7.3-6.6 0-12.1-3.6-12-11z"
        fill="#FFC93C"
      />
      <path d="M27 14.2l5.2 1.3a.6.6 0 0 1 0 1.1L27 17.9z" fill="#F7882F" />
      <circle cx="22.6" cy="14.1" r="1.25" fill="#002855" />
      <path d="M12.5 23.8c2.2 2.1 6.2 2.4 8.8.6" fill="none" stroke="#E0A800" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ tone = 'dark', product }: { tone?: 'dark' | 'light'; product?: string }) {
  const color = tone === 'dark' ? 'text-whitman-blue' : 'text-white';
  return (
    <span className="flex items-center gap-2.5">
      <Logo tone={tone} />
      <span className={`text-lg font-bold tracking-[-0.01em] ${color}`}>
        Quack
        {product && <span className="font-medium opacity-70"> {product}</span>}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Layout pieces                                                       */
/* ------------------------------------------------------------------ */

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-title">{title}</h1>
        {description && <p className="mt-1.5 text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

const ALERT_STYLES = {
  error: { box: 'border-red-200 bg-red-50 text-red-800', Icon: AlertCircle },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', Icon: CheckCircle2 },
  warning: { box: 'border-amber-300 bg-amber-50 text-amber-900', Icon: AlertTriangle },
  info: { box: 'border-sky/20 bg-sky-50 text-whitman-blue', Icon: Info },
} as const;

export function Alert({
  tone = 'error',
  children,
  onRetry,
  onDismiss,
  action,
  className = '',
}: {
  tone?: keyof typeof ALERT_STYLES;
  children: ReactNode;
  onRetry?: () => void;
  /** An extra button shown beside the message. */
  action?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const { box, Icon } = ALERT_STYLES[tone];
  return (
    <div
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={`animate-pop flex items-start gap-3 rounded-control border px-4 py-3 text-[0.9375rem] ${box} ${className}`}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="-my-1 inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 font-semibold underline-offset-2 hover:underline"
        >
          <RefreshCw size={14} aria-hidden="true" />
          Try again
        </button>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="-m-1 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
          aria-label="Dismiss"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="animate-fade-in rounded-panel border border-dashed border-line-strong px-6 py-12 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface text-whitman-blue shadow-card">
        {icon}
      </div>
      <h2 className="text-subhead text-whitman-blue">{title}</h2>
      {children && <p className="mx-auto mt-1.5 max-w-sm text-ink-soft">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* People & status                                                     */
/* ------------------------------------------------------------------ */

export function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const dims = { sm: 'h-8 w-8 text-sm', md: 'h-10 w-10 text-base', lg: 'h-16 w-16 text-2xl', xl: 'h-28 w-28 text-4xl' }[size];
  // Fall back to the initial if the photo can't load.
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed !== src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        onError={() => setFailed(src)}
        className={`shrink-0 rounded-full bg-primary-50 object-cover ${dims}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-primary-50 font-bold text-whitman-blue ${dims}`}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  CONFIRMED: { label: 'Confirmed', className: 'bg-emerald-50 text-emerald-800' },
  PENDING: { label: 'Pending', className: 'bg-amber-50 text-amber-800' },
  REJECTED: { label: 'Declined', className: 'bg-red-50 text-red-800' },
  ACTIVE: { label: 'Active', className: 'bg-sky-50 text-sky' },
  COMPLETED: { label: 'Completed', className: 'bg-slate-100 text-slate-700' },
  CANCELLED: { label: 'Cancelled', className: 'bg-red-50 text-red-800' },
  OPEN: { label: 'Open', className: 'bg-sky-50 text-sky' },
  FULFILLED: { label: 'Matched', className: 'bg-emerald-50 text-emerald-800' },
  ACCEPTED: { label: 'Accepted', className: 'bg-emerald-50 text-emerald-800' },
  DECLINED: { label: 'Declined', className: 'bg-red-50 text-red-800' },
  FILLED: { label: 'Filled', className: 'bg-emerald-50 text-emerald-800' },
  EXPIRED: { label: 'Expired', className: 'bg-slate-100 text-slate-700' },
  REMOVED: { label: 'Removed', className: 'bg-red-50 text-red-800' },
  SOLD: { label: 'Sold', className: 'bg-emerald-50 text-emerald-800' },
  RESERVED: { label: 'On hold', className: 'bg-amber-50 text-amber-900' },
  RESOLVED: { label: 'Resolved', className: 'bg-emerald-50 text-emerald-800' },
  FOUND: { label: 'Found', className: 'bg-emerald-50 text-emerald-800' },
  RETURNED: { label: 'Returned', className: 'bg-emerald-50 text-emerald-800' },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, className: 'bg-slate-100 text-slate-700' };
  return <span className={`badge ${s.className}`}>{s.label}</span>;
}

/* ------------------------------------------------------------------ */
/* Route line                                                          */
/* ------------------------------------------------------------------ */

/**
 * Vertical route: origin dot, dotted road, destination pin. Used on ride
 * cards and the ride detail header so trips read the same everywhere.
 */
export function RouteLine({
  origin,
  destination,
  size = 'md',
  tone = 'dark',
}: {
  origin: string;
  destination: string;
  size?: 'md' | 'lg';
  tone?: 'dark' | 'light';
}) {
  const dest = splitPlace(destination);
  const lg = size === 'lg';
  const muted = tone === 'dark' ? 'text-ink-soft' : 'text-primary-100';
  const strong = tone === 'dark' ? 'text-whitman-blue' : 'text-white';
  const road = tone === 'dark' ? 'border-line-strong' : 'border-white/40';

  return (
    <div className="flex gap-3">
      <div className={`flex flex-col items-center ${lg ? 'pt-1.5' : 'pt-1'}`} aria-hidden="true">
        <span className={`rounded-full border-2 border-sky bg-surface ${lg ? 'h-3.5 w-3.5' : 'h-3 w-3'}`} />
        <span className={`my-1 w-0 flex-1 border-l-2 border-dotted ${road}`} />
        <svg width={lg ? 16 : 14} height={lg ? 20 : 17} viewBox="0 0 14 17" className="shrink-0">
          <path d="M7 16.5S1 10.6 1 6.6a6 6 0 1 1 12 0c0 4-6 9.9-6 9.9Z" fill="#B5A36A" />
          <circle cx="7" cy="6.5" r="2.2" fill={tone === 'dark' ? '#FFFFFF' : '#002855'} />
        </svg>
      </div>
      <div className="min-w-0 flex-1">
        <p className={`truncate ${lg ? 'text-base' : 'text-sm'} ${muted}`}>
          <span className="sr-only">From </span>
          {origin}
        </p>
        <p
          className={`mt-2 font-bold leading-tight ${strong} ${lg ? 'text-heading' : 'text-[1.1875rem]'}`}
        >
          <span className="sr-only">To </span>
          {dest.name}
          {dest.code && (
            <span
              className={`ml-2 inline-block translate-y-[-2px] rounded px-1.5 py-0.5 align-middle text-xs font-bold tracking-wide ${
                tone === 'dark' ? 'bg-whitman-fill text-white' : 'bg-surface text-whitman-blue'
              }`}
            >
              {dest.code}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */

/** Text input with a $ prefix, for dollar amounts. */
export function MoneyInput({
  id,
  value,
  onChange,
  invalid,
  placeholder = '0',
  describedBy,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  placeholder?: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden="true">
        $
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input pl-8"
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Seats                                                               */
/* ------------------------------------------------------------------ */

export const MAX_SEATS = 65;

/** Why a typed seat count is invalid, or null when it's fine. */
export function seatCountError(raw: string): string | null {
  const text = raw.trim();
  if (text === '') return 'Enter how many seats you’re offering.';
  if (!/^\d+$/.test(text)) return 'Seats must be a whole number, like 3.';
  const n = Number(text);
  if (n < 1) return 'Offer at least 1 seat.';
  if (n > MAX_SEATS) return `That’s more than ${MAX_SEATS} seats. Even a full bus tops out there.`;
  return null;
}

/**
 * − / + buttons around a typed seat count. The parent holds the raw text so
 * an invalid entry stays visible (and flagged) instead of being overwritten.
 */
export function SeatStepper({
  id,
  value,
  onChange,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  describedBy?: string;
}) {
  const error = seatCountError(value);
  const n = Number(value.trim());
  const valid = error === null;
  const errorId = `${id}-error`;
  const step = (delta: number) => {
    // From an invalid entry, step from the nearest valid count.
    const base = valid ? n : Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 1), MAX_SEATS) : 1;
    onChange(String(Math.min(Math.max(base + delta, 1), MAX_SEATS)));
  };

  return (
    <div>
      <div className="inline-flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={valid && n <= 1}
          className="btn-secondary btn-icon"
          aria-label="One fewer seat"
          aria-controls={id}
        >
          <Minus size={18} />
        </button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="input w-20 text-center text-lg font-bold"
          aria-invalid={!valid}
          aria-describedby={[valid ? null : errorId, describedBy].filter(Boolean).join(' ') || undefined}
        />
        <button
          type="button"
          onClick={() => step(1)}
          disabled={valid && n >= MAX_SEATS}
          className="btn-secondary btn-icon"
          aria-label="One more seat"
          aria-controls={id}
        >
          <Plus size={18} />
        </button>
      </div>
      {!valid && (
        <p id={errorId} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-red-700" role="alert">
          <AlertCircle size={15} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog                                                              */
/* ------------------------------------------------------------------ */

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal dialog with a focus trap, Escape to close, scroll lock, and focus
 * returned to the element that opened it.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  initialFocusRef,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  initialFocusRef?: RefObject<HTMLElement>;
  size?: 'sm' | 'md';
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = initialFocusRef?.current ?? panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel;
    first?.focus();

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="dialog-backdrop absolute inset-0 bg-whitman-navy/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`dialog-panel relative max-h-[92vh] w-full overflow-y-auto rounded-t-panel bg-surface p-6 shadow-dialog outline-none sm:rounded-panel ${
          size === 'sm' ? 'sm:max-w-sm' : 'sm:max-w-lg'
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-subhead">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-1 text-ink-soft">
                {description}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="btn-ghost btn-icon -mr-2 -mt-2" aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Keep it',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onClose={busy ? () => {} : onCancel}
      title={title}
      description={description}
      initialFocusRef={cancelRef}
      size="sm"
    >
      <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="btn-secondary">
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="btn bg-[#B91C1C] text-white hover:bg-[#991B1B]"
        >
          {busy && <Spinner />}
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
