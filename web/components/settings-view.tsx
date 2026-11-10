'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { changePassword, signOutAction } from '@/lib/actions/auth';
import { uploadAvatar } from '@/lib/actions/resident';
import { useAction, useData } from '@/lib/data/provider';
import type { Role } from '@/lib/types';
import { Icon } from './icons';
import { useToast } from './toast';
import { Avatar, Field, PageHead, PasswordInput } from './ui';

/** A23 / C24 — password, photo (admin), sign out. */
export function SettingsView({ role }: { role: Role }) {
  const { db } = useData();
  const { run, pending } = useAction();
  const toast = useToast();
  const router = useRouter();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const changePw = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!cur) err.cur = 'Enter your current password.';
    if (pw.length < 8) err.pw = 'Use at least 8 characters.';
    else if (pw === cur) err.pw = 'Choose a password different from your current one.';
    if (confirm !== pw) err.confirm = "Passwords don't match.";
    setErrors(err);
    if (Object.keys(err).length) return;
    setSaving(true);
    const r = await changePassword(cur, pw, confirm);
    setSaving(false);
    if (!r.ok) {
      const key = r.field === 'current' ? 'cur' : r.field === 'next' ? 'pw' : r.field === 'confirm' ? 'confirm' : null;
      if (key) setErrors({ [key]: r.error });
      else toast(r.error, { tone: 'bad' });
      return;
    }
    setCur('');
    setPw('');
    setConfirm('');
    toast('Password changed — other devices were signed out');
  };

  const uploadPhoto = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast('Use a JPG, PNG or WEBP image.', { tone: 'bad' });
    if (file.size > 2 * 1024 * 1024) return toast('Photo must be 2 MB or smaller.', { tone: 'bad' });
    const form = new FormData();
    form.set('file', file);
    void run(() => uploadAvatar(form), 'Profile photo updated');
  };

  const signOut = async () => {
    const r = await signOutAction();
    toast('Signed out');
    router.replace(r.ok ? r.data.redirect : role === 'admin' ? '/admin/login' : '/login');
    router.refresh();
  };

  return (
    <div className="page page--narrow">
      <PageHead eyebrow="Account" title="Settings" lede={role === 'admin' ? `${db.admin.name} · ${db.admin.title}` : 'Security and sign-in options for your resident account.'} />
      <div className="stack-lg">
        {role === 'admin' && (
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Profile photo</h2>
            </div>
            <div className="card-body row row-wrap" style={{ gap: 20 }}>
              <Avatar name={db.admin.name} size="xl" photo={db.admin.photo} />
              <div className="stack-sm">
                <label className="btn btn-secondary" style={{ position: 'relative', overflow: 'hidden' }}>
                  <Icon name="upload" /> Upload photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending} onChange={(e) => uploadPhoto(e.target.files?.[0])} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
                </label>
                <span className="field-hint">JPG, PNG or WEBP, up to 2 MB.</span>
              </div>
            </div>
          </section>
        )}

        <form className="card" onSubmit={changePw} noValidate>
          <div className="card-head">
            <div>
              <h2 className="card-title">Change password</h2>
              <p className="card-sub">You&apos;ll need your current password.</p>
            </div>
          </div>
          <div className="card-body form-grid">
            <Field label="Current password" error={errors.cur} className="span-2">
              {(p) => <PasswordInput {...p} name="current" autoComplete="current-password" value={cur} onChange={setCur} />}
            </Field>
            <Field label="New password" error={errors.pw} hint="At least 8 characters.">
              {(p) => <PasswordInput {...p} name="new" autoComplete="new-password" value={pw} onChange={setPw} />}
            </Field>
            <Field label="Confirm new password" error={errors.confirm}>
              {(p) => <PasswordInput {...p} name="confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} />}
            </Field>
          </div>
          <div className="card-foot" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving} aria-busy={saving}>
              {saving ? 'Updating…' : 'Update password'}
            </button>
          </div>
        </form>

        {role === 'admin' && (
          <section className="card">
            <Link href="/admin/dues" className="list-item">
              <span className="li-icon li-icon--brand">
                <Icon name="sliders" />
              </span>
              <span className="li-main">
                <strong>Monthly dues</strong>
                <small>Per-household rates and exemptions</small>
              </span>
              <Icon name="chevronRight" className="faint" />
            </Link>
          </section>
        )}

        <section className="card">
          <button type="button" className="list-item" onClick={() => void signOut()}>
            <span className="li-icon li-icon--bad">
              <Icon name="logout" />
            </span>
            <span className="li-main">
              <strong>Sign out</strong>
              <small>Ends this session on this device</small>
            </span>
          </button>
        </section>
      </div>
    </div>
  );
}
