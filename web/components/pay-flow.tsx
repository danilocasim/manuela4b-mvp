'use client';

import { useEffect, useRef, useState } from 'react';
import { sendPayCode, startCheckout, verifyPayCode, type PayIntent } from '@/lib/actions/pay';
import { useData } from '@/lib/data/provider';
import { me } from '@/lib/domain';
import { maskEmail } from '@/lib/format';
import type { CheckoutIntent } from '@/lib/types';
import { Dialog } from './dialog';
import { Icon } from './icons';
import { Notice } from './ui';
import { useToast } from './toast';

/** Client hint only: the server decides whether a verified, unconsumed code exists. */
let verifiedUntil = 0;

export function OtpInput({ value, onChange, invalid, label = 'Verification code' }: { value: string; onChange: (v: string) => void; invalid?: boolean; label?: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');
  const setAt = (i: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = digits.slice();
      next[i] = '';
      onChange(next.join('').slice(0, 6));
      return;
    }
    const next = digits.slice();
    for (let k = 0; k < clean.length && i + k < 6; k++) next[i + k] = clean[k];
    onChange(next.join(''));
    refs.current[Math.min(5, i + clean.length)]?.focus();
  };
  return (
    <div className="otp" role="group" aria-label={label} aria-invalid={invalid || undefined}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1} of 6`}
          value={d}
          maxLength={i === 0 ? 6 : 1}
          onChange={(e) => setAt(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !d && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => {
            e.preventDefault();
            setAt(i, e.clipboardData.getData('text'));
          }}
        />
      ))}
    </div>
  );
}

export function useCountdown(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export const fmtCountdown = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Purpose-bound payment step-up: email code, 10-minute window, consumed by one checkout. */
function PayVerifyDialog({ onClose, onVerified }: { onClose: () => void; onVerified: () => void }) {
  const { db } = useData();
  const toast = useToast();
  const [email, setEmail] = useState(maskEmail(me(db).email));
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const left = useCountdown(cooldownUntil);

  const send = async () => {
    setBusy(true);
    const r = await sendPayCode();
    setBusy(false);
    if (!r.ok) {
      toast(r.error, { tone: 'bad' });
      if (r.code === 'cooldown') setSent(true);
      return;
    }
    setSent(true);
    setCode('');
    setError(null);
    setEmail(r.data.email);
    setCooldownUntil(r.data.cooldownUntil);
    toast(`Code sent to ${r.data.email}`);
  };
  const verify = async () => {
    if (code.length !== 6) return setError('Enter all 6 digits.');
    setBusy(true);
    const r = await verifyPayCode(code);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    verifiedUntil = Date.now() + 10 * 60_000;
    onVerified();
  };

  return (
    <Dialog
      title="Confirm it's you"
      description="We ask for a one-time code before any online payment."
      size="sm"
      onClose={onClose}
      footer={
        sent ? (
          <>
            <button key="resend" type="button" className="btn btn-ghost" onClick={send} disabled={left > 0 || busy}>
              {left > 0 ? `Resend in ${fmtCountdown(left)}` : 'Resend code'}
            </button>
            {/* Distinct keys stop React reusing the "send" button as this submit button mid-click. */}
            <button key="verify" type="submit" form="pay-otp" className="btn btn-primary" disabled={busy} aria-busy={busy}>
              {busy ? 'Checking…' : 'Verify & continue'}
            </button>
          </>
        ) : (
          <>
            <button key="cancel" type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button key="send" type="button" className="btn btn-primary" onClick={send} disabled={busy} aria-busy={busy}>
              <Icon name="mail" /> {busy ? 'Sending…' : 'Email me a code'}
            </button>
          </>
        )
      }
    >
      {!sent ? (
        <div className="stack">
          <p>
            We&apos;ll send a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes and works for one checkout.
          </p>
          <Notice tone="plain" icon="shield">
            The HOA will never ask for this code by phone or chat.
          </Notice>
        </div>
      ) : (
        <form
          id="pay-otp"
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            verify();
          }}
        >
          <p>
            Enter the code sent to <strong>{email}</strong>.
          </p>
          <OtpInput value={code} onChange={(v) => (setCode(v), setError(null))} invalid={!!error} />
          {error && (
            <span className="field-error" role="alert">
              <Icon name="alert" />
              {error}
            </span>
          )}
          <p className="tiny muted">Didn&apos;t get it? Check spam, or resend after the timer.</p>
        </form>
      )}
    </Dialog>
  );
}

const toPayIntent = (i: CheckoutIntent): PayIntent =>
  i.purpose === 'dues' ? { purpose: 'dues', period: i.period, method: i.method } : i.purpose === 'facility' ? { purpose: 'facility', reservationId: i.reservationId, method: i.method } : { purpose: 'equipment', bookingId: i.bookingId, method: i.method };

/**
 * Starts an online payment: email step-up when needed, then the server persists
 * the attempt and returns PayMongo's hosted checkout URL. The amount in the
 * intent is display-only; the server charges what the database says is due.
 */
export function usePayFlow() {
  const toast = useToast();
  const [pending, setPending] = useState<CheckoutIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (intent: CheckoutIntent) => {
    setBusy(true);
    const r = await startCheckout(toPayIntent(intent));
    if (r.ok) {
      verifiedUntil = 0; // one checkout consumes the verification
      toast('Opening PayMongo checkout…');
      window.location.assign(r.data.url);
      return;
    }
    setBusy(false);
    if (r.code === 'step_up_required') {
      verifiedUntil = 0;
      setPending(intent);
      return;
    }
    toast(r.error, { tone: 'bad' });
  };
  const start = (intent: CheckoutIntent) => {
    if (busy) return;
    if (Date.now() < verifiedUntil) void go(intent);
    else setPending(intent);
  };
  const dialog = pending ? (
    <PayVerifyDialog
      onClose={() => setPending(null)}
      onVerified={() => {
        const intent = pending;
        setPending(null);
        void go(intent);
      }}
    />
  ) : null;
  return { start, dialog, busy };
}
