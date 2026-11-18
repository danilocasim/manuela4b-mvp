'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { signIn } from '@/lib/actions/auth';
import type { Role } from '@/lib/types';
import { AuthFrame } from './auth-frame';
import { Icon } from './icons';
import { ActionButton } from './progress';
import { Field, Notice, PasswordInput } from './ui';

type FormMsg = { text: string; link?: { href: string; label: string } };

/** Reasons the guards append when they end a session (`?e=`). */
const REASONS: Record<string, FormMsg> = {
  inactive: { text: 'This account is inactive. Contact an HOA officer to reactivate it.' },
  not_admin: { text: "This account doesn't have admin access.", link: { href: '/login', label: 'Use resident sign-in' } },
  no_household: { text: 'This account is not linked to a household yet. Contact an HOA officer.' },
  declined: { text: "Your application was not approved by the HOA admin, so this account can't sign in. Contact the HOA office if you think this is a mistake." },
  unconfirmed: { text: 'Confirm your email first — open the link we sent when you applied.' },
  link_expired: { text: 'That link has expired or was already used. Sign in, or request a new one.' },
  link_invalid: { text: 'That link is incomplete. Open the newest email and try again.' },
};

/** C01 / A01 — one sign-in for both portals; the portal decides which role is accepted. */
export function LoginView({ portal }: { portal: Role }) {
  const router = useRouter();
  const params = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ id?: string; pw?: string }>({});
  const [formError, setFormError] = useState<FormMsg | null>(() => REASONS[params.get('e') ?? ''] ?? null);
  const [phase, setPhase] = useState<'signing-in' | 'opening' | null>(null);
  const submitting = useRef(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    const next: typeof errors = {};
    if (!identifier.trim()) next.id = 'Enter your username, email or mobile number.';
    if (!password) next.pw = 'Enter your password.';
    setErrors(next);
    setFormError(null);
    if (next.id || next.pw) return;
    submitting.current = true;
    setPhase('signing-in');
    try {
      const r = await signIn({ identifier, password, portal });
      if (!r.ok) {
        setFormError(r.message ?? { text: r.error });
        submitting.current = false;
        setPhase(null);
        return;
      }
      setPhase('opening');
      router.replace(r.data.redirect);
      router.refresh();
    } catch {
      setFormError({ text: "We couldn't reach the server. Check your connection and try again." });
      submitting.current = false;
      setPhase(null);
    }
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
          {(p) => <input {...p} className="input" name="identifier" autoComplete="username" value={identifier} readOnly={phase !== null} onChange={(e) => setIdentifier(e.target.value)} />}
        </Field>
        <Field label="Password" error={errors.pw}>
          {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" value={password} onChange={setPassword} />}
        </Field>
        <div className="row row-between">
          <span />
          <Link href="/forgot-password" className="small strong">
            Forgot password?
          </Link>
        </div>
        <ActionButton type="submit" className="btn btn-primary btn-lg btn-block" pendingLabel={phase === 'opening' ? 'Opening your portal…' : phase === 'signing-in' ? 'Signing you in…' : undefined}>
          Sign in
        </ActionButton>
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
