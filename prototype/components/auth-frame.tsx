import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, Logo } from './icons';
import { StreetArt } from './tiles';

export function AuthFrame({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="auth">
      <aside className="auth-art" aria-hidden="true">
        <Logo />
        <StreetArt />
        <div>
          <p className="auth-tagline">Dues, bookings and neighborhood news — in one place.</p>
          <ul className="auth-points">
            <li>
              <Icon name="wallet" /> Pay monthly dues with GCash or Maya
            </li>
            <li>
              <Icon name="calendar" /> Reserve the Court or Clubhouse
            </li>
            <li>
              <Icon name="package" /> Borrow chairs, tables and tents
            </li>
            <li>
              <Icon name="message" /> Report concerns to the HOA
            </li>
          </ul>
        </div>
      </aside>
      <main className="auth-main" id="main" tabIndex={-1}>
        <div className="auth-mobile-brand">
          <Logo dark />
        </div>
        <div className={wide ? 'auth-card auth-card--wide' : 'auth-card'}>{children}</div>
        <footer className="auth-foot">
          <Link href="/terms">Terms & privacy</Link>
          <span aria-hidden="true">·</span>
          <span>© 2026 Manuela 4B Homeowners Association</span>
        </footer>
      </main>
    </div>
  );
}
