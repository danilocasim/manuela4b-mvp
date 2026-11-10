'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { useToast } from '@/components/toast';
import { Avatar, Empty, PageHead, Segmented, StatusPill, paginate, Pager } from '@/components/ui';
import { setFeedbackArchived, updateFeedback } from '@/lib/actions/admin';
import { addressOf, homeowner } from '@/lib/domain';
import { fmtDate, fmtRelative, fmtStamp } from '@/lib/format';
import { useAction, useData } from '@/lib/data/provider';
import { STREETS, type Feedback, type FeedbackStatus, type FeedbackType } from '@/lib/types';

const TYPE_ICON: Record<FeedbackType, IconName> = { suggestion: 'bulb', concern: 'message', incident: 'alert' };
const TYPE_LABEL: Record<FeedbackType, string> = { suggestion: 'Suggestion', concern: 'Concern', incident: 'Incident report' };
const STATUS_ORDER: Record<FeedbackStatus, number> = { new: 0, in_review: 1, resolved: 2 };

/** A22 — inbox for suggestions, concerns and incident reports with one saved reply. */
export default function FeedbackInbox() {
  const { db } = useData();
  const params = useSearchParams();
  const [q, setQ] = useState('');
  const [street, setStreet] = useState('all');
  const [type, setType] = useState<FeedbackType | 'all'>('all');
  const [view, setView] = useState<'active' | 'archive'>('active');
  const [page, setPage] = useState(1);
  const [selId, setSelId] = useState<number | null>(Number(params.get('id')) || null);

  const rows = useMemo(
    () =>
      db.feedback
        .filter((f) => (view === 'archive' ? f.archived : !f.archived))
        .filter((f) => (type === 'all' || f.type === type) && (street === 'all' || homeowner(db, f.homeownerId)?.street === street))
        .filter((f) => !q || `${f.subject} ${f.message} ${f.ref} ${homeowner(db, f.homeownerId)?.name}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.createdAt.localeCompare(a.createdAt)),
    [db, view, type, street, q],
  );
  const pg = paginate(rows, page, 20);
  const sel = db.feedback.find((f) => f.id === selId) ?? pg.items[0];

  return (
    <div className="page">
      <PageHead eyebrow="Community" title="Feedback & incidents" lede="New items first. Each item has one saved reply that the resident sees." />
      <div className="master-detail master-detail--wide">
        <section className="card md-list" aria-label="Feedback inbox" style={{ maxHeight: 'none', position: 'static' }}>
          <div className="toolbar" style={{ padding: 12 }}>
            <div className="input-wrap" style={{ maxWidth: 'none' }}>
              <Icon name="search" />
              <input className="input" type="search" placeholder="Search subject, name or IR no." aria-label="Search feedback" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
            </div>
            <select className="select" aria-label="Type" value={type} onChange={(e) => (setType(e.target.value as FeedbackType | 'all'), setPage(1))} style={{ flex: 1 }}>
              <option value="all">All types</option>
              <option value="incident">Incident reports</option>
              <option value="concern">Concerns</option>
              <option value="suggestion">Suggestions</option>
            </select>
            <select className="select" aria-label="Street" value={street} onChange={(e) => (setStreet(e.target.value), setPage(1))} style={{ flex: 1 }}>
              <option value="all">All streets</option>
              {STREETS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <Segmented
              name="fb-view"
              label="View"
              full
              value={view}
              onChange={(v) => (setView(v), setPage(1), setSelId(null))}
              options={[
                { value: 'active', label: 'Inbox' },
                { value: 'archive', label: 'Archive' },
              ]}
            />
          </div>
          {pg.items.length === 0 ? (
            <Empty icon="inbox" title="Nothing here" />
          ) : (
            pg.items.map((f) => (
              <button key={f.id} type="button" className="md-item" aria-current={sel?.id === f.id} onClick={() => setSelId(f.id)}>
                <span className={`li-icon ${f.type === 'incident' ? 'li-icon--bad' : f.type === 'concern' ? 'li-icon--warn' : 'li-icon--info'}`}>
                  <Icon name={TYPE_ICON[f.type]} />
                </span>
                <span className="li-main">
                  <strong style={{ whiteSpace: 'normal' }}>{f.subject}</strong>
                  <small>
                    {homeowner(db, f.homeownerId)?.name} · {fmtRelative(f.createdAt)}
                  </small>
                  <span className="row mt-8" style={{ gap: 6 }}>
                    <StatusPill kind="feedback" value={f.status} />
                    {f.urgency === 'high' && <span className="tag tag--bad">High urgency</span>}
                  </span>
                </span>
              </button>
            ))
          )}
          <div className="card-foot">
            <Pager {...pg} onPage={setPage} noun="items" />
          </div>
        </section>
        {sel ? <Detail key={sel.id} f={sel} /> : <section className="card"><Empty icon="inbox" title="Select an item" /></section>}
      </div>
    </div>
  );
}

function Detail({ f }: { f: Feedback }) {
  const { db } = useData();
  const { run, pending } = useAction();
  const toast = useToast();
  const h = homeowner(db, f.homeownerId);
  const [status, setStatus] = useState<FeedbackStatus>(f.status);
  const [reply, setReply] = useState(f.reply);
  const dirty = status !== f.status || reply !== f.reply;
  const save = async () => {
    const replied = reply !== f.reply;
    const r = await run(() => updateFeedback(f.id, status, reply));
    if (!r) return;
    toast(replied ? (r.emailed ? `Reply saved — emailed to ${h?.email ?? 'the resident'}` : 'Reply saved — the resident is notified') : 'Status updated');
  };
  return (
    <section className="card" aria-labelledby="fb-subject">
      <div className="card-head" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="row row-wrap" style={{ gap: 6, marginBottom: 8 }}>
            <span className="tag">
              <Icon name={TYPE_ICON[f.type]} /> {TYPE_LABEL[f.type]}
            </span>
            <StatusPill kind="feedback" value={f.status} />
            {f.urgency && <StatusPill kind="urgency" value={f.urgency} />}
          </div>
          <h2 id="fb-subject" style={{ fontSize: 19 }}>
            {f.subject}
          </h2>
          <p className="card-sub">Submitted {fmtStamp(f.createdAt)}</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={pending}
          onClick={async () => {
            if (!(await run(() => setFeedbackArchived(f.id, !f.archived)))) return;
            toast(f.archived ? 'Restored to inbox' : 'Archived');
          }}
        >
          <Icon name={f.archived ? 'restore' : 'archive'} /> {f.archived ? 'Restore' : 'Archive'}
        </button>
      </div>
      <div className="card-body stack-lg">
        {h && (
          <Link href={`/admin/homeowners/${h.id}`} className="person">
            <Avatar name={h.name} />
            <span>
              <strong>{h.name}</strong>
              <small>
                {addressOf(h)} · {h.contact}
              </small>
            </span>
          </Link>
        )}
        {f.type === 'incident' && (
          <div className="notice notice--plain" style={{ display: 'block' }}>
            <dl className="dl">
              <dt>Reference</dt>
              <dd className="num strong">{f.ref}</dd>
              <dt>Category</dt>
              <dd>{f.category}</dd>
              <dt>Location</dt>
              <dd>{f.location}</dd>
              <dt>Happened on</dt>
              <dd>{fmtDate(f.incidentDate)}</dd>
              <dt>Urgency</dt>
              <dd>{f.urgency && <StatusPill kind="urgency" value={f.urgency} />}</dd>
            </dl>
          </div>
        )}
        <div className="message">{f.message}</div>
        {f.photos.length > 0 && (
          <div>
            <h3 className="field-label">Photos ({f.photos.length})</h3>
            <div className="photo-grid mt-8">
              {f.photos.map((p, i) => (
                <div key={i} className="photo">
                  {f.photoUrls[i] ? (
                    <img src={f.photoUrls[i]!} alt={`Photo ${i + 1}: ${p}`} />
                  ) : (
                    <span>
                      <Icon name="image" className="faint" />
                      {p}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="stack">
          <div className="field">
            <span className="field-label">Status</span>
            <Segmented
              name="fb-status"
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                { value: 'new', label: 'New' },
                { value: 'in_review', label: 'In review' },
                { value: 'resolved', label: 'Resolved' },
              ]}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="fb-reply">
              Reply to resident
            </label>
            <textarea id="fb-reply" className="textarea" maxLength={5000} rows={5} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Tell the resident what happens next." />
            <span className="field-hint">
              {reply.length}/5000 · one saved reply{f.repliedAt ? ` · last saved ${fmtRelative(f.repliedAt)}` : ''}
            </span>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" disabled={!dirty} onClick={() => (setStatus(f.status), setReply(f.reply))}>
              Discard
            </button>
            <button type="button" className="btn btn-primary" disabled={!dirty || pending} onClick={save}>
              <Icon name="check" /> Save
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
