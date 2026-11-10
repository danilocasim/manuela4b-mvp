'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { CUR, TODAY } from '@/lib/dates';
import { DEFAULT_DUE, nextId, nextStamp } from '@/lib/domain';
import { fmtPeriodLong } from '@/lib/format';
import { useStore } from '@/lib/store';
import { STREETS, type Homeowner, type HomeownerStatus } from '@/lib/types';
import { Icon } from './icons';
import { useToast } from './toast';
import { Field, Notice, Segmented } from './ui';

/** A04 (create) and A05 (edit). Creating a record never creates a resident login. */
export function HomeownerForm({ existing }: { existing?: Homeowner }) {
  const { db, update } = useStore();
  const router = useRouter();
  const toast = useToast();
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

  const submit = (e: FormEvent) => {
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

    const [first, ...rest] = name.split(' ');
    const id = existing?.id ?? nextId(db.homeowners);
    update((d) => {
      const at = nextStamp(d);
      if (existing) {
        const h = d.homeowners.find((x) => x.id === existing.id)!;
        const changed: string[] = [];
        if (h.name !== name) changed.push('name');
        if (h.street !== f.street || h.house !== f.house.trim()) changed.push('address');
        if (h.contact !== f.contact) changed.push('contact');
        if (h.email !== f.email) changed.push('email');
        if (h.monthlyDue !== due) changed.push(`monthly due ₱${h.monthlyDue} → ₱${due}`);
        if (h.status !== f.status) changed.push(`status ${h.status} → ${f.status}`);
        Object.assign(h, { name, first: rest.length > 1 ? `${first} ${rest.slice(0, -1).join(' ')}` : first, last: rest.at(-1) ?? '', street: f.street, house: f.house.trim(), contact: f.contact, email: f.email, monthlyDue: due, status: f.status });
        if (reactivating) h.duesStart = h.duesStart && h.duesStart > CUR ? h.duesStart : CUR;
        d.activity.push({ id: nextId(d.activity), homeownerId: h.id, type: 'profile', text: changed.length ? `Updated ${changed.join(', ')}` : 'Saved without changes', actor: d.admin.name, at });
      } else {
        d.homeowners.push({
          id,
          first: rest.length > 1 ? `${first} ${rest.slice(0, -1).join(' ')}` : first,
          last: rest.at(-1) ?? '',
          name,
          street: f.street as Homeowner['street'],
          house: f.house.trim(),
          username: '',
          email: f.email,
          contact: f.contact,
          monthlyDue: due,
          status: f.status,
          archived: false,
          prevStatus: null,
          duesStart: CUR,
          createdAt: TODAY,
          ownership: 'Owner',
          emergency: { name: '', phone: '', relation: '' },
          household: [],
          hasAccount: false,
          idFront: false,
          idBack: false,
          photo: null,
        });
        d.activity.push({ id: nextId(d.activity), homeownerId: id, type: 'created', text: 'Homeowner record created', actor: d.admin.name, at });
      }
    });
    toast(existing ? 'Changes saved' : `${name} added`);
    router.push(`/admin/homeowners/${id}`);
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
            <Field label="Monthly due" error={errors.due} hint={`Default is ₱${DEFAULT_DUE}. Use ₱0 only for approved exemptions.`}>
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
        <button type="submit" className="btn btn-primary">
          <Icon name="check" /> {existing ? 'Save changes' : 'Add homeowner'}
        </button>
      </div>
    </form>
  );
}
