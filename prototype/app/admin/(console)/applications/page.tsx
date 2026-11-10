'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { IdDocument } from '@/components/id-doc';
import { useToast } from '@/components/toast';
import { Avatar, CopyButton, Empty, Notice, PageHead } from '@/components/ui';
import { CUR, TODAY, diffDays } from '@/lib/dates';
import { addressOf, nextId, nextStamp } from '@/lib/domain';
import { fmtDate, fmtPeriodLong, plural } from '@/lib/format';
import { useStore } from '@/lib/store';

/** A06 — oldest-first verification queue with gated ID preview. */
export default function Applications() {
  const { db, update } = useStore();
  const toast = useToast();
  const params = useSearchParams();
  const queue = db.homeowners.filter((h) => h.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const [selId, setSelId] = useState<number | null>(Number(params.get('id')) || null);
  const [confirm, setConfirm] = useState(false);
  const sel = queue.find((h) => h.id === selId) ?? queue[0];

  if (!sel)
    return (
      <div className="page">
        <PageHead eyebrow="Households" title="Applications" />
        <section className="card">
          <Empty icon="userCheck" title="All caught up">
            No applications are waiting for verification.
          </Empty>
        </section>
      </div>
    );

  const sameAddress = db.homeowners.filter((h) => h.id !== sel.id && h.status !== 'pending' && !h.archived && h.street === sel.street && h.house === sel.house);

  return (
    <div className="page">
      <PageHead eyebrow="Households" title="Applications" lede={`${plural(queue.length, 'application')} waiting · oldest first. Verifying activates the account and starts billing this month.`} />
      <div className="master-detail">
        <section className="card md-list" aria-label="Waiting applications">
          {queue.map((h) => (
            <button key={h.id} type="button" className="md-item" aria-current={h.id === sel.id} onClick={() => setSelId(h.id)}>
              <Avatar name={h.name} />
              <span className="li-main">
                <strong>{h.name}</strong>
                <small>{addressOf(h)}</small>
                <small className="faint">
                  Waiting {plural(diffDays(h.createdAt, TODAY), 'day')} · {h.idBack ? 'Front + back ID' : 'Front ID only'}
                </small>
              </span>
            </button>
          ))}
        </section>

        <section className="card" aria-labelledby="app-name">
          <div className="card-head">
            <div className="row">
              <Avatar name={sel.name} size="lg" />
              <div>
                <h2 id="app-name" style={{ fontSize: 20 }}>
                  {sel.name}
                </h2>
                <p className="card-sub">
                  Applied {fmtDate(sel.createdAt)} · {plural(diffDays(sel.createdAt, TODAY), 'day')} ago
                </p>
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setConfirm(true)}>
              <Icon name="userCheck" /> Verify & accept
            </button>
          </div>
          <div className="card-body stack-lg">
            <dl className="dl">
              <dt>Address</dt>
              <dd>{addressOf(sel)}, Manuela 4B</dd>
              <dt>Username</dt>
              <dd>@{sel.username}</dd>
              <dt>Email</dt>
              <dd className="row" style={{ gap: 4 }}>
                {sel.email} <CopyButton text={sel.email} label="email" />
              </dd>
              <dt>Mobile</dt>
              <dd className="row num" style={{ gap: 4 }}>
                {sel.contact} <CopyButton text={sel.contact} label="mobile number" />
              </dd>
              <dt>Stated ownership</dt>
              <dd>{sel.ownership}</dd>
            </dl>
            {sameAddress.length ? (
              <Notice tone="warn">
                {addressOf(sel)} already has {sameAddress.map((h) => h.name).join(', ')} on the roster. Check whether this is a co-owner or tenant.
              </Notice>
            ) : (
              <Notice tone="plain" icon="pin">
                No other homeowner is registered at {addressOf(sel)}.
              </Notice>
            )}
            <div>
              <h3 className="field-label">Submitted ID</h3>
              <div className="grid-2 mt-8" style={{ gap: 12 }}>
                <IdDocument key={`${sel.id}-f`} name={sel.name} side="front" />
                <IdDocument key={`${sel.id}-b`} name={sel.name} side="back" missing={!sel.idBack} />
              </div>
            </div>
            <p className="small muted">Need a clearer ID or want to decline? Contact the applicant directly — a reject / re-upload step is an open HOA policy decision and isn&apos;t part of this prototype.</p>
          </div>
        </section>
      </div>
      {confirm && (
        <ConfirmDialog
          title={`Verify ${sel.name}?`}
          confirmLabel="Verify & accept"
          onClose={() => setConfirm(false)}
          body={
            <>
              <p>
                The account becomes <strong>active</strong> and dues start in <strong>{fmtPeriodLong(CUR)}</strong>. {sel.first.split(' ')[0]} gets an email confirmation.
              </p>
              <p className="small muted">Confirm the ID name matches the applicant and the address is in Manuela 4B.</p>
            </>
          }
          onConfirm={() => {
            update((d) => {
              const x = d.homeowners.find((y) => y.id === sel.id)!;
              x.status = 'active';
              x.duesStart = CUR;
              d.activity.push({ id: nextId(d.activity), homeownerId: x.id, type: 'approved', text: 'Application verified — account activated', actor: d.admin.name, at: nextStamp(d) });
            });
            toast(`${sel.name} verified and activated`, { action: { label: 'Open profile', href: `/admin/homeowners/${sel.id}` } });
            setSelId(null);
          }}
        />
      )}
    </div>
  );
}
