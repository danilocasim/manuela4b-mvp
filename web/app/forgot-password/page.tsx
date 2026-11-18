'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth-frame';
import { Icon } from '@/components/icons';
import { OtpInput, fmtCountdown, useCountdown } from '@/components/pay-flow';
import { ActionButton } from '@/components/progress';
import { Field, PasswordInput } from '@/components/ui';
import { requestPasswordReset, setNewPassword, verifyResetCode } from '@/lib/actions/auth';
import { maskEmail } from '@/lib/format';

/** C04 — email → 6-digit code → new password. Same response whether or not the account exists. */
export default function ForgotPassword() {
  const [step, setStep] = useState<'email' | 'code' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(5);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const left = useCountdown(cooldownUntil);

  const [phase, setPhase] = useState<'send' | 'verify' | 'reset' | null>(null);
  const requesting = useRef(false);

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    if (requesting.current || (step === 'code' && left > 0)) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter the email on your account.');
    requesting.current = true;
    setPhase('send');
    const r = await requestPasswordReset(email).catch(() => null);
    requesting.current = false;
    setPhase(null);
    if (!r || !r.ok) return setError(r?.error ?? "We couldn't send the code. Check your connection and try again.");
    setError(null);
    setAttempts(5);
    setCode('');
    setCooldownUntil(Date.now() + 60_000);
    setStep('code');
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (requesting.current) return;
    if (code.length !== 6) return setError('Enter all 6 digits.');
    if (attempts <= 0) return setError('Too many attempts. Request a new code.');
    requesting.current = true;
    setPhase('verify');
    const r = await verifyResetCode(email, code).catch(() => null);
    requesting.current = false;
    setPhase(null);
    if (!r) return setError("We couldn't check the code. Check your connection and try again.");
    if (!r.ok) {
      const n = attempts - 1;
      setAttempts(n);
      if (r?.code === 'throttled') return setError(r.error);
      return setError(n ? `That code doesn't match or has expired. ${n} ${n === 1 ? 'attempt' : 'attempts'} left.` : 'Too many attempts. Request a new code.');
    }
    setError(null);
    setStep('reset');
  };
  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (requesting.current) return;
    if (pw.length < 8) return setError('Use at least 8 characters.');
    if (pw !== confirm) return setError("Passwords don't match.");
    requesting.current = true;
    setPhase('reset');
    const r = await setNewPassword(pw, confirm).catch(() => null);
    requesting.current = false;
    setPhase(null);
    if (!r || !r.ok) return setError(r?.error ?? "We couldn't update the password. Try again.");
    setError(null);
    setStep('done');
  };

  return (
    <AuthFrame>
      <title>Reset password · Manuela 4B</title>
      <Link href="/login" className="small row" style={{ gap: 6, marginBottom: 20 }}>
        <Icon name="arrowLeft" /> Back to sign-in
      </Link>
      {step === 'email' && (
        <form className="stack" onSubmit={sendCode} noValidate>
          <h1>Reset your password</h1>
          <p className="lede">Enter the email on your account and we&apos;ll send a 6-digit code.</p>
          <Field label="Email" error={error}>
            {(p) => <input {...p} className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <ActionButton type="submit" className="btn btn-primary btn-lg btn-block" pendingLabel={phase === 'send' ? 'Sending your code…' : undefined}>
            Send code
          </ActionButton>
        </form>
      )}
      {step === 'code' && (
        <form className="stack" onSubmit={verify} noValidate>
          <h1>Check your email</h1>
          <p className="lede">
            If an account matches <strong>{maskEmail(email)}</strong>, we sent a code. It expires in 10 minutes.
          </p>
          <OtpInput value={code} onChange={(v) => (setCode(v), setError(null))} invalid={!!error} label="Reset code" />
          {error && (
            <span className="field-error" role="alert">
              <Icon name="alert" />
              {error}
            </span>
          )}
          <ActionButton type="submit" className="btn btn-primary btn-lg btn-block" disabled={phase !== null} pendingLabel={phase === 'verify' ? 'Checking your code…' : undefined}>
            Verify code
          </ActionButton>
          <div className="row row-between small">
            <button type="button" className="link-btn" disabled={phase !== null} onClick={() => setStep('email')}>
              Use a different email
            </button>
            <ActionButton className="btn btn-ghost" disabled={left > 0 || phase !== null} onClick={() => sendCode()} pendingLabel={phase === 'send' ? 'Sending your code…' : undefined}>
              {left > 0 ? `Resend in ${fmtCountdown(left)}` : 'Resend code'}
            </ActionButton>
          </div>
        </form>
      )}
      {step === 'reset' && (
        <form className="stack" onSubmit={reset} noValidate>
          <h1>Choose a new password</h1>
          <p className="lede">You have 10 minutes to finish. Other devices will be signed out.</p>
          <Field label="New password" hint="At least 8 characters.">
            {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" value={pw} onChange={setPw} />}
          </Field>
          <Field label="Confirm new password" error={error}>
            {(p) => <PasswordInput {...p} name="confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} />}
          </Field>
          <ActionButton type="submit" className="btn btn-primary btn-lg btn-block" pendingLabel={phase === 'reset' ? 'Updating your password…' : undefined}>
            Update password
          </ActionButton>
        </form>
      )}
      {step === 'done' && (
        <div className="stack">
          <div className="empty-icon" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>
            <Icon name="checkCircle" />
          </div>
          <h1>Password updated</h1>
          <p className="lede">Sign in with your new password.</p>
          <Link href="/login" className="btn btn-primary btn-lg btn-block">
            Go to sign-in
          </Link>
        </div>
      )}
    </AuthFrame>
  );
}
