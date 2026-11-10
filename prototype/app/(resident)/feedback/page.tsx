'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { useToast } from '@/components/toast';
import { Empty, Field, Notice, PageHead, Segmented, StatusPill, Tabs } from '@/components/ui';
import { TODAY } from '@/lib/dates';
import { me, nextId, nextStamp } from '@/lib/domain';
import { fmtDate, fmtRelative, fmtStamp } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { FeedbackType, Urgency } from '@/lib/types';

const TYPES: { value: FeedbackType; label: string; icon: IconName; hint: string }[] = [
  { value: 'suggestion', label: 'Suggestion', icon: 'bulb', hint: 'An idea to make the neighborhood better' },
  { value: 'concern', label: 'Concern', icon: 'message', hint: 'Something that bothers you and needs attention' },
  { value: 'incident', label: 'Incident report', icon: 'alert', hint: 'Something happened — damage, hazard, security' },
];
const CATEGORIES = ['Streetlight / electrical', 'Road / drainage', 'Water / plumbing', 'Trees / vegetation', 'Security', 'Animals', 'Noise', 'Garbage', 'Other'];
const MB = 1024 * 1024;

interface Photo {
  name: string;
  url: string;
}

/** C20 / C21 — suggestions, concerns and incident reports with photos; own history. */
export default function ResidentFeedback() {
  const { db, update } = useStore();
  const toast = useToast();
  const params = useSearchParams();
  const h = me(db);
  const focusId = Number(params.get('id')) || null;
  const typeParam = params.get('type');
  const [tab, setTab] = useState<'new' | 'mine'>(focusId && !typeParam ? 'mine' : 'new');
  const [type, setType] = useState<FeedbackType>(TYPES.find((t) => t.value === typeParam)?.value ?? 'concern');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('');
  const [incidentDate, setIncidentDate] = useState(TODAY);
  const [location, setLocation] = useState('');
  const [urgency, setUrgency] = useState<Urgency>('medium');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [openId, setOpenId] = useState<number | null>(focusId);

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const next = [...photos];
    for (const f of Array.from(files)) {
      if (next.length >= 5) {
        setPhotoError('Up to 5 photos per report.');
        break;
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
        setPhotoError(`${f.name}: use JPG, PNG or WEBP.`);
        continue;
      }
      if (f.size > 5 * MB) {
        setPhotoError(`${f.name} is larger than 5 MB.`);
        continue;
      }
      next.push({ name: f.name, url: URL.createObjectURL(f) });
    }
    setPhotos(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (subject.trim().length < 4) err.subject = 'Add a short subject.';
    if (message.trim().length < 10) err.message = 'Tell us a bit more (at least 10 characters).';
    if (type === 'incident') {
      if (!category) err.category = 'Choose a category.';
      if (!location.trim()) err.location = 'Where did it happen?';
      if (!incidentDate || incidentDate > TODAY) err.incidentDate = 'Date cannot be in the future.';
    }
    setErrors(err);
    if (Object.keys(err).length) return;
    const id = nextId(db.feedback);
    const incidents = db.feedback.filter((f) => f.ref).length;
    const ref = type === 'incident' ? `IR-2026-${String(incidents + 30).padStart(4, '0')}` : '';
    update((d) => {
      d.feedback.push({ id, homeownerId: h.id, type, subject: subject.trim(), message: message.trim(), status: 'new', reply: '', repliedAt: null, createdAt: nextStamp(d), photos: photos.map((p) => p.name), ref, category: type === 'incident' ? category : '', location: type === 'incident' ? location.trim() : '', incidentDate: type === 'incident' ? incidentDate : '', urgency: type === 'incident' ? urgency : null, archived: false, residentArchived: false });
    });
    toast(type === 'incident' ? `Report ${ref} sent to the HOA` : 'Sent to the HOA — thank you!');
    setSubject('');
    setMessage('');
    setCategory('');
    setLocation('');
    setPhotos([]);
    setPhotoError(null);
    setTab('mine');
    setView('active');
    setOpenId(id);
  };

  const mine = db.feedback.filter((f) => f.homeownerId === h.id && (view === 'archived' ? f.residentArchived : !f.residentArchived)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="page page--narrow">
      <PageHead eyebrow="Community" title="Feedback & reports" lede="Reach the HOA officers directly. You'll see their reply here." />
      <Tabs
        label="Feedback"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'new', label: 'New message' },
          { value: 'mine', label: 'My submissions', count: db.feedback.filter((f) => f.homeownerId === h.id && !f.residentArchived).length },
        ]}
      />
      {tab === 'new' ? (
        <form className="card" onSubmit={submit} noValidate>
          <div className="card-body stack-lg">
            <fieldset className="fieldset">
              <legend className="field-label">What is this about?</legend>
              <div className="facility-pick" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                {TYPES.map((t) => (
                  <label key={t.value} className="facility-opt">
                    <input type="radio" name="type" checked={type === t.value} onChange={() => setType(t.value)} />
                    <span className={`li-icon ${t.value === 'incident' ? 'li-icon--bad' : t.value === 'concern' ? 'li-icon--warn' : 'li-icon--info'}`}>
                      <Icon name={t.icon} />
                    </span>
                    <span>
                      <strong>{t.label}</strong>
                      <small>{t.hint}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {type === 'incident' && (
              <div className="form-grid">
                <Field label="Category" error={errors.category}>
                  {(p) => (
                    <select {...p} className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="">Choose…</option>
                      {CATEGORIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label="When did it happen?" error={errors.incidentDate}>
                  {(p) => <input {...p} className="input" type="date" max={TODAY} value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} />}
                </Field>
                <Field label="Location" error={errors.location} className="span-2" hint="Street, house number or landmark">
                  {(p) => <input {...p} className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={`e.g. In front of ${h.house} ${h.street} St.`} />}
                </Field>
                <div className="field span-2">
                  <span className="field-label">Urgency</span>
                  <Segmented
                    name="urgency"
                    label="Urgency"
                    value={urgency}
                    onChange={setUrgency}
                    options={[
                      { value: 'low', label: 'Low' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'high', label: 'High — safety risk' },
                    ]}
                  />
                </div>
              </div>
            )}
            <Field label="Subject" error={errors.subject}>
              {(p) => <input {...p} className="input" maxLength={120} value={subject} onChange={(e) => setSubject(e.target.value)} />}
            </Field>
            <Field label="Message" error={errors.message} hint={`${message.length}/2000`}>
              {(p) => <textarea {...p} className="textarea" maxLength={2000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />}
            </Field>
            {type === 'incident' && (
              <div className="field">
                <span className="field-label">
                  Photos <span className="opt">(optional · up to 5, 5 MB each)</span>
                </span>
                <div className="photo-grid">
                  {photos.map((p, i) => (
                    <div key={p.url} className="photo">
                      <img src={p.url} alt={`Photo ${i + 1}: ${p.name}`} />
                      <button type="button" className="icon-btn" aria-label={`Remove ${p.name}`} onClick={() => setPhotos(photos.filter((x) => x !== p))}>
                        <Icon name="x" />
                      </button>
                    </div>
                  ))}
                  {photos.length < 5 && (
                    <label className="photo dropzone" style={{ minHeight: 0, padding: 0, justifyContent: 'center' }}>
                      <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => (addPhotos(e.target.files), (e.target.value = ''))} aria-label="Add photos" />
                      <span className="stack-sm" style={{ alignItems: 'center', gap: 2 }}>
                        <Icon name="camera" />
                        Add photo
                      </span>
                    </label>
                  )}
                </div>
                {photoError && (
                  <span className="field-error">
                    <Icon name="alert" />
                    {photoError}
                  </span>
                )}
              </div>
            )}
            <p className="tiny muted">Only HOA officers see your submissions and photos.</p>
          </div>
          <div className="card-foot" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              <Icon name="send" /> Send to HOA
            </button>
          </div>
        </form>
      ) : (
        <section className="card">
          <div className="card-head">
            <Segmented
              name="mine-view"
              label="Show"
              value={view}
              onChange={setView}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'archived', label: 'Archived' },
              ]}
            />
          </div>
          {mine.length === 0 ? (
            <Empty icon="message" title={view === 'archived' ? 'Nothing archived' : 'No submissions yet'} action={view === 'active' && <button type="button" className="btn btn-secondary" onClick={() => setTab('new')}>Write to the HOA</button>} />
          ) : (
            <ul className="list">
              {mine.map((f) => {
                const open = openId === f.id;
                return (
                  <li key={f.id} style={{ borderBottom: '1px solid var(--line)' }}>
                    <button type="button" className="list-item" aria-expanded={open} onClick={() => setOpenId(open ? null : f.id)} style={{ borderBottom: 0 }}>
                      <span className={`li-icon ${f.type === 'incident' ? 'li-icon--bad' : f.type === 'concern' ? 'li-icon--warn' : 'li-icon--info'}`}>
                        <Icon name={TYPES.find((t) => t.value === f.type)!.icon} />
                      </span>
                      <span className="li-main">
                        <strong>{f.subject}</strong>
                        <small>
                          {f.ref ? `${f.ref} · ` : ''}
                          {fmtRelative(f.createdAt)}
                          {f.reply ? ' · HOA replied' : ''}
                        </small>
                      </span>
                      <StatusPill kind="feedback" value={f.status} />
                      <Icon name={open ? 'chevronDown' : 'chevronRight'} className="faint" />
                    </button>
                    {open && (
                      <div className="stack" style={{ padding: '0 20px 18px 68px' }}>
                        {f.type === 'incident' && (
                          <p className="small muted">
                            {f.category} · {f.location} · {fmtDate(f.incidentDate)} · {f.urgency} urgency{f.photos.length ? ` · ${f.photos.length} photo(s)` : ''}
                          </p>
                        )}
                        <div className="message small">{f.message}</div>
                        {f.reply ? (
                          <div className="reply">
                            <small>HOA reply · {fmtStamp(f.repliedAt!)}</small>
                            <p className="small">{f.reply}</p>
                          </div>
                        ) : (
                          <Notice tone="plain" icon="clock">
                            No reply yet. Officers usually respond within 2 days.
                          </Notice>
                        )}
                        <div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              update((d) => {
                                const x = d.feedback.find((y) => y.id === f.id)!;
                                x.residentArchived = !x.residentArchived;
                              });
                              toast(f.residentArchived ? 'Moved back to active' : 'Archived from your list');
                            }}
                          >
                            <Icon name={f.residentArchived ? 'restore' : 'archive'} /> {f.residentArchived ? 'Restore' : 'Archive'}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
