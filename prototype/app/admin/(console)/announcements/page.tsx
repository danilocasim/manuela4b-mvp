'use client';

import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { useToast } from '@/components/toast';
import { Empty, Field, PageHead, Tabs } from '@/components/ui';
import { nextId, nextStamp } from '@/lib/domain';
import { fmtRelative, fmtStamp } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { Announcement } from '@/lib/types';

/** A21 — post immediately to residents; archive/restore. */
export default function Announcements() {
  const { db, update } = useStore();
  const toast = useToast();
  const params = useSearchParams();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({});
  const [view, setView] = useState<'live' | 'archived'>('live');
  const [confirm, setConfirm] = useState<Announcement | null>(null);
  const list = db.announcements.filter((a) => (view === 'archived' ? a.archived : !a.archived)).sort((a, b) => b.postedAt.localeCompare(a.postedAt));

  const publish = (e: FormEvent) => {
    e.preventDefault();
    const err: typeof errors = {};
    if (title.trim().length < 4) err.title = 'Add a short, specific title.';
    if (body.trim().length < 10) err.body = 'Write the message residents should read.';
    setErrors(err);
    if (err.title || err.body) return;
    update((d) => {
      d.announcements.push({ id: nextId(d.announcements), title: title.trim(), body: body.trim(), postedBy: d.admin.name, postedAt: nextStamp(d), archived: false });
    });
    setTitle('');
    setBody('');
    setView('live');
    toast('Published — residents see it on their home page and bell');
  };

  return (
    <div className="page">
      <PageHead eyebrow="Community" title="Announcements" lede="Posts go live immediately for every active resident." />
      <div className="split-5-7">
        <form className="card sticky-desktop" onSubmit={publish} noValidate>
          <div className="card-head">
            <h2 className="card-title">New announcement</h2>
          </div>
          <div className="card-body stack">
            <Field label="Title" error={errors.title}>
              {(p) => <input {...p} className="input" maxLength={120} autoFocus={params.get('compose') === '1'} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Water interruption on Saturday" />}
            </Field>
            <Field label="Message" error={errors.body} hint={`${body.length}/2000`}>
              {(p) => <textarea {...p} className="textarea" maxLength={2000} rows={6} value={body} onChange={(e) => setBody(e.target.value)} />}
            </Field>
            <details className="exact" style={{ marginTop: 0 }}>
              <summary>
                <Icon name="chevronRight" /> Preview as residents see it
              </summary>
              <div className="compose-preview mt-8">
                <p className="eyebrow">Announcement · just now</p>
                <h3>{title || 'Your title'}</h3>
                <p className="small mt-8" style={{ whiteSpace: 'pre-wrap' }}>
                  {body || 'Your message appears here.'}
                </p>
                <p className="tiny muted mt-8">Posted by {db.admin.name}</p>
              </div>
            </details>
          </div>
          <div className="card-foot" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              <Icon name="send" /> Publish now
            </button>
          </div>
        </form>

        <section className="card">
          <div className="card-head" style={{ paddingBottom: 0, borderBottom: 0 }}>
            <Tabs
              label="Announcement lists"
              value={view}
              onChange={setView}
              items={[
                { value: 'live', label: 'Published', count: db.announcements.filter((a) => !a.archived).length },
                { value: 'archived', label: 'Archived', count: db.announcements.filter((a) => a.archived).length },
              ]}
            />
          </div>
          {list.length === 0 ? (
            <Empty icon="megaphone" title={view === 'live' ? 'Nothing published' : 'No archived posts'} />
          ) : (
            list.map((a) => (
              <article key={a.id} className="ann">
                <div className="row row-between" style={{ alignItems: 'flex-start' }}>
                  <div className="grow">
                    <h3>{a.title}</h3>
                    <small title={fmtStamp(a.postedAt)}>
                      {a.postedBy} · {fmtRelative(a.postedAt)}
                    </small>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(a)}>
                    <Icon name={a.archived ? 'restore' : 'archive'} /> {a.archived ? 'Restore' : 'Archive'}
                  </button>
                </div>
                <p className="mt-8">{a.body}</p>
              </article>
            ))
          )}
        </section>
      </div>
      {confirm && (
        <ConfirmDialog
          title={confirm.archived ? 'Restore announcement?' : 'Archive announcement?'}
          confirmLabel={confirm.archived ? 'Restore' : 'Archive'}
          onClose={() => setConfirm(null)}
          body={<p>{confirm.archived ? 'Residents will see it again.' : 'Residents will no longer see it on their home page or bell.'}</p>}
          onConfirm={() => {
            update((d) => {
              const x = d.announcements.find((y) => y.id === confirm.id)!;
              x.archived = !x.archived;
            });
            toast(confirm.archived ? 'Restored' : 'Archived');
          }}
        />
      )}
    </div>
  );
}
