'use client';

import { useState, type FormEvent } from 'react';
import { Icon } from '@/components/icons';
import { ActionButton } from '@/components/progress';
import { useToast } from '@/components/toast';
import { Avatar, Field, PageHead, StatusPill } from '@/components/ui';
import { addressOf, me } from '@/lib/domain';
import { fmtDate, fmtRelative } from '@/lib/format';
import { saveHousehold as saveHouseholdAction, updateMyProfile, uploadAvatar } from '@/lib/actions/resident';
import { useAction, useData } from '@/lib/data/provider';
import { STREETS, type Ownership, type Person, type Street } from '@/lib/types';

/** C07–C09 — own details, photo, household & emergency info, community updates. */
export default function Profile() {
  const { db } = useData();
  const { run, pending } = useAction();
  const { run: runHousehold, pending: savingHousehold } = useAction();
  const { run: runPhoto, pending: uploadingPhoto } = useAction();
  const toast = useToast();
  const h = me(db);
  const [f, setF] = useState({ name: h.name, email: h.email, contact: h.contact, street: h.street as Street, house: h.house });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ownership, setOwnership] = useState<Ownership>(h.ownership);
  const [em, setEm] = useState(h.emergency);
  const [members, setMembers] = useState<Person[]>(h.household);
  const news = db.announcements.filter((a) => !a.archived).sort((a, b) => b.postedAt.localeCompare(a.postedAt));

  const saveDetails = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (f.name.trim().split(/\s+/).length < 2) err.name = 'Enter first and last name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) err.email = 'Enter a valid email.';
    if (!/^(09|\+639)\d{9}$/.test(f.contact.replace(/[\s-]/g, ''))) err.contact = 'Enter a PH mobile number.';
    if (!/^\d{1,4}[A-Za-z]?$/.test(f.house.trim())) err.house = 'Enter your house number.';
    setErrors(err);
    if (Object.keys(err).length) return;
    await run(
      async () => {
        const r = await updateMyProfile(f);
        if (!r.ok && r.field) setErrors({ [r.field]: r.error });
        return r;
      },
      (d) => (d.emailPending ? `Profile saved. We sent a confirmation link to ${f.email.trim()} — your email changes after you click it.` : 'Profile saved'),
    );
  };

  const saveHousehold = (e: FormEvent) => {
    e.preventDefault();
    void runHousehold(() => saveHouseholdAction(h.id, ownership, em, members.filter((m) => m.name.trim())), 'Household details saved');
  };

  const uploadPhoto = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast('Use a JPG, PNG or WEBP image.', { tone: 'bad' });
    if (file.size > 2 * 1024 * 1024) return toast('Photo must be 2 MB or smaller.', { tone: 'bad' });
    const form = new FormData();
    form.set('file', file);
    void runPhoto(() => uploadAvatar(form), 'Photo updated');
  };

  return (
    <div className="page">
      <PageHead eyebrow="Account" title="My profile" />
      <section className="card profile-head" style={{ gridTemplateColumns: 'auto 1fr' }}>
        <div className="stack-sm" style={{ alignItems: 'center' }}>
          <Avatar name={h.name} size="xl" photo={h.photo} />
          <label className="btn btn-ghost btn-sm" aria-busy={uploadingPhoto} style={{ position: 'relative' }}>
            <Icon name="camera" /> {uploadingPhoto ? 'Uploading photo…' : 'Change photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Change profile photo" disabled={uploadingPhoto} onChange={(e) => uploadPhoto(e.target.files?.[0])} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
          </label>
          <span className="sr-only" role="status">{uploadingPhoto ? 'Uploading photo…' : ''}</span>
        </div>
        <div>
          <div className="row row-wrap">
            <h1 style={{ fontSize: 24 }}>{h.name}</h1>
            <StatusPill kind="homeowner" value={h.status} />
          </div>
          <div className="profile-meta">
            <span>
              <Icon name="pin" /> {addressOf(h)}, Manuela 4B
            </span>
            <span>
              <Icon name="calendar" /> Member since {fmtDate(h.createdAt)}
            </span>
            <span>
              <Icon name="user" /> @{h.username}
            </span>
          </div>
        </div>
      </section>

      <div className="grid-2 mt-16" style={{ alignItems: 'start' }}>
        <div className="stack-lg">
          <form className="card" onSubmit={saveDetails} noValidate>
            <div className="card-head">
              <h2 className="card-title">Personal details</h2>
            </div>
            <div className="card-body form-grid">
              <Field label="Full name" error={errors.name} className="span-2">
                {(p) => <input {...p} className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
              </Field>
              <Field label="Email" error={errors.email}>
                {(p) => <input {...p} className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}
              </Field>
              <Field label="Mobile number" error={errors.contact}>
                {(p) => <input {...p} className="input" type="tel" autoComplete="tel" value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} />}
              </Field>
              <Field label="Street">
                {(p) => (
                  <select {...p} className="select" value={f.street} onChange={(e) => setF({ ...f, street: e.target.value as Street })}>
                    {STREETS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="House number" error={errors.house}>
                {(p) => <input {...p} className="input" value={f.house} onChange={(e) => setF({ ...f, house: e.target.value })} />}
              </Field>
            </div>
            <div className="card-foot" style={{ justifyContent: 'flex-end' }}>
              <ActionButton type="submit" className="btn btn-primary" pendingLabel={pending ? 'Saving your details…' : undefined}>
                Save details
              </ActionButton>
            </div>
          </form>

          <form className="card" onSubmit={saveHousehold} noValidate>
            <div className="card-head">
              <div>
                <h2 className="card-title">Household & emergency contact</h2>
                <p className="card-sub">Helps officers reach your family in an emergency.</p>
              </div>
            </div>
            <div className="card-body stack">
              <Field label="You are the">
                {(p) => (
                  <select {...p} className="select" value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
                    <option>Owner</option>
                    <option>Tenant</option>
                    <option>Caretaker</option>
                  </select>
                )}
              </Field>
              <div className="form-grid">
                <Field label="Emergency contact">{(p) => <input {...p} className="input" value={em.name} onChange={(e) => setEm({ ...em, name: e.target.value })} />}</Field>
                <Field label="Their mobile">{(p) => <input {...p} className="input" type="tel" value={em.phone} onChange={(e) => setEm({ ...em, phone: e.target.value })} />}</Field>
              </div>
              <fieldset className="fieldset stack-sm">
                <legend className="field-label">People living with you</legend>
                {members.map((m, i) => (
                  <div key={i} className="row">
                    <input className="input" aria-label={`Member ${i + 1} name`} value={m.name} onChange={(e) => setMembers(members.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                    <input className="input" aria-label={`Member ${i + 1} relationship`} style={{ maxWidth: 140 }} value={m.relation} onChange={(e) => setMembers(members.map((x, k) => (k === i ? { ...x, relation: e.target.value } : x)))} />
                    <button type="button" className="icon-btn" aria-label={`Remove ${m.name || 'member'}`} onClick={() => setMembers(members.filter((_, k) => k !== i))}>
                      <Icon name="x" />
                    </button>
                  </div>
                ))}
                <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMembers([...members, { name: '', relation: '' }])}>
                  <Icon name="plus" /> Add person
                </button>
              </fieldset>
            </div>
            <div className="card-foot" style={{ justifyContent: 'flex-end' }}>
              <ActionButton type="submit" className="btn btn-primary" pendingLabel={savingHousehold ? 'Saving household details…' : undefined}>
                Save household
              </ActionButton>
            </div>
          </form>
        </div>

        <section className="card" id="updates">
          <div className="card-head">
            <h2 className="card-title">Community updates</h2>
          </div>
          {news.map((a) => (
            <article key={a.id} className="ann">
              <h3>{a.title}</h3>
              <p>{a.body}</p>
              <small>
                {a.postedBy} · {fmtRelative(a.postedAt)}
              </small>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
