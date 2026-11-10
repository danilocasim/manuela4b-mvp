'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useStore } from '@/lib/store';
import type { Role } from '@/lib/types';
import { AuthFrame } from './auth-frame';
import { Icon } from './icons';
import { Field, Notice, PasswordInput } from './ui';

/** C01 / A01 — one sign-in for both portals; the portal decides which role is accepted. */
export function LoginView({ portal }: { portal: Role }) {
  const router = useRouter();
  const { db } = useStore();
  const [identifier, setIdentifier] = useState(portal === 'admin' ? db.admin.username : 'mcsantos');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ id?: string; pw?: string }>({});
  const [formError, setFormError] = useState<{ text: string; link?: { href: string; label: string } } | null>(null);
  const [busy, setBusy] = useState(false);
  const home = portal === 'admin' ? '/admin' : '/home';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!identifier.trim()) next.id = 'Enter your username, email or mobile number.';
    if (!password) next.pw = 'Enter your password.';
    setErrors(next);
    setFormError(null);
    if (next.id || next.pw) return;
    const id = identifier.trim().toLowerCase();
    if (password === 'locked') return setFormError({ text: 'Too many sign-in attempts from this device. Try again in 15 minutes or reset your password.', link: { href: '/forgot-password', label: 'Reset password' } });
    if (id.includes('pending')) return setFormError({ text: 'Your application is still being reviewed by an officer. You can check its status anytime.', link: { href: '/application', label: 'View application' } });
    if (id.includes('inactive')) return setFormError({ text: 'This account is inactive. Contact an HOA officer to reactivate it.' });
    if (portal === 'admin' && id === 'mcsantos') return setFormError({ text: "This account doesn't have admin access.", link: { href: '/login', label: 'Use resident sign-in' } });
    if (portal === 'resident' && id === db.admin.username) return setFormError({ text: 'Officer accounts sign in through the admin portal.', link: { href: '/admin/login', label: 'Go to admin sign-in' } });
    setBusy(true);
    setTimeout(() => router.push(home), 450);
  };

  return (
    <AuthFrame>
      <title>{portal === 'admin' ? 'Admin sign-in · Manuela 4B' : 'Sign in · Manuela 4B'}</title>
      <nav className="seg seg--full" aria-label="Choose portal" style={{ marginBottom: 28 }}>
        <Link href="/login" className="seg-btn" aria-current={portal === 'resident' ? 'page' : undefined}>
          <Icon name="home" /> Resident
        </Link>
        <Link href="/admin/login" className="seg-btn" aria-current={portal === 'admin' ? 'page' : undefined}>
          <Icon name="shield" /> HOA officer
        </Link>
      </nav>
      <h1>{portal === 'admin' ? 'Officer sign-in' : 'Welcome back'}</h1>
      <p className="lede">{portal === 'admin' ? 'Manage households, dues, bookings and community updates.' : 'Sign in to pay dues, book facilities and see neighborhood updates.'}</p>

      <form className="stack mt-24" onSubmit={submit} noValidate>
        {formError && (
          <Notice tone="bad">
            {formError.text}{' '}
            {formError.link && (
              <Link href={formError.link.href} className="strong">
                {formError.link.label}
              </Link>
            )}
          </Notice>
        )}
        <Field label="Username, email or mobile number" error={errors.id} hint="Mobile numbers work like a username — we never send SMS codes.">
          {(p) => <input {...p} className="input" name="identifier" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} />}
        </Field>
        <Field label="Password" error={errors.pw}>
          {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" value={password} onChange={setPassword} />}
        </Field>
        <div className="row row-between">
          <span className="tiny muted">Prototype: any password signs in.</span>
          <Link href="/forgot-password" className="small strong">
            Forgot password?
          </Link>
        </div>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy} aria-busy={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      {portal === 'resident' && (
        <p className="mt-24" style={{ textAlign: 'center' }}>
          New to Manuela 4B?{' '}
          <Link href="/register" className="strong">
            Apply for an account
          </Link>
        </p>
      )}
    </AuthFrame>
  );
}
