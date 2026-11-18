'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AuthFrame } from '@/components/auth-frame';
import { Icon } from '@/components/icons';
import { ActionButton } from '@/components/progress';
import { Field, Notice, PasswordInput } from '@/components/ui';
import { register } from '@/lib/actions/auth';
import { REGISTER_COPY as T, REGISTER_FIELD_NAME } from '@/lib/register-copy';
import { STREETS } from '@/lib/types';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MB = 1024 * 1024;
const STEPS = ['About you', 'Home & ID', 'Password'];

interface Upload {
  file: File;
  url: string;
}

type Errors = Partial<Record<'name' | 'username' | 'email' | 'contact' | 'street' | 'house' | 'front' | 'back' | 'password' | 'confirm' | 'terms', string>>;

/** C02 / C03 — resident application with front/back ID, reviewed by an officer. */
export default function Register() {
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<false | 'confirmed' | 'link_sent'>(false);
  const [f, setF] = useState({ name: '', username: '', email: '', contact: '', street: '', house: '', password: '', confirm: '', terms: false });
  const [files, setFiles] = useState<{ front?: Upload; back?: Upload }>({});
  const [errors, setErrors] = useState<Errors>({});
  // Bumped whenever new errors are shown; the effect runs after render, when the field exists and is marked invalid.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick) document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusTick]);
  // Editing a field clears its message and the banner, so only open problems stay red.
  const set = (k: keyof typeof f) => (v: string | boolean) => {
    setF((s) => ({ ...s, [k]: v }));
    setErrors((e) => (e[k as keyof Errors] ? { ...e, [k]: undefined } : e));
    setFormError(null);
  };

  const pickFile = (side: 'front' | 'back', file: File | undefined) => {
    if (files[side]) URL.revokeObjectURL(files[side]!.url);
    setFiles((s) => ({ ...s, [side]: file ? { file, url: URL.createObjectURL(file) } : undefined }));
    setErrors((e) => ({ ...e, [side]: undefined }));
    setFormError(null);
  };

  const validate = (s: number): Errors => {
    const e: Errors = {};
    if (s === 0) {
      if (f.name.trim().split(/\s+/).length < 2) e.name = T.name;
      if (!/^[a-z0-9._]{4,20}$/i.test(f.username)) e.username = T.username;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e.email = T.email;
      if (!/^(09|\+639)\d{9}$/.test(f.contact.replace(/[\s-]/g, ''))) e.contact = T.contact;
    }
    if (s === 1) {
      if (!f.street) e.street = T.street;
      if (!/^\d{1,4}[A-Za-z]?$/.test(f.house.trim())) e.house = T.house;
      for (const side of ['front', 'back'] as const) {
        const u = files[side];
        if (!u) e[side] = T.idMissing(side);
        else if (!TYPES.includes(u.file.type)) e[side] = T.idType;
        else if (u.file.size > 5 * MB) e[side] = T.idSize;
      }
      if (!e.front && !e.back && files.front!.file.size + files.back!.file.size > 8 * MB) e.back = T.idTotal;
    }
    if (s === 2) {
      if (f.password.length < 8) e.password = T.password;
      if (f.confirm !== f.password) e.confirm = T.confirm;
      if (!f.terms) e.terms = T.terms;
    }
    return e;
  };

  const STEP_OF: Record<string, number> = { name: 0, username: 0, email: 0, contact: 0, street: 1, house: 1, front: 1, back: 1, password: 2, confirm: 2, terms: 2 };

  const next = async (ev: FormEvent) => {
    ev.preventDefault();
    if (submitting.current) return;
    const e = validate(step);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) {
      setFocusTick((n) => n + 1);
      return;
    }
    if (step < 2) return setStep(step + 1);
    const form = new FormData();
    for (const k of ['name', 'username', 'email', 'contact', 'street', 'house', 'password'] as const) form.set(k, f[k]);
    form.set('terms', f.terms ? 'on' : '');
    form.set('front', files.front!.file);
    form.set('back', files.back!.file);
    submitting.current = true;
    setBusy(true);
    try {
      const r = await register(form);
      if (r.ok) return setDone(r.data.confirmed ? 'confirmed' : 'link_sent');
      if (r.field && r.field in STEP_OF) {
        // Send the applicant to the step with the problem and say what to change there.
        setStep(STEP_OF[r.field]);
        setErrors({ [r.field]: r.error });
        setFormError(`Your application was not sent yet. Please change your ${REGISTER_FIELD_NAME[r.field]} below, then ${STEP_OF[r.field] === 2 ? 'submit again' : 'continue'}.`);
        setFocusTick((n) => n + 1);
      } else setFormError(r.error);
    } catch {
      setFormError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  if (done)
    return (
      <AuthFrame>
        <title>Application received · Manuela 4B</title>
        <div className="empty-icon" style={{ background: 'var(--brand-50)', color: 'var(--brand)' }}>
          <Icon name="checkCircle" />
        </div>
        <h1 className="mt-16">Application received</h1>
        <p className="lede">An HOA officer will check your ID and address. Most applications are reviewed within 2–3 days.</p>
        {done === 'confirmed' ? (
          <Notice tone="info" icon="checkCircle">
            Your email <strong>{f.email}</strong> is confirmed and you&apos;re signed in. Check your application status any time.
          </Notice>
        ) : (
          <Notice tone="info" icon="mail">
            We sent a confirmation link to <strong>{f.email}</strong>. Open it to confirm your email — officers review confirmed applications.
          </Notice>
        )}
        <ol className="track mt-24">
          <li className="is-done">
            <span className="track-dot">
              <Icon name="check" />
            </span>
            <div>
              <strong>Submitted</strong>
              <small>
                {f.name} · {f.house} {f.street} St.
              </small>
            </div>
          </li>
          <li className="is-current">
            <span className="track-dot">
              <Icon name="clock" />
            </span>
            <div>
              <strong>Officer review</strong>
              <small>We verify your ID against the homeowner roster.</small>
            </div>
          </li>
          <li>
            <span className="track-dot">
              <Icon name="home" />
            </span>
            <div>
              <strong>Account active</strong>
              <small>Pay dues, book facilities and borrow equipment.</small>
            </div>
          </li>
        </ol>
        <div className="row mt-24">
          <Link href="/application" className="btn btn-primary">
            View application status
          </Link>
          <Link href="/login" className="btn btn-ghost">
            Back to sign-in
          </Link>
        </div>
      </AuthFrame>
    );

  return (
    <AuthFrame wide>
      <title>Apply for an account · Manuela 4B</title>
      <Link href="/login" className="small row" style={{ gap: 6, marginBottom: 20 }}>
        <Icon name="arrowLeft" /> Back to sign-in
      </Link>
      <h1>Apply for an account</h1>
      <p className="lede">For homeowners and tenants of Manuela 4B. An officer approves each account.</p>
      <ol className="steps mt-24" aria-label="Application steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? 'is-done' : i === step ? 'is-current' : ''} aria-current={i === step ? 'step' : undefined}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <form className="stack" onSubmit={next} noValidate>
        {formError && <Notice tone="bad">{formError}</Notice>}
        {step === 0 && (
          <>
            <Field label="Full name" error={errors.name}>
              {(p) => <input {...p} className="input" autoComplete="name" value={f.name} onChange={(e) => set('name')(e.target.value)} />}
            </Field>
            <div className="form-grid">
              <Field label="Username" error={errors.username} hint="You can also sign in with your email or mobile number.">
                {(p) => <input {...p} className="input" autoComplete="username" value={f.username} onChange={(e) => set('username')(e.target.value)} />}
              </Field>
              <Field label="Mobile number" error={errors.contact}>
                {(p) => <input {...p} className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" value={f.contact} onChange={(e) => set('contact')(e.target.value)} />}
              </Field>
            </div>
            <Field label="Email" error={errors.email} hint="Used for receipts, password recovery and payment codes.">
              {(p) => <input {...p} className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email')(e.target.value)} />}
            </Field>
          </>
        )}
        {step === 1 && (
          <>
            <div className="form-grid">
              <Field label="Street" error={errors.street}>
                {(p) => (
                  <select {...p} className="select" value={f.street} onChange={(e) => set('street')(e.target.value)}>
                    <option value="">Choose street…</option>
                    {STREETS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="House number" error={errors.house}>
                {(p) => <input {...p} className="input" inputMode="numeric" value={f.house} onChange={(e) => set('house')(e.target.value)} />}
              </Field>
            </div>
            <fieldset className="fieldset stack-sm">
              <legend className="field-label">Valid government ID</legend>
              <p className="field-hint">JPG, PNG or WEBP · up to 5 MB each, 8 MB together. Stored privately; only officers reviewing your application can view it.</p>
              <div className="form-grid">
                {(['front', 'back'] as const).map((side) => (
                  <div className="field" key={side}>
                    <div className={files[side] ? 'dropzone is-filled' : 'dropzone'}>
                      <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`ID ${side}`} aria-invalid={errors[side] ? true : undefined} onChange={(e) => pickFile(side, e.target.files?.[0])} />
                      <span className="dropzone-icon">{files[side] ? <img src={files[side]!.url} alt="" /> : <Icon name="camera" />}</span>
                      <span className="li-main">
                        <strong className="small">{side === 'front' ? 'Front of ID' : 'Back of ID'}</strong>
                        <small>{files[side] ? `${files[side]!.file.name} · ${(files[side]!.file.size / MB).toFixed(1)} MB` : 'Tap to upload or take a photo'}</small>
                      </span>
                    </div>
                    {errors[side] && (
                      <span className="field-error">
                        <Icon name="alert" />
                        {errors[side]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {step === 2 && (
          <>
            <div className="form-grid">
              <Field label="Password" error={errors.password} hint="At least 8 characters.">
                {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" value={f.password} onChange={set('password')} />}
              </Field>
              <Field label="Confirm password" error={errors.confirm}>
                {(p) => <PasswordInput {...p} name="confirm" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />}
              </Field>
            </div>
            <Notice tone="plain" icon="file">
              <strong>Review</strong> — {f.name || '—'} · @{f.username || '—'} · {f.house} {f.street} St. · {f.email}
            </Notice>
            <div className="field">
              <label className="check">
                <input type="checkbox" checked={f.terms} onChange={(e) => set('terms')(e.target.checked)} aria-invalid={errors.terms ? true : undefined} />
                <span>
                  I agree to the{' '}
                  <Link href="/terms" target="_blank">
                    terms of use and privacy notice
                  </Link>
                  , including how my ID is reviewed and stored.
                </span>
              </label>
              {errors.terms && (
                <span className="field-error">
                  <Icon name="alert" />
                  {errors.terms}
                </span>
              )}
            </div>
          </>
        )}
        <div className="row row-between mt-8">
          {step > 0 ? (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setStep(step - 1)}>
              <Icon name="arrowLeft" /> Back
            </button>
          ) : (
            <span />
          )}
          <ActionButton type="submit" className="btn btn-primary btn-lg" pendingLabel={busy ? 'Sending your application…' : undefined}>
            {step < 2 ? 'Continue' : 'Submit application'} <Icon name="arrowRight" />
          </ActionButton>
        </div>
      </form>
    </AuthFrame>
  );
}
