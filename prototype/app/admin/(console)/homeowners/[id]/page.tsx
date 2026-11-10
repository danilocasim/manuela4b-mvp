'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { EditPaymentDialog, RecordPaymentDialog, ReminderDialog } from '@/components/admin-dialogs';
import { ConfirmDialog, Dialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { IdDocument } from '@/components/id-doc';
import { ReceiptDialog } from '@/components/receipt';
import { LedgerLegend, MonthLedger } from '@/components/tiles';
import { useToast } from '@/components/toast';
import { Avatar, CopyButton, Crumbs, Empty, Field, Menu, MethodBadge, Notice, StatusPill } from '@/components/ui';
import { CUR } from '@/lib/dates';
import { addressOf, homeowner, nextId, nextStamp, randomRef, standing, timeline } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriod, fmtPeriodLong, fmtRelative, peso, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { ActivityType, Db, Homeowner, Ownership, Person } from '@/lib/types';

type Modal = { kind: 'record' } | { kind: 'remind' } | { kind: 'status' } | { kind: 'archive' } | { kind: 'reset' } | { kind: 'household' } | { kind: 'receipt'; id: number } | { kind: 'edit'; id: number } | null;

/** A07–A10 — one household at a glance: standing, money, people, documents, history. */
export default function HomeownerProfile() {
  const { id } = useParams<{ id: string }>();
  const { db, update } = useStore();
  const toast = useToast();
  const [modal, setModal] = useState<Modal>(null);
  const [tempPw, setTempPw] = useState<string | null>(null);
  const h = homeowner(db, Number(id));
  const s = useMemo(() => (h ? standing(db, h) : null), [db, h]);
  const pays = useMemo(() => (h ? db.payments.filter((p) => p.homeownerId === h.id).sort((a, b) => ((b.paidAt ?? '9') + b.time).localeCompare((a.paidAt ?? '9') + a.time)) : []), [db, h]);
  const tl = useMemo(() => (h ? timeline(db, h).slice(0, 6) : []), [db, h]);

  if (!h || !s)
    return (
      <div className="page">
        <Empty title="Homeowner not found" icon="search" action={<Link href="/admin/homeowners">Back to directory</Link>} />
      </div>
    );
  if (h.status === 'pending')
    return (
      <div className="page">
        <Empty title={`${h.name} is waiting for verification`} icon="userCheck" action={<Link className="btn btn-primary" href={`/admin/applications?id=${h.id}`}>Open application</Link>} />
      </div>
    );

  const log = (d: Db, type: ActivityType, text: string) => d.activity.push({ id: nextId(d.activity), homeownerId: h.id, type, text, actor: d.admin.name, at: nextStamp(d) });
  const statusTarget = h.status === 'active' ? 'inactive' : 'active';

  return (
    <div className="page">
      <Crumbs items={[{ label: 'Homeowners', href: '/admin/homeowners' }, { label: h.name }]} />
      <title>{`${h.name} · Manuela 4B`}</title>

      <section className="card profile-head" aria-labelledby="ho-name">
        <Avatar name={h.name} size="xl" photo={h.photo} />
        <div style={{ minWidth: 0 }}>
          <div className="row row-wrap">
            <h1 id="ho-name">{h.name}</h1>
            <StatusPill kind="homeowner" value={h.archived ? 'archived' : h.status} />
            <span className="tag">{h.ownership}</span>
            {!h.hasAccount && <span className="tag tag--info">No portal account</span>}
          </div>
          <div className="profile-meta">
            <span>
              <Icon name="pin" /> {addressOf(h)}
            </span>
            <span>
              <Icon name="calendar" /> Member since {fmtDate(h.createdAt)}
            </span>
            {h.hasAccount && (
              <span>
                <Icon name="user" /> @{h.username}
              </span>
            )}
            <span>
              <Icon name="receipt" /> {h.monthlyDue ? `${peso(h.monthlyDue)}/month from ${fmtPeriod(h.duesStart!)}` : 'Exempt from dues'}
            </span>
          </div>
          <div className="contact-chips">
            {h.contact && (
              <span className="contact-chip">
                <Icon name="phone" /> <span className="num">{h.contact}</span>
                <CopyButton text={h.contact} label="mobile number" />
              </span>
            )}
            {h.email && (
              <span className="contact-chip">
                <Icon name="mail" /> {h.email}
                <CopyButton text={h.email} label="email" />
              </span>
            )}
          </div>
        </div>
        <div className="page-actions" style={{ alignSelf: 'flex-start' }}>
          <button type="button" className="btn btn-primary" onClick={() => setModal({ kind: 'record' })} disabled={!s.open.length || h.archived}>
            <Icon name="receipt" /> Record payment
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setModal({ kind: 'remind' })} disabled={!h.email}>
            <Icon name="send" /> Remind
          </button>
          <Link href={`/admin/homeowners/${h.id}/edit`} className="btn btn-secondary">
            <Icon name="pencil" /> Edit
          </Link>
          <Menu label="More actions">
            {!h.archived && (
              <button type="button" className="menu-item" onClick={() => setModal({ kind: 'status' })}>
                <Icon name={h.status === 'active' ? 'pause' : 'play'} /> Set {statusTarget}
              </button>
            )}
            {h.hasAccount && (
              <button type="button" className="menu-item" onClick={() => setModal({ kind: 'reset' })}>
                <Icon name="key" /> Reset portal password
              </button>
            )}
            <Link href={`/admin/homeowners/${h.id}/activity`} className="menu-item">
              <Icon name="clock" /> Full activity history
            </Link>
            <div className="menu-sep" />
            <button type="button" className="menu-item menu-item--danger" onClick={() => setModal({ kind: 'archive' })}>
              <Icon name={h.archived ? 'restore' : 'archive'} /> {h.archived ? 'Restore record' : 'Archive record'}
            </button>
          </Menu>
        </div>
      </section>

      <section className="stat-grid mt-16" aria-label="Dues standing">
        <div className={s.balance ? 'stat stat--alert' : 'stat'}>
          <div className="stat-label">Balance</div>
          <div className="stat-value">{peso(s.balance)}</div>
          <div className="stat-sub">{s.open.length ? s.open.map((b) => fmtPeriod(b.period)).slice(0, 4).join(', ') + (s.open.length > 4 ? ` +${s.open.length - 4} more` : '') : 'Nothing open'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Unpaid streak</div>
          <div className="stat-value">{plural(s.streak, 'month')}</div>
          <div className="stat-sub">{s.streak ? 'Consecutive, up to this month' : 'Up to date'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Last payment</div>
          <div className="stat-value">{s.last ? peso(s.last.amount) : '—'}</div>
          <div className="stat-sub">{s.last ? `${fmtDate(s.last.paidAt)} · ${fmtPeriod(s.last.period)}` : 'No payments yet'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Months settled</div>
          <div className="stat-value">{s.paidPct}%</div>
          <div className="stat-sub">{plural(s.bills.length, 'month')} billed</div>
        </div>
      </section>

      <section className="card mt-16">
        <div className="card-head">
          <div>
            <h2 className="card-title">Dues ledger</h2>
            <p className="card-sub">Each tile is one billed month. Partial payments count toward the month they cover.</p>
          </div>
          <LedgerLegend />
        </div>
        <div className="card-body">{s.bills.length ? <MonthLedger bills={s.bills} /> : <p className="muted">Not billed yet.</p>}</div>
      </section>

      <div className="grid-2 mt-16">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Payments & receipts</h2>
            <span className="small muted">{plural(pays.length, 'record')}</span>
          </div>
          {pays.length === 0 ? (
            <Empty icon="receipt" title="No payments yet" />
          ) : (
            <ul className="list" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {pays.map((p) => (
                <li key={p.id} id={`payment-${p.id}`} className="list-item">
                  <span className={`li-icon ${p.status === 'paid' ? 'li-icon--brand' : 'li-icon--warn'}`}>
                    <Icon name={p.status === 'paid' ? 'receipt' : 'clock'} />
                  </span>
                  <span className="li-main">
                    <strong>
                      {fmtPeriodLong(p.period)} {p.archived && <span className="tag">archived</span>}
                    </strong>
                    <small>
                      {p.status === 'paid' ? `${fmtDate(p.paidAt)} · ${p.receipt}` : 'Checkout started, not confirmed'} · <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} />
                    </small>
                  </span>
                  <span className="li-end num strong">{peso(p.amount)}</span>
                  {p.status === 'paid' && (
                    <button type="button" className="icon-btn icon-btn-sm" aria-label={`Receipt ${p.receipt}`} title="Receipt" onClick={() => setModal({ kind: 'receipt', id: p.id })}>
                      <Icon name="printer" />
                    </button>
                  )}
                  {p.status === 'paid' && p.source === 'admin' && !p.archived && (
                    <button type="button" className="icon-btn icon-btn-sm" aria-label={`Edit ${p.receipt}`} title="Edit" onClick={() => setModal({ kind: 'edit', id: p.id })}>
                      <Icon name="pencil" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Recent activity</h2>
            <Link href={`/admin/homeowners/${h.id}/activity`} className="small">
              View all
            </Link>
          </div>
          <div className="card-body--tight">
            <ol className="timeline">
              {tl.map((t) => (
                <li key={t.id} className="tl-item">
                  <span className={`tl-icon tl-icon--${t.kind}`}>
                    <Icon name={t.icon as 'wallet'} />
                  </span>
                  <div className="tl-body">
                    <strong>{t.title}</strong>
                    <small>{[t.detail, t.actor].filter(Boolean).join(' · ')}</small>
                  </div>
                  <span className="tl-time">{fmtRelative(t.at)}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>

      <div className="grid-2 mt-16">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Household & emergency contact</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModal({ kind: 'household' })}>
              <Icon name="pencil" /> Edit
            </button>
          </div>
          <div className="card-body">
            <dl className="dl">
              <dt>Ownership</dt>
              <dd>{h.ownership}</dd>
              <dt>Emergency contact</dt>
              <dd>{h.emergency.name ? `${h.emergency.name} (${h.emergency.relation}) · ${h.emergency.phone}` : <span className="muted">Not provided</span>}</dd>
              <dt>Household members</dt>
              <dd>{h.household.length ? h.household.map((m) => `${m.name} (${m.relation})`).join(', ') : <span className="muted">None listed</span>}</dd>
            </dl>
          </div>
        </section>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">ID documents</h2>
            <span className="small muted">
              <Icon name="lock" className="faint" />
            </span>
          </div>
          <div className="card-body">
            {h.idFront ? (
              <div className="grid-2" style={{ gap: 12 }}>
                <IdDocument name={h.name} side="front" />
                <IdDocument name={h.name} side="back" missing={!h.idBack} />
              </div>
            ) : (
              <Notice tone="plain" icon="file">
                No ID on file — this record was created by an officer.
              </Notice>
            )}
          </div>
        </section>
      </div>

      {modal?.kind === 'record' && <RecordPaymentDialog homeownerId={h.id} onClose={() => setModal(null)} onRecorded={(pid) => setTimeout(() => setModal({ kind: 'receipt', id: pid }), 0)} />}
      {modal?.kind === 'remind' && <ReminderDialog homeownerId={h.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'receipt' && <ReceiptDialog source={{ kind: 'dues', id: modal.id }} onClose={() => setModal(null)} />}
      {modal?.kind === 'edit' && <EditPaymentDialog paymentId={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'household' && <HouseholdDialog h={h} onClose={() => setModal(null)} />}
      {modal?.kind === 'status' && (
        <ConfirmDialog
          title={`Set ${h.name} ${statusTarget}?`}
          confirmLabel={`Set ${statusTarget}`}
          tone={statusTarget === 'inactive' ? 'danger' : 'primary'}
          onClose={() => setModal(null)}
          body={
            statusTarget === 'inactive' ? (
              <p>The resident can no longer sign in, pay or book. Existing sessions end immediately. Their ledger is kept.</p>
            ) : (
              <p>
                The resident can sign in again. Billing restarts from <strong>{fmtPeriodLong(CUR)}</strong>.
              </p>
            )
          }
          onConfirm={() => {
            update((d) => {
              const x = d.homeowners.find((y) => y.id === h.id)!;
              x.status = statusTarget;
              if (statusTarget === 'active' && x.duesStart && x.duesStart < CUR) x.duesStart = CUR;
              log(d, 'status', `Status set to ${statusTarget}`);
            });
            toast(`${h.name} is now ${statusTarget}`);
          }}
        />
      )}
      {modal?.kind === 'archive' && (
        <ConfirmDialog
          title={h.archived ? `Restore ${h.name}?` : `Archive ${h.name}?`}
          confirmLabel={h.archived ? 'Restore' : 'Archive'}
          tone={h.archived ? 'primary' : 'danger'}
          onClose={() => setModal(null)}
          body={<p>{h.archived ? `The record returns to the directory as ${h.prevStatus ?? 'active'}.` : 'The record moves to the Archive and the account becomes inactive. Payments, bookings and feedback are kept.'}</p>}
          onConfirm={() => {
            update((d) => {
              const x = d.homeowners.find((y) => y.id === h.id)!;
              if (x.archived) {
                x.archived = false;
                x.status = x.prevStatus ?? 'active';
                x.prevStatus = null;
                log(d, 'restored', `Record restored as ${x.status}`);
              } else {
                x.prevStatus = x.status;
                x.status = 'inactive';
                x.archived = true;
                log(d, 'archived', 'Record archived — account set to inactive');
              }
            });
            toast(h.archived ? 'Record restored' : 'Record archived');
          }}
        />
      )}
      {modal?.kind === 'reset' && (
        <ConfirmDialog
          title="Reset portal password?"
          confirmLabel="Generate temporary password"
          onClose={() => setModal(null)}
          body={<p>{h.name}&apos;s current password stops working. You&apos;ll see a temporary password once — share it in person or by phone.</p>}
          onConfirm={() => {
            const pw = `M4B-${randomRef(db.clock + h.id * 97, 4)}-${randomRef(db.clock + h.id * 13 + 5, 4)}`;
            update((d) => log(d, 'password_reset', 'Portal password reset to a temporary password'));
            setTimeout(() => setTempPw(pw), 0);
          }}
        />
      )}
      {tempPw && (
        <Dialog
          title="Temporary password"
          size="sm"
          onClose={() => setTempPw(null)}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setTempPw(null)}>
              Done
            </button>
          }
        >
          <div className="stack">
            <div className="contact-chip" style={{ justifyContent: 'space-between', fontSize: 18, fontWeight: 650, letterSpacing: '.04em' }}>
              <span className="num">{tempPw}</span>
              <CopyButton text={tempPw} label="temporary password" />
            </div>
            <Notice tone="warn">This is shown only once. The resident should change it after signing in.</Notice>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** A08 — ownership, emergency contact, household members. */
function HouseholdDialog({ h, onClose }: { h: Homeowner; onClose: () => void }) {
  const { update } = useStore();
  const toast = useToast();
  const [ownership, setOwnership] = useState<Ownership>(h.ownership);
  const [em, setEm] = useState(h.emergency);
  const [members, setMembers] = useState<Person[]>(h.household.length ? h.household : [{ name: '', relation: '' }]);
  const save = () => {
    update((d) => {
      const x = d.homeowners.find((y) => y.id === h.id)!;
      x.ownership = ownership;
      x.emergency = em;
      x.household = members.filter((m) => m.name.trim());
      d.activity.push({ id: nextId(d.activity), homeownerId: h.id, type: 'profile', text: 'Updated household details', actor: d.admin.name, at: nextStamp(d) });
    });
    toast('Household details saved');
    onClose();
  };
  return (
    <Dialog
      title="Household details"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="Ownership">
          {(p) => (
            <select {...p} className="select" value={ownership} onChange={(e) => setOwnership(e.target.value as Ownership)}>
              <option>Owner</option>
              <option>Tenant</option>
              <option>Caretaker</option>
            </select>
          )}
        </Field>
        <fieldset className="fieldset stack-sm">
          <legend className="field-label">Emergency contact</legend>
          <div className="form-grid">
            <Field label="Name">{(p) => <input {...p} className="input" value={em.name} onChange={(e) => setEm({ ...em, name: e.target.value })} />}</Field>
            <Field label="Mobile number">{(p) => <input {...p} className="input" type="tel" value={em.phone} onChange={(e) => setEm({ ...em, phone: e.target.value })} />}</Field>
            <Field label="Relationship">{(p) => <input {...p} className="input" value={em.relation} onChange={(e) => setEm({ ...em, relation: e.target.value })} />}</Field>
          </div>
        </fieldset>
        <fieldset className="fieldset stack-sm">
          <legend className="field-label">Household members</legend>
          {members.map((m, i) => (
            <div key={i} className="row">
              <input className="input" aria-label={`Member ${i + 1} name`} placeholder="Name" value={m.name} onChange={(e) => setMembers(members.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
              <input className="input" aria-label={`Member ${i + 1} relationship`} placeholder="Relationship" style={{ maxWidth: 160 }} value={m.relation} onChange={(e) => setMembers(members.map((x, k) => (k === i ? { ...x, relation: e.target.value } : x)))} />
              <button type="button" className="icon-btn" aria-label={`Remove member ${i + 1}`} onClick={() => setMembers(members.filter((_, k) => k !== i))}>
                <Icon name="x" />
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMembers([...members, { name: '', relation: '' }])}>
            <Icon name="plus" /> Add member
          </button>
        </fieldset>
      </div>
    </Dialog>
  );
}
