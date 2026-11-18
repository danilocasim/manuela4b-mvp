'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth-frame';
import { ActionButton } from '@/components/progress';
import { Field, Notice, PasswordInput } from '@/components/ui';
import { setInitialPassword } from '@/lib/actions/auth';

/** E3 invite links land here (officers and imported residents choose their first password). */
export default function SetPassword() {
  const router = useRouter();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    if (pw.length < 8) return setError('Use at least 8 characters.');
    if (pw !== confirm) return setError("Passwords don't match.");
    submitting.current = true;
    setBusy(true);
    const r = await setInitialPassword(pw, confirm).catch(() => null);
    if (!r || !r.ok) {
      submitting.current = false;
      setBusy(false);
      return setError(r?.error ?? "We couldn't save the password. Try again.");
    }
    router.replace(r.data.redirect);
    router.refresh();
  };

  return (
    <AuthFrame>
      <title>Set your password · Manuela 4B</title>
      <form className="stack" onSubmit={submit} noValidate>
        <h1>Set your password</h1>
        <p className="lede">Choose a password for your Manuela 4B portal account.</p>
        {error && <Notice tone="bad">{error}</Notice>}
        <Field label="New password" hint="At least 8 characters.">
          {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" value={pw} onChange={setPw} />}
        </Field>
        <Field label="Confirm new password">
          {(p) => <PasswordInput {...p} name="confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} />}
        </Field>
        <ActionButton type="submit" className="btn btn-primary btn-lg btn-block" pendingLabel={busy ? 'Saving your password…' : undefined}>
          Save password
        </ActionButton>
      </form>
    </AuthFrame>
  );
}
