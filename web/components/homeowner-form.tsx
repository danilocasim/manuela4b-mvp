'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { saveHomeowner } from '@/lib/actions/admin';
import { useAction, useData } from '@/lib/data/provider';
import { CUR, addMonths } from '@/lib/dates';
import { DEFAULT_DUE } from '@/lib/domain';
import { fmtPeriodLong } from '@/lib/format';
import { STREETS, type Homeowner, type HomeownerStatus } from '@/lib/types';
import { Icon } from './icons';
import { Field, Notice, Segmented } from './ui';

/** A04 (create) and A05 (edit). Creating a record never creates a resident login. */
export function HomeownerForm({ existing }: { existing?: Homeowner }) {
  const { db } = useData();
  const { run, pending } = useAction();
  const router = useRouter();
  const [f, setF] = useState({
    name: existing?.name ?? '',
    street: existing?.street ?? '',
    house: existing?.house ?? '',
    contact: existing?.contact ?? '',
    email: existing?.email ?? '',
    due: String(existing?.monthlyDue ?? DEFAULT_DUE),
    status: (existing?.status === 'inactive' ? 'inactive' : 'active') as Exclude<HomeownerStatus, 'pending'>,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const reactivating = existing?.status === 'inactive' && f.status === 'active';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    const name = f.name.trim().replace(/\s+/g, ' ');
    if (name.split(' ').length < 2) err.name = 'Enter first and last name.';
    if (!f.street) err.street = 'Choose a street.';
    if (!/^\d{1,4}[A-Za-z]?$/.test(f.house.trim())) err.house = 'Enter the house number.';
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) err.email = 'Enter a valid email or leave it blank.';
    const due = Number(f.due);
    if (!Number.isFinite(due) || due < 0) err.due = 'Enter ₱0 or more.';
    const others = db.homeowners.filter((h) => h.id !== existing?.id);
    if (others.some((h) => h.name.toLowerCase() === name.toLowerCase() && h.street === f.street && h.house === f.house.trim())) err.name = 'A homeowner with this name already exists at this address.';
    if (f.email && others.some((h) => h.email.toLowerCase() === f.email.toLowerCase())) err.email = 'This email belongs to another homeowner.';
    setErrors(err);
    if (Object.keys(err).length) return;

    const saved = await run(
      async () => {
        const res = await saveHomeowner(existing?.id ?? null, { name, street: f.street, house: f.house, contact: f.contact, email: f.email, due: f.due, status: f.status });
        if (!res.ok && res.field) setErrors({ [res.field]: res.error });
        return res;
      },
      existing ? 'Changes saved' : `${name} added`,
    );
    if (saved) router.push(`/admin/homeowners/${saved.id}`);
  };

  return (
    <form className="card" onSubmit={submit} noValidate>
      <div className="card-body stack-lg">
        {!existing && (
          <Notice tone="info">
            This adds a homeowner <strong>record</strong> for billing and the directory. It doesn&apos;t create a portal login — residents apply online and you verify them under Applications.
          </Notice>
        )}
        {existing?.status === 'pending' && <Notice tone="warn">Pending applications are approved from the Applications queue, not here.</Notice>}
        <section className="stack">
          <h2>Identity & address</h2>
          <div className="form-grid">
            <Field label="Full name" error={errors.name} className="span-2">
              {(p) => <input {...p} className="input" autoComplete="off" value={f.name} onChange={(e) => set('name')(e.target.value)} />}
            </Field>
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
            <Field label="House number" error={errors.house} hint={f.street && f.house ? `Address: ${f.house} ${f.street} St., Manuela 4B` : undefined}>
              {(p) => <input {...p} className="input" inputMode="numeric" value={f.house} onChange={(e) => set('house')(e.target.value)} />}
            </Field>
          </div>
        </section>
        <section className="stack">
          <h2>Contact</h2>
          <div className="form-grid">
            <Field label="Mobile number" optional>
              {(p) => <input {...p} className="input" type="tel" value={f.contact} onChange={(e) => set('contact')(e.target.value)} />}
            </Field>
            <Field label="Email" optional error={errors.email} hint="Needed for reminders and receipts.">
              {(p) => <input {...p} className="input" type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} />}
            </Field>
          </div>
        </section>
        <section className="stack">
          <h2>Dues & status</h2>
          <div className="form-grid">
            <Field
              label="Monthly due"
              error={errors.due}
              hint={`Default is ₱${DEFAULT_DUE}. Use ₱0 only for approved exemptions.${existing?.duesStart && existing.duesStart <= CUR ? ` A change starts in ${fmtPeriodLong(addMonths(CUR, 1))}; earlier months keep their rate.` : ''}`}
            >
              {(p) => (
                <div className="input-wrap">
                  <span className="input-prefix">₱</span>
                  <input {...p} className="input num" inputMode="decimal" value={f.due} onChange={(e) => set('due')(e.target.value)} />
                </div>
              )}
            </Field>
            <div className="field">
              <span className="field-label">Status</span>
              <Segmented
                name="status"
                label="Status"
                full
                value={f.status}
                onChange={(v) => setF((s) => ({ ...s, status: v }))}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
              />
            </div>
          </div>
          {reactivating && (
            <Notice tone="warn">
              Reactivating restarts billing from <strong>{fmtPeriodLong(CUR)}</strong>. Earlier unpaid months stay on the ledger.
            </Notice>
          )}
        </section>
      </div>
      <div className="card-foot" style={{ justifyContent: 'flex-end' }}>
        <Link href={existing ? `/admin/homeowners/${existing.id}` : '/admin/homeowners'} className="btn btn-ghost">
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          <Icon name="check" /> {existing ? 'Save changes' : 'Add homeowner'}
        </button>
      </div>
    </form>
  );
}
