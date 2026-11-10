'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { addressOf, me, standing } from '@/lib/domain';
import { fmtPeriod, peso, plural } from '@/lib/format';
import { useData } from '@/lib/data/provider';
import type { Db, Role } from '@/lib/types';
import { Icon, type IconName } from './icons';
import { useMounted } from './ui';

type Group = 'Suggested' | 'Actions' | 'Pages' | 'Homeowners' | 'Receipts' | 'Incident reports';

interface Command {
  id: string;
  group: Group;
  label: string;
  href: string;
  icon: IconName;
  hint?: string;
  keywords?: string;
}

const GROUP_ORDER: Group[] = ['Suggested', 'Actions', 'Pages', 'Homeowners', 'Receipts', 'Incident reports'];

/** Static destinations and actions for a role; data-driven results are added per query. */
function baseCommands(db: Db, role: Role): Command[] {
  if (role === 'admin') {
    const pending = db.homeowners.filter((h) => h.status === 'pending').length;
    const fresh = db.feedback.filter((f) => f.status === 'new' && !f.archived).length;
    const page = (id: string, label: string, href: string, icon: IconName, keywords = '', hint?: string): Command => ({ id, group: 'Pages', label, href, icon, keywords, hint });
    const act = (id: string, label: string, href: string, icon: IconName, keywords = '', hint?: string): Command => ({ id, group: 'Actions', label, href, icon, keywords, hint });
    return [
      act('a-verify', 'Verify applications', '/admin/applications', 'userCheck', 'approve pending registration id', pending ? `${pending} waiting` : undefined),
      act('a-record', 'Record a payment', '/admin/payments?record=1', 'receipt', 'gcash maya wallet dues collect'),
      act('a-unpaid', 'Follow up unpaid households', '/admin/homeowners?unpaid=1&sort=balance', 'alert', 'balance overdue delinquent remind'),
      act('a-post', 'Post an announcement', '/admin/announcements?compose=1', 'megaphone', 'news notice publish'),
      act('a-add', 'Add a homeowner', '/admin/homeowners/new', 'userPlus', 'create new record'),
      act('a-feedback', 'Answer feedback', '/admin/feedback', 'message', 'reply incident concern suggestion', fresh ? `${fresh} new` : undefined),
      act('a-summary', 'Print community summary', '/admin/reports/summary', 'printer', 'report pdf legacy'),
      page('p-dash', 'Dashboard', '/admin', 'grid', 'home overview'),
      page('p-ho', 'Homeowners', '/admin/homeowners', 'users', 'directory residents households'),
      page('p-apps', 'Applications', '/admin/applications', 'userCheck', 'pending verification'),
      page('p-dues', 'Dues & rates', '/admin/dues', 'sliders', 'monthly rate exemption'),
      page('p-pay', 'Payments', '/admin/payments', 'wallet', 'register receipts'),
      page('p-book', 'Facilities & equipment', '/admin/bookings', 'calendar', 'court clubhouse tennis reservations'),
      page('p-eqb', 'Equipment bookings', '/admin/bookings?tab=equipment', 'package', 'pickup return borrow'),
      page('p-inv', 'Equipment inventory', '/admin/bookings?tab=inventory', 'box', 'catalog stock rate'),
      page('p-ann', 'Announcements', '/admin/announcements', 'megaphone'),
      page('p-fb', 'Feedback & incidents', '/admin/feedback', 'message', 'concerns suggestions'),
      page('p-rep', 'Reports — Overview', '/admin/reports', 'chart', 'analytics kpi'),
      page('p-rep-col', 'Reports — Collections', '/admin/reports?view=collections', 'chart', 'analytics money weekday method'),
      page('p-rep-tim', 'Reports — Payment timing', '/admin/reports?view=timing', 'chart', 'analytics late on time'),
      page('p-rep-res', 'Reports — Reservations', '/admin/reports?view=reservations', 'chart', 'analytics bookings equipment'),
      page('p-rep-fb', 'Reports — Feedback', '/admin/reports?view=feedback', 'chart', 'analytics resolution'),
      page('p-rep-fc', 'Reports — Forecast', '/admin/reports?view=forecast', 'trendUp', 'analytics projection estimate'),
      page('p-set', 'Settings', '/admin/settings', 'settings', 'password photo account'),
      page('p-out', 'Sign out', '/admin/login', 'logout', 'log out exit'),
    ];
  }
  const h = me(db);
  const s = standing(db, h);
  const page = (id: string, label: string, href: string, icon: IconName, keywords = ''): Command => ({ id, group: 'Pages', label, href, icon, keywords });
  const act = (id: string, label: string, href: string, icon: IconName, keywords = '', hint?: string): Command => ({ id, group: 'Actions', label, href, icon, keywords, hint });
  return [
    ...(s.open.length ? [act('r-pay', `Pay ${fmtPeriod(s.open[0].period)} dues`, '/dues?pay=1', 'wallet', 'gcash maya balance monthly', `${peso(s.balance)} open`)] : []),
    act('r-reserve', 'Reserve the Court or Clubhouse', '/reserve', 'calendar', 'book tennis facility party'),
    act('r-borrow', 'Borrow equipment', '/equipment', 'package', 'chairs tables tent sound fan'),
    act('r-incident', 'Report an incident', '/feedback?type=incident', 'alert', 'streetlight damage hazard security photo'),
    act('r-concern', 'Raise a concern', '/feedback?type=concern', 'message', 'complaint noise garbage'),
    act('r-suggest', 'Make a suggestion', '/feedback?type=suggestion', 'bulb', 'idea'),
    act('r-household', 'Update household & emergency contact', '/profile', 'users', 'family members'),
    act('r-password', 'Change password', '/settings', 'lock', 'security'),
    page('rp-home', 'Home', '/home', 'home', 'dashboard overview'),
    page('rp-dues', 'Dues & receipts', '/dues', 'wallet', 'ledger history archive'),
    page('rp-reserve', 'Reserve a facility', '/reserve', 'calendar', 'my reservations bookings'),
    page('rp-eq', 'Borrow equipment', '/equipment', 'package', 'my equipment bookings'),
    page('rp-fb', 'Feedback & reports', '/feedback', 'message', 'my submissions replies'),
    page('rp-news', 'Announcements', '/home#announcements', 'megaphone', 'news updates'),
    page('rp-profile', 'My profile', '/profile', 'user', 'photo details'),
    page('rp-settings', 'Settings', '/settings', 'settings', 'password'),
    page('rp-out', 'Sign out', '/login', 'logout', 'log out exit'),
  ];
}

function dataCommands(db: Db, role: Role, terms: string[]): Command[] {
  if (role !== 'admin' || !terms.length) return [];
  const matches = (text: string) => terms.every((t) => text.includes(t));
  const matched = db.homeowners.filter((h) => matches(`${h.name} ${h.house} ${h.street} ${h.username} ${h.email}`.toLowerCase()));
  const people = matched
    .slice(0, 6)
    .map<Command>((h) => {
      const bal = h.status === 'pending' ? 0 : standing(db, h).balance;
      return {
        id: `h-${h.id}`,
        group: 'Homeowners',
        label: h.name,
        href: h.status === 'pending' ? `/admin/applications?id=${h.id}` : `/admin/homeowners/${h.id}`,
        icon: 'user',
        hint: `${addressOf(h)} · ${h.status === 'pending' ? 'application' : h.archived ? 'archived' : bal ? `${peso(bal)} due` : 'paid up'}`,
      };
    });
  const q = terms.join(' ');
  const receipts =
    q.length >= 3
      ? db.payments
          .filter((p) => p.receipt && p.receipt.toLowerCase().includes(q))
          .slice(0, 4)
          .map<Command>((p) => ({ id: `p-${p.id}`, group: 'Receipts', label: p.receipt, href: `/admin/payments?q=${encodeURIComponent(p.receipt)}`, icon: 'receipt', hint: `${peso(p.amount)} · ${fmtPeriod(p.period)}` }))
      : [];
  const incidents = db.feedback
    .filter((f) => f.ref && matches(`${f.ref} ${f.subject}`.toLowerCase()))
    .slice(0, 3)
    .map<Command>((f) => ({ id: `f-${f.id}`, group: 'Incident reports', label: `${f.ref} · ${f.subject}`, href: `/admin/feedback?id=${f.id}`, icon: 'alert', hint: f.status.replace('_', ' ') }));
  const seeAll: Command[] =
    matched.length > 6 ? [{ id: 'h-all', group: 'Homeowners', label: `See all ${matched.length} matching homeowners`, href: `/admin/homeowners?q=${encodeURIComponent(terms.join(' '))}`, icon: 'search', hint: 'Directory' }] : [];
  return [...people, ...seeAll, ...receipts, ...incidents];
}

function Highlight({ text, term }: { text: string; term?: string }) {
  if (!term) return <>{text}</>;
  const i = text.toLowerCase().indexOf(term);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + term.length)}</mark>
      {text.slice(i + term.length)}
    </>
  );
}

/** ⌘K / Ctrl+K palette: jump to pages, run common actions, find homeowners and receipts. */
export function CommandPalette({ role, onClose }: { role: Role; onClose: () => void }) {
  const { db } = useData();
  const router = useRouter();
  const mounted = useMounted();
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const baseId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const base = useMemo(() => baseCommands(db, role), [db, role]);
  const terms = useMemo(() => query.trim().toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const results = useMemo(() => {
    if (!terms.length) {
      const suggested = base.filter((c) => c.group === 'Actions').slice(0, 5).map((c) => ({ ...c, group: 'Suggested' as Group }));
      return [...suggested, ...base.filter((c) => c.group === 'Pages')];
    }
    const scored = base
      .map((c) => {
        const label = c.label.toLowerCase();
        const text = `${label} ${c.keywords ?? ''} ${c.hint ?? ''}`.toLowerCase();
        if (!terms.every((t) => text.includes(t))) return null;
        return { c, score: label.startsWith(terms[0]) ? 3 : label.includes(terms[0]) ? 2 : 1 };
      })
      .filter((x): x is { c: Command; score: number } => x !== null)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.c);
    const all = [...scored, ...dataCommands(db, role, terms)];
    return GROUP_ORDER.flatMap((g) => all.filter((c) => c.group === g));
  }, [base, db, role, terms]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    d.querySelector('input')?.focus();
    const onCancel = (e: Event) => {
      e.preventDefault();
      closeRef.current();
    };
    d.addEventListener('cancel', onCancel);
    return () => {
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close();
      if (opener && opener.isConnected) opener.focus();
    };
  }, [mounted]);

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    router.push(c.href);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!results.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(results.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    }
  };

  if (!mounted) return null;
  const listId = `${baseId}-list`;
  const optId = (i: number) => `${baseId}-opt-${i}`;
  let lastGroup: Group | null = null;

  return createPortal(
    <dialog
      ref={ref}
      className="palette"
      aria-label="Search and jump to"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette-search">
        <Icon name="search" />
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length ? optId(active) : undefined}
          aria-label="Search pages, actions and records"
          placeholder={role === 'admin' ? 'Search pages, actions, homeowners, receipts…' : 'Search pages and actions…'}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="palette-esc" onClick={onClose} aria-label="Close search">
          <kbd>esc</kbd>
        </button>
      </div>
      <div className="palette-results" ref={listRef}>
        {results.length === 0 ? (
          <div className="palette-empty" role="status">
            <strong>No matches for “{query.trim()}”</strong>
            <span>{role === 'admin' ? 'Try a name, street, house number, receipt (PM- / ADM-) or a page like “payments”.' : 'Try a page like “dues”, or an action like “reserve” or “incident”.'}</span>
          </div>
        ) : (
          <div id={listId} role="listbox" aria-label="Results">
            {results.map((c, i) => {
              const header = c.group !== lastGroup;
              lastGroup = c.group;
              return (
                <Fragment key={c.id + c.group}>
                  {header && (
                    <div className="palette-group" role="presentation">
                      {c.group}
                    </div>
                  )}
                  <div
                    id={optId(i)}
                    role="option"
                    aria-selected={i === active}
                    data-index={i}
                    className="palette-item"
                    onMouseMove={() => i !== active && setActive(i)}
                    onClick={() => run(c)}
                  >
                    <span className={`palette-icon${c.group === 'Actions' || c.group === 'Suggested' ? ' palette-icon--action' : ''}`}>
                      <Icon name={c.icon} />
                    </span>
                    <span className="palette-label">
                      <Highlight text={c.label} term={terms[0]} />
                    </span>
                    {c.hint && <span className="palette-hint">{c.hint}</span>}
                    <span className="palette-enter" aria-hidden="true">
                      <kbd>↵</kbd>
                    </span>
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}
      </div>
      <footer className="palette-foot" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> move
        </span>
        <span>
          <kbd>↵</kbd> open
        </span>
        <span>
          <kbd>esc</kbd> close
        </span>
        <span className="palette-count">{plural(results.length, 'result')}</span>
      </footer>
    </dialog>,
    document.body,
  );
}
