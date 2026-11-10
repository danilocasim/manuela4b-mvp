'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CUR } from '@/lib/dates';
import { EQ_FINANCE_LABEL, EQ_STATE_LABEL, dueDateOf } from '@/lib/domain';
import { fmtDateShort, initials } from '@/lib/format';
import { Icon, type IconName } from './icons';
import { useToast } from './toast';

/* ---------- status pills ---------- */

type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral' | 'brand';

const STATUS = {
  homeowner: { active: ['ok', 'Active'], inactive: ['neutral', 'Inactive'], pending: ['warn', 'Pending review'], archived: ['neutral', 'Archived'] },
  bill: { paid: ['ok', 'Paid'], partial: ['warn', 'Partly paid'], unpaid: ['bad', 'Unpaid'], due: ['info', 'Due'], exempt: ['neutral', 'Exempt'] },
  payment: { paid: ['ok', 'Paid'], pending: ['warn', 'Pending'] },
  res: { approved: ['ok', 'Approved'], pending: ['warn', 'Pending'], rejected: ['bad', 'Rejected'] },
  resPay: { unpaid: ['neutral', 'Unpaid'], paid: ['ok', 'Paid'] },
  eqState: {
    pending_payment: ['warn', EQ_STATE_LABEL.pending_payment],
    confirmed: ['ok', EQ_STATE_LABEL.confirmed],
    checked_out: ['info', EQ_STATE_LABEL.checked_out],
    returned: ['neutral', EQ_STATE_LABEL.returned],
    cancel_requested: ['warn', EQ_STATE_LABEL.cancel_requested],
    cancelled: ['neutral', EQ_STATE_LABEL.cancelled],
    payment_review: ['bad', EQ_STATE_LABEL.payment_review],
  },
  eqFinance: {
    free: ['neutral', EQ_FINANCE_LABEL.free],
    unpaid: ['warn', EQ_FINANCE_LABEL.unpaid],
    paid: ['ok', EQ_FINANCE_LABEL.paid],
    partially_refunded: ['info', EQ_FINANCE_LABEL.partially_refunded],
    refund_due: ['bad', EQ_FINANCE_LABEL.refund_due],
    refunded: ['neutral', EQ_FINANCE_LABEL.refunded],
  },
  feedback: { new: ['info', 'New'], in_review: ['warn', 'In review'], resolved: ['ok', 'Resolved'] },
  urgency: { low: ['neutral', 'Low urgency'], medium: ['warn', 'Medium urgency'], high: ['bad', 'High urgency'] },
} satisfies Record<string, Record<string, [Tone, string]>>;

export function StatusPill<K extends keyof typeof STATUS>({ kind, value }: { kind: K; value: keyof (typeof STATUS)[K] & string }) {
  const [tone, label] = (STATUS[kind] as Record<string, [Tone, string]>)[value] ?? ['neutral', value];
  // The current month's bill shows its real due date (the prototype pinned "Due Nov 10").
  const text = kind === 'bill' && value === 'due' ? `Due ${fmtDateShort(dueDateOf(CUR))}` : label;
  return <span className={`pill pill--${tone}`}>{text}</span>;
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}

export function MethodBadge({ method, label }: { method: string; label: string }) {
  return <span className={`method method--${method === 'gcash' || method === 'maya' ? method : 'legacy'}`}>{label}</span>;
}

/* ---------- avatar ---------- */

const AV = ['#0f6b5a', '#4f72a8', '#b4573c', '#7b5e9c', '#8a6a1c', '#2f7d8c', '#5f7a32', '#9a4766'];

export function Avatar({ name, size, photo }: { name: string; size?: 'sm' | 'lg' | 'xl'; photo?: string | null }) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span className={size ? `avatar avatar--${size}` : 'avatar'} style={{ ['--av' as string]: AV[hash % AV.length] }} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials(name)}
    </span>
  );
}

/* ---------- page scaffolding ---------- */

export function PageHead({ eyebrow, title, lede, actions }: { eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      {typeof title === 'string' && <title>{`${title} · Manuela 4B`}</title>}
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {lede && <p className="lede">{lede}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {items.map((it, i) => (
        <span key={it.label} className="row" style={{ gap: 6 }}>
          {i > 0 && <Icon name="chevronRight" className="faint" />}
          {it.href ? <Link href={it.href}>{it.label}</Link> : <span aria-current="page">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function Empty({ icon = 'inbox', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} />
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div className="mt-8">{action}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', icon, children }: { tone?: 'info' | 'warn' | 'ok' | 'bad' | 'plain'; icon?: IconName; children: ReactNode }) {
  const fallback: IconName = tone === 'ok' ? 'checkCircle' : tone === 'warn' || tone === 'bad' ? 'alert' : 'info';
  return (
    <div className={`notice notice--${tone}`} role={tone === 'bad' ? 'alert' : undefined}>
      <Icon name={icon ?? fallback} />
      <div>{children}</div>
    </div>
  );
}

export function Kpi({ label, value, meta, href, children }: { label: ReactNode; value: ReactNode; meta?: ReactNode; href?: string; children?: ReactNode }) {
  const body = (
    <>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {meta && <div className="kpi-meta">{meta}</div>}
      {children}
    </>
  );
  return href ? (
    <Link className="kpi" href={href}>
      {body}
    </Link>
  ) : (
    <div className="kpi">{body}</div>
  );
}

export function Delta({ value, suffix = '' }: { value: number | null; suffix?: string }) {
  if (value === null || !Number.isFinite(value)) return <span className="muted">No comparison</span>;
  const up = value >= 0;
  return (
    <span className={`delta delta--${up ? 'up' : 'down'}`}>
      <Icon name={up ? 'trendUp' : 'trendDown'} />
      {up ? '+' : '−'}
      {Math.abs(value).toFixed(0)}%{suffix}
    </span>
  );
}

/** Collapsible "exact figures" table that accompanies every chart. */
export function Exact({ title = 'Exact figures', children }: { title?: string; children: ReactNode }) {
  return (
    <details className="exact">
      <summary>
        <Icon name="chevronRight" />
        {title}
      </summary>
      <div className="table-wrap">{children}</div>
    </details>
  );
}

/* ---------- form field ---------- */

interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export function Field({ label, hint, error, optional, className, children }: { label: ReactNode; hint?: ReactNode; error?: string | null; optional?: boolean; className?: string; children: (p: FieldControlProps) => ReactNode }) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className ? `field ${className}` : 'field'}>
      <label className="field-label" htmlFor={id}>
        {label} {optional && <span className="opt">(optional)</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && (
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={`${id}-err`}>
          <Icon name="alert" />
          {error}
        </span>
      )}
    </div>
  );
}

export function PasswordInput({ name, autoComplete, value, onChange, ...rest }: FieldControlProps & { name: string; autoComplete: string; value?: string; onChange?: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="input-wrap">
      <input {...rest} className="input" name={name} type={shown ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined} />
      <button type="button" className="icon-btn icon-btn-sm input-suffix" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}>
        <Icon name={shown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}

/* ---------- segmented radio group ---------- */

export function Segmented<T extends string>({ name, value, onChange, options, full, label }: { name: string; value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; full?: boolean; label: string }) {
  return (
    <div className={full ? 'seg seg--full' : 'seg'} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className="seg-opt">
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

/* ---------- tabs (in-page) ---------- */

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((t) => (
        <button key={t.value} type="button" role="tab" className="tab" aria-selected={value === t.value} onClick={() => onChange(t.value)}>
          {t.label}
          {t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------- pagination ---------- */

export function paginate<T>(rows: T[], page: number, per: number) {
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const p = Math.min(Math.max(1, page), pages);
  return { items: rows.slice((p - 1) * per, p * per), page: p, pages, from: rows.length ? (p - 1) * per + 1 : 0, to: Math.min(rows.length, p * per), total: rows.length };
}

export function Pager({ page, pages, from, to, total, onPage, noun = 'records' }: { page: number; pages: number; from: number; to: number; total: number; onPage: (p: number) => void; noun?: string }) {
  return (
    <nav className="pager" aria-label="Pagination">
      <span>
        {total ? (
          <>
            Showing <strong className="num">{from}–{to}</strong> of <strong className="num">{total}</strong> {noun}
          </>
        ) : (
          `No ${noun}`
        )}
      </span>
      <div className="pager-btns">
        <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <Icon name="chevronLeft" /> Previous
        </button>
        <span className="num small">
          {page} / {pages}
        </span>
        <button type="button" className="btn btn-secondary btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next <Icon name="chevronRight" />
        </button>
      </div>
    </nav>
  );
}

/* ---------- copy ---------- */

export function CopyButton({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      className="icon-btn icon-btn-sm"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast(`${label[0].toUpperCase()}${label.slice(1)} copied`);
        } catch {
          toast('Copy failed — select the text instead', { tone: 'warn' });
        }
      }}
    >
      <Icon name="copy" />
    </button>
  );
}

/* ---------- overflow menu (details/summary) ---------- */

export function Menu({ label, children, align = 'right', trigger }: { label: string; children: ReactNode; align?: 'right' | 'left'; trigger?: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onDoc = (e: PointerEvent) => {
      if (d.open && !d.contains(e.target as Node)) d.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && d.open) {
        d.open = false;
        d.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <details className="menu" ref={ref}>
      <summary className={trigger ? 'btn btn-secondary' : 'icon-btn'} aria-label={trigger ? undefined : label}>
        {trigger ?? <Icon name="more" />}
      </summary>
      <div
        className="menu-list"
        style={align === 'left' ? { left: 0, right: 'auto' } : undefined}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('.menu-item') && ref.current) ref.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}

export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/** Generic CSV download (filtered views only). */
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const body = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
