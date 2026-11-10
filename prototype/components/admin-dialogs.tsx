'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { CUR, TODAY, monthsBetween } from '@/lib/dates';
import { addressOf, homeowner, nextAdmReceipt, nextId, nextStamp, standing } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriod, fmtPeriodLong, peso, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import { STREETS, type Method } from '@/lib/types';
import { Dialog } from './dialog';
import { Icon } from './icons';
import { Field, Notice, Segmented } from './ui';
import { useToast } from './toast';

/** A13 — record a wallet payment that was already completed outside the portal. */
export function RecordPaymentDialog({ homeownerId, onClose, onRecorded }: { homeownerId?: number; onClose: () => void; onRecorded?: (paymentId: number) => void }) {
  const { db, update } = useStore();
  const toast = useToast();
  const candidates = useMemo(
    () =>
      db.homeowners
        .filter((h) => h.status === 'active' && !h.archived && h.monthlyDue > 0)
        .map((h) => ({ h, s: standing(db, h) }))
        .sort((a, b) => a.h.name.localeCompare(b.h.name)),
    [db],
  );
  const [hid, setHid] = useState<number | ''>(homeownerId ?? '');
  const sel = candidates.find((c) => c.h.id === hid);
  const open = sel ? sel.s.open : [];
  const [period, setPeriod] = useState<string>(open[0]?.period ?? '');
  const [date, setDate] = useState(TODAY);
  const [method, setMethod] = useState<'gcash' | 'maya'>('gcash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bill = open.find((b) => b.period === period);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!sel) err.hid = 'Choose a homeowner.';
    if (!bill) err.period = 'Choose the month this payment covers.';
    if (!date || date > TODAY) err.date = 'Paid date cannot be in the future.';
    if (reference.trim().length < 6) err.reference = 'Enter the wallet transaction reference from the receipt.';
    setErrors(err);
    if (Object.keys(err).length || !sel || !bill) return;
    const id = nextId(db.payments);
    update((d) => {
      // Re-check inside the write: the month may have been settled meanwhile.
      const h = d.homeowners.find((x) => x.id === sel.h.id)!;
      const still = standing(d, h).open.find((b) => b.period === period);
      if (!still) return;
      d.payments.push({
        id,
        receipt: nextAdmReceipt(d, date.slice(0, 4)),
        homeownerId: h.id,
        period,
        amount: still.remaining,
        method,
        paidAt: date,
        time: '10:00',
        source: 'admin',
        reference: reference.trim(),
        collector: d.admin.name,
        notes: notes.trim(),
        status: 'paid',
        archived: false,
        residentArchived: false,
      });
      d.activity.push({ id: nextId(d.activity), homeownerId: h.id, type: 'payment_recorded', text: `Recorded ${METHOD_LABEL[method]} payment for ${fmtPeriodLong(period)}`, actor: d.admin.name, at: nextStamp(d) });
    });
    toast(`Payment recorded for ${sel.h.name} — ${fmtPeriod(period)}`);
    onRecorded?.(id);
    onClose();
  };

  return (
    <Dialog
      title="Record a payment"
      description="For GCash or Maya payments already completed outside the portal. Nothing is charged here."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="record-pay" className="btn btn-primary" disabled={!sel || !open.length}>
            <Icon name="receipt" /> Record {bill ? peso(bill.remaining) : 'payment'}
          </button>
        </>
      }
    >
      <form id="record-pay" className="stack" onSubmit={submit} noValidate>
        {homeownerId === undefined ? (
          <Field label="Homeowner" error={errors.hid}>
            {(p) => (
              <select
                {...p}
                className="select"
                value={hid}
                onChange={(e) => {
                  const v = Number(e.target.value) || '';
                  setHid(v);
                  const c = candidates.find((x) => x.h.id === v);
                  setPeriod(c?.s.open[0]?.period ?? '');
                }}
              >
                <option value="">Choose homeowner…</option>
                {STREETS.map((st) => (
                  <optgroup key={st} label={st}>
                    {candidates
                      .filter((c) => c.h.street === st)
                      .map((c) => (
                        <option key={c.h.id} value={c.h.id}>
                          {c.h.name} · {c.h.house} {st}
                          {c.s.balance ? ` · ${peso(c.s.balance)} open` : ' · paid up'}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            )}
          </Field>
        ) : (
          sel && (
            <Notice tone="plain" icon="user">
              <strong>{sel.h.name}</strong> · {addressOf(sel.h)} · {sel.s.balance ? `${peso(sel.s.balance)} open across ${plural(open.length, 'month')}` : 'paid up'}
            </Notice>
          )
        )}
        {sel && !open.length && <Notice tone="ok">This household has no unpaid months. Advance payments aren&apos;t accepted.</Notice>}
        {open.length > 0 && (
          <fieldset className="fieldset">
            <legend className="field-label">Month covered</legend>
            <div className="facility-pick" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
              {open.map((b) => (
                <label key={b.period} className="facility-opt">
                  <input type="radio" name="period" value={b.period} checked={period === b.period} onChange={() => setPeriod(b.period)} />
                  <span>
                    <strong>{fmtPeriod(b.period)}</strong>
                    <small>
                      {peso(b.remaining)}
                      {b.paid > 0 ? ` of ${peso(b.due)} open` : ' open'}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {errors.period && (
              <span className="field-error mt-8">
                <Icon name="alert" />
                {errors.period}
              </span>
            )}
          </fieldset>
        )}
        <div className="form-grid">
          <Field label="Date paid" error={errors.date}>
            {(p) => <input {...p} className="input" type="date" max={TODAY} value={date} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          <div className="field">
            <span className="field-label">Wallet</span>
            <Segmented
              name="method"
              label="Wallet"
              full
              value={method}
              onChange={setMethod}
              options={[
                { value: 'gcash', label: 'GCash' },
                { value: 'maya', label: 'Maya' },
              ]}
            />
          </div>
        </div>
        <Field label="Wallet transaction reference" error={errors.reference} hint="Copy it from the resident's GCash or Maya receipt.">
          {(p) => <input {...p} className="input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={method === 'gcash' ? '7012 334 992101' : 'MY8K2P4Q9RTA'} />}
        </Field>
        <Field label="Notes" optional>
          {(p) => <input {...p} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        <p className="tiny muted">Amount is fixed to what is still open for the chosen month. One month per receipt.</p>
      </form>
    </Dialog>
  );
}

/** A14 — correct a manually recorded receipt; PayMongo receipts stay locked. */
export function EditPaymentDialog({ paymentId, onClose }: { paymentId: number; onClose: () => void }) {
  const { db, update } = useStore();
  const toast = useToast();
  const p = db.payments.find((x) => x.id === paymentId)!;
  const h = homeowner(db, p.homeownerId)!;
  const [period, setPeriod] = useState(p.period);
  const [date, setDate] = useState(p.paidAt ?? TODAY);
  const [amount, setAmount] = useState(String(p.amount));
  const [method, setMethod] = useState<Method>(p.method);
  const [notes, setNotes] = useState(p.notes);
  const [error, setError] = useState<string | null>(null);
  const locked = p.receipt.startsWith('PM-') ? 'PayMongo receipts are verified with the provider and can’t be edited.' : p.archived ? 'Archived receipts can’t be edited. Restore it first.' : null;
  const months = h.duesStart ? monthsBetween(h.duesStart, CUR) : [p.period];
  const amt = Number(amount);
  const changes = [
    period !== p.period && `Month: ${fmtPeriod(p.period)} → ${fmtPeriod(period)}`,
    date !== p.paidAt && `Date: ${fmtDate(p.paidAt)} → ${fmtDate(date)}`,
    amt !== p.amount && Number.isFinite(amt) && `Amount: ${peso(p.amount)} → ${peso(amt)}`,
    method !== p.method && `Method: ${METHOD_LABEL[p.method]} → ${METHOD_LABEL[method]}`,
    notes !== p.notes && 'Notes updated',
  ].filter(Boolean) as string[];

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(amt) || amt < 0.01 || amt > 100000) return setError('Amount must be between ₱0.01 and ₱100,000.');
    if (!date || date > TODAY) return setError('Paid date cannot be in the future.');
    if (db.payments.some((x) => x.id !== p.id && x.homeownerId === p.homeownerId && x.period === period && x.status === 'paid' && !x.archived && x.amount >= h.monthlyDue))
      return setError(`${fmtPeriod(period)} already has a full receipt for this household.`);
    if (!changes.length) return onClose();
    update((d) => {
      const x = d.payments.find((y) => y.id === p.id)!;
      Object.assign(x, { period, paidAt: date, amount: amt, method, notes });
      d.activity.push({ id: nextId(d.activity), homeownerId: p.homeownerId, type: 'payment_edited', text: `Edited ${p.receipt}: ${changes.join('; ')}`, actor: d.admin.name, at: nextStamp(d) });
    });
    toast(`${p.receipt} updated`);
    onClose();
  };

  return (
    <Dialog
      title={`Edit ${p.receipt}`}
      description={`${h.name} · ${addressOf(h)}`}
      onClose={onClose}
      footer={
        locked ? (
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" form="edit-pay" className="btn btn-primary" disabled={!changes.length}>
              Save {changes.length ? `${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : ''}
            </button>
          </>
        )
      }
    >
      {locked ? (
        <Notice tone="info" icon="lock">
          {locked}
        </Notice>
      ) : (
        <form id="edit-pay" className="stack" onSubmit={save} noValidate>
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="form-grid">
            <Field label="Month covered">
              {(f) => (
                <select {...f} className="select" value={period} onChange={(e) => setPeriod(e.target.value)}>
                  {months.map((m) => (
                    <option key={m} value={m}>
                      {fmtPeriodLong(m)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Date paid">{(f) => <input {...f} className="input" type="date" max={TODAY} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
            <Field label="Amount">
              {(f) => (
                <div className="input-wrap">
                  <span className="input-prefix">₱</span>
                  <input {...f} className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
              )}
            </Field>
            <Field label="Method" hint={p.method === 'cash' || p.method === 'other' ? 'Legacy method kept for this old record only.' : undefined}>
              {(f) => (
                <select {...f} className="select" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                  <option value="gcash">GCash</option>
                  <option value="maya">Maya</option>
                  {(p.method === 'cash' || p.method === 'other') && <option value={p.method}>{METHOD_LABEL[p.method]}</option>}
                </select>
              )}
            </Field>
            <Field label="Notes" optional className="span-2">
              {(f) => <input {...f} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />}
            </Field>
          </div>
          {changes.length > 0 && (
            <Notice tone="warn" icon="pencil">
              <strong>Will be logged:</strong> {changes.join(' · ')}
            </Notice>
          )}
          <p className="tiny muted">Corrections only — this is not a refund or void.</p>
        </form>
      )}
    </Dialog>
  );
}

/** A16 — manual email reminder. Nothing is scheduled automatically. */
export function ReminderDialog({ homeownerId, onClose }: { homeownerId: number; onClose: () => void }) {
  const { db, update } = useStore();
  const toast = useToast();
  const h = homeowner(db, homeownerId)!;
  const s = standing(db, h);
  const pendingRow = db.payments.find((p) => p.homeownerId === h.id && p.status === 'pending');
  const subject = s.open.length ? `Manuela 4B dues reminder — ${plural(s.open.length, 'unpaid month')}` : 'Manuela 4B — please confirm your payment';
  const send = () => {
    update((d) => {
      d.activity.push({ id: nextId(d.activity), homeownerId: h.id, type: 'reminder', text: s.open.length ? `Email reminder sent for ${plural(s.open.length, 'unpaid month')} (${peso(s.balance)})` : 'Email reminder sent for unconfirmed payment', actor: d.admin.name, at: nextStamp(d) });
    });
    toast(`Reminder sent to ${h.email}`);
    onClose();
  };
  return (
    <Dialog
      title="Send dues reminder"
      description="One email, sent now. Automatic reminders aren't scheduled."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={send} disabled={!s.open.length && !pendingRow}>
            <Icon name="send" /> Send email
          </button>
        </>
      }
    >
      <div className="stack">
        <dl className="dl">
          <dt>To</dt>
          <dd>
            {h.name} &lt;{h.email}&gt;
          </dd>
          <dt>Subject</dt>
          <dd>{subject}</dd>
        </dl>
        <div className="message small">
          {`Hi ${h.first.split(' ')[0]},\n\n`}
          {s.open.length
            ? `Our records show these unpaid dues for ${addressOf(h)}:\n\n${s.open.map((b) => `• ${fmtPeriodLong(b.period)} — ${peso(b.remaining)}`).join('\n')}\n\nTotal: ${peso(s.balance)}\n\nYou can pay with GCash or Maya in the resident portal under Dues.`
            : `We haven't received confirmation for your ${pendingRow ? fmtPeriodLong(pendingRow.period) : ''} payment. If you completed it, reply with your wallet reference.`}
          {'\n\nThank you,\nManuela 4B HOA'}
        </div>
        {!s.open.length && !pendingRow && <Notice tone="ok">This household is paid up — nothing to remind.</Notice>}
      </div>
    </Dialog>
  );
}
