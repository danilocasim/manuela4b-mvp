'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { Icon } from './icons';
import { useToast } from './toast';

const SCREENS: { group: string; links: [string, string, string?][] }[] = [
  {
    group: 'View as',
    links: [
      ['/admin', 'Admin — Ramon dela Cruz', 'Treasurer'],
      ['/home', 'Resident — Maria Clara Santos', 'Granada St.'],
    ],
  },
  {
    group: 'Signed-out screens',
    links: [
      ['/login', 'Resident sign-in'],
      ['/admin/login', 'Admin sign-in'],
      ['/register', 'Apply for an account'],
      ['/forgot-password', 'Forgot password'],
      ['/application', 'Pending application status'],
      ['/terms', 'Terms & privacy'],
    ],
  },
  {
    group: 'Worth a look',
    links: [
      ['/admin/homeowners/45', 'Homeowner profile'],
      ['/admin/applications', 'ID verification queue'],
      ['/admin/reports', 'Reports & forecast'],
      ['/reserve', 'Book the Clubhouse'],
      ['/dues', 'Pay dues (GCash / Maya)'],
    ],
  },
];

export function ProtoSwitcher() {
  const { reset, db } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="proto" ref={ref}>
      {open && (
        <div className="proto-menu" id="proto-menu">
          <p>Clickable prototype · mock data · fixed date Nov 10, 2026. Nothing is saved, emailed, or charged.</p>
          {SCREENS.map((g) => (
            <div className="proto-group" key={g.group}>
              <span>{g.group}</span>
              {g.links.map(([href, label, sub]) => (
                <Link key={href} href={href.replace('/45', `/${db.meId}`)} onClick={() => setOpen(false)}>
                  {label}
                  {sub && <small>{sub}</small>}
                </Link>
              ))}
            </div>
          ))}
          <div className="proto-group">
            <button
              type="button"
              className="proto-link"
              onClick={() => {
                reset();
                setOpen(false);
                toast('Demo data reset');
              }}
            >
              Reset demo data <Icon name="refresh" />
            </button>
          </div>
        </div>
      )}
      <button type="button" className="proto-btn" aria-expanded={open} aria-controls="proto-menu" onClick={() => setOpen((o) => !o)}>
        <Icon name="layers" />
        <span>Prototype</span>
      </button>
    </div>
  );
}
