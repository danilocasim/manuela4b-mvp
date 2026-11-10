'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { signOutAction } from '@/lib/actions/auth';
import { markAllRead } from '@/lib/actions/common';
import { me, notifications, standing, type NotifCategory } from '@/lib/domain';
import { fmtRelative } from '@/lib/format';
import { useAction, useData } from '@/lib/data/provider';
import type { Role } from '@/lib/types';
import { CommandPalette } from './command-palette';
import { Dialog } from './dialog';
import { Icon, Logo, type IconName } from './icons';
import { useToast } from './toast';
import { Avatar, Empty } from './ui';

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  exact?: boolean;
  badge?: number;
}

function isActive(path: string, item: NavItem) {
  return item.exact ? path === item.href : path === item.href || path.startsWith(item.href + '/');
}

export function AppShell({ role, children }: { role: Role; children: ReactNode }) {
  const { db } = useData();
  const path = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [modKey, setModKey] = useState('⌘');
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeDrawer = () => {
    setDrawer(false);
    menuRef.current?.focus();
  };

  useEffect(() => {
    setCollapsed(localStorage.getItem('m4b.sidebar') === 'collapsed');
  }, []);
  useEffect(() => setDrawer(false), [path]);
  // ⌘K on Apple devices, Ctrl+K elsewhere; ignored while another dialog is open.
  useEffect(() => {
    if (!/Mac|iPhone|iPad/i.test(navigator.userAgent)) setModKey('Ctrl ');
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
      if (document.querySelector('dialog[open]:not(.palette)')) return;
      e.preventDefault();
      setDrawer(false);
      setPaletteOpen((o) => !o);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    sidebarRef.current?.querySelector<HTMLElement>('.sb-close')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setDrawer(false);
      menuRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);

  const groups = useMemo(() => {
    if (role === 'admin') {
      const pending = db.homeowners.filter((h) => h.status === 'pending').length;
      const fresh = db.feedback.filter((f) => f.status === 'new' && !f.archived).length;
      return [
        { label: '', items: [{ href: '/admin', label: 'Dashboard', icon: 'grid', exact: true }] },
        {
          label: 'Households',
          items: [
            { href: '/admin/homeowners', label: 'Homeowners', icon: 'users' },
            { href: '/admin/applications', label: 'Applications', icon: 'userCheck', badge: pending },
            { href: '/admin/dues', label: 'Dues & rates', icon: 'sliders' },
          ],
        },
        {
          label: 'Money',
          items: [
            { href: '/admin/payments', label: 'Payments', icon: 'wallet' },
            { href: '/admin/reports', label: 'Reports', icon: 'chart' },
          ],
        },
        { label: 'Bookings', items: [{ href: '/admin/bookings', label: 'Facilities & equipment', icon: 'calendar' }] },
        {
          label: 'Community',
          items: [
            { href: '/admin/announcements', label: 'Announcements', icon: 'megaphone' },
            { href: '/admin/feedback', label: 'Feedback', icon: 'message', badge: fresh },
          ],
        },
      ] as { label: string; items: NavItem[] }[];
    }
    const open = standing(db, me(db)).open.length;
    return [
      {
        label: '',
        items: [
          { href: '/home', label: 'Home', icon: 'home' },
          { href: '/dues', label: 'Dues & receipts', icon: 'wallet', badge: open },
          { href: '/reserve', label: 'Reserve a facility', icon: 'calendar' },
          { href: '/equipment', label: 'Borrow equipment', icon: 'package' },
          { href: '/feedback', label: 'Feedback & reports', icon: 'message' },
          { href: '/profile', label: 'My profile', icon: 'user' },
        ],
      },
    ] as { label: string; items: NavItem[] }[];
  }, [db, role]);

  const all = groups.flatMap((g) => g.items);
  const current = all.find((i) => isActive(path, i));
  const settingsHref = role === 'admin' ? '/admin/settings' : '/settings';
  const user = role === 'admin' ? { name: db.admin.name, sub: db.admin.title, photo: db.admin.photo } : { name: me(db).name, sub: `${me(db).house} ${me(db).street} St.`, photo: me(db).photo };
  const unread = notifications(db, role).filter((n) => n.unread).length;
  const bottom: NavItem[] =
    role === 'admin'
      ? [all[0], all[1], all[4], all[6]]
      : [all[0], all[1], all[2], all[3]];

  const signOut = async () => {
    const r = await signOutAction();
    toast('Signed out');
    router.replace(r.ok ? r.data.redirect : role === 'admin' ? '/admin/login' : '/login');
    router.refresh();
  };
  const toggleCollapse = () => {
    setCollapsed((c) => {
      localStorage.setItem('m4b.sidebar', c ? 'open' : 'collapsed');
      return !c;
    });
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className={`app${collapsed ? ' is-collapsed' : ''}${drawer ? ' is-drawer-open' : ''}`}>
        <aside className="sidebar" id="sidebar" ref={sidebarRef} aria-label={role === 'admin' ? 'Admin navigation' : 'Resident navigation'}>
          <div className="sb-head">
            <Link href={role === 'admin' ? '/admin' : '/home'} className="sb-brand" aria-label="Manuela 4B home">
              <Logo sub={role === 'admin' ? 'Admin console' : 'Resident portal'} />
            </Link>
            {/* Only rendered visible when the sidebar is an off-canvas drawer (≤900px). */}
            <button type="button" className="icon-btn sb-close" onClick={closeDrawer} aria-label="Close menu">
              <Icon name="x" />
            </button>
          </div>
          <nav>
            {groups.map((g) => (
              <div className="sb-group" key={g.label || 'main'}>
                {g.label && <div className="sb-label">{g.label}</div>}
                <ul className="sb-list">
                  {g.items.map((it) => (
                    <li key={it.href}>
                      <Link href={it.href} className="sb-link" aria-current={isActive(path, it) ? 'page' : undefined} title={collapsed ? it.label : undefined}>
                        <Icon name={it.icon} />
                        <span className="sb-text">{it.label}</span>
                        {!!it.badge && (
                          <span className="sb-badge" aria-label={`${it.badge} pending`}>
                            {it.badge}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="sb-foot">
            <Link href={settingsHref} className="sb-link" aria-current={path === settingsHref ? 'page' : undefined} title={collapsed ? 'Settings' : undefined}>
              <Icon name="settings" />
              <span className="sb-text">Settings</span>
            </Link>
            <button type="button" className="sb-link" onClick={signOut} title={collapsed ? 'Sign out' : undefined}>
              <Icon name="logout" />
              <span className="sb-text">Sign out</span>
            </button>
            <button type="button" className="sb-link sb-collapse" onClick={toggleCollapse} aria-pressed={collapsed} title={collapsed ? 'Expand sidebar' : undefined}>
              <Icon name="panel" />
              <span className="sb-text">Collapse sidebar</span>
            </button>
            <div className="sb-user">
              <Avatar name={user.name} size="sm" photo={user.photo} />
              <div className="sb-user-text">
                <strong>{user.name}</strong>
                <small>{user.sub}</small>
              </div>
            </div>
          </div>
        </aside>
        <div className="scrim" onClick={closeDrawer} aria-hidden="true" />
        <div className="main-col">
          <header className="topbar">
            <button ref={menuRef} type="button" className="icon-btn topbar-menu" onClick={() => setDrawer(true)} aria-label="Open menu" aria-controls="sidebar" aria-expanded={drawer}>
              <Icon name="menu" />
            </button>
            <div className="topbar-context">
              <span className="hide-sm">{role === 'admin' ? 'Admin console' : 'Resident portal'}</span>
              <Icon name="chevronRight" className="faint hide-sm" />
              <strong>{current?.label ?? (path.includes('settings') ? 'Settings' : '')}</strong>
            </div>
            <div className="topbar-actions">
              <button type="button" className="search-trigger" onClick={() => setPaletteOpen(true)} aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K" aria-label="Search or jump to">
                <Icon name="search" />
                <span className="search-trigger-text">Search or jump to…</span>
                <kbd className="search-trigger-kbd">{modKey}K</kbd>
              </button>
              <button type="button" className="icon-btn bell" onClick={() => setNotifOpen(true)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Icon name="bell" />
                {unread > 0 && <span className="bell-count num">{unread > 9 ? '9+' : unread}</span>}
              </button>
              <Link href={role === 'admin' ? '/admin/settings' : '/profile'} className="icon-btn" aria-label="Your account">
                <Avatar name={user.name} size="sm" photo={user.photo} />
              </Link>
            </div>
          </header>
          {/* Keyed by the query so links like ?view=forecast or ?id=12 re-initialise the page even when it is already open. */}
          <main key={search.toString()} id="main" className="main" tabIndex={-1}>
            {children}
          </main>
        </div>
        <nav className="bottom-nav" aria-label="Quick navigation">
          {bottom.map((it) => (
            <Link key={it.href} href={it.href} className="bn-link" aria-current={isActive(path, it) ? 'page' : undefined}>
              <Icon name={it.icon} />
              {it.label.split(' ')[0]}
              {!!it.badge && <span className="bn-dot" aria-label={`${it.badge} pending`} />}
            </Link>
          ))}
        </nav>
      </div>
      {notifOpen && <NotificationsDrawer role={role} onClose={() => setNotifOpen(false)} />}
      {paletteOpen && <CommandPalette role={role} onClose={() => setPaletteOpen(false)} />}
    </>
  );
}

const CATS: { value: NotifCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'payments', label: 'Payments' },
  { value: 'bookings', label: 'Bookings' },
  { value: 'feedback', label: 'Feedback' },
  { value: 'other', label: 'Other' },
];

function NotificationsDrawer({ role, onClose }: { role: Role; onClose: () => void }) {
  const { db } = useData();
  const { run, pending } = useAction();
  const [cat, setCat] = useState<NotifCategory | 'all'>('all');
  const items = notifications(db, role);
  const shown = cat === 'all' ? items : items.filter((n) => n.cat === cat);
  const unread = items.filter((n) => n.unread).length;
  return (
    <Dialog
      drawer
      title="Notifications"
      description={unread ? `${unread} unread` : 'You are all caught up'}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={!unread || pending}
          onClick={() => void run(() => markAllRead(items[0]?.at ?? null))}
        >
          <Icon name="check" /> Mark all as read
        </button>
      }
    >
      <div className="seg" role="tablist" aria-label="Filter notifications" style={{ marginBottom: 12 }}>
        {CATS.map((c) => (
          <button key={c.value} type="button" role="tab" className="seg-btn" aria-selected={cat === c.value} onClick={() => setCat(c.value)}>
            {c.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty icon="bell" title="Nothing here">
          No {cat === 'all' ? '' : cat + ' '}notifications in the last few weeks.
        </Empty>
      ) : (
        <ul className="list" style={{ margin: '0 -22px' }}>
          {shown.map((n) => (
            <li key={n.id}>
              <Link href={n.href} className="list-item" onClick={onClose} style={{ paddingLeft: 22, paddingRight: 22 }}>
                <span className={`li-icon ${n.cat === 'payments' ? 'li-icon--brand' : n.cat === 'feedback' ? 'li-icon--warn' : n.cat === 'bookings' ? 'li-icon--info' : ''}`}>
                  <Icon name={n.icon as IconName} />
                </span>
                <span className="li-main">
                  <strong style={{ whiteSpace: 'normal' }}>{n.title}</strong>
                  <small>{n.body}</small>
                  <small className="faint">{fmtRelative(n.at)}</small>
                </span>
                {n.unread && <span className="sw" style={{ ['--sw' as string]: 'var(--accent)', borderRadius: '50%', width: 9, height: 9 }} aria-label="Unread" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
