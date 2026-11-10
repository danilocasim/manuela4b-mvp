'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { usePayFlow } from '@/components/pay-flow';
import { ReceiptDialog } from '@/components/receipt';
import { LedgerLegend, MonthLedger } from '@/components/tiles';
import { useToast } from '@/components/toast';
import { Empty, MethodBadge, Notice, PageHead, Segmented, StatusPill } from '@/components/ui';
import { CUR } from '@/lib/dates';
import { dueFor, me, nextRate, standing, type Bill } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriod, fmtPeriodLong, peso, plural } from '@/lib/format';
import { setMyReceiptArchived } from '@/lib/actions/resident';
import { useAction, useData } from '@/lib/data/provider';

/** C10–C13 — standing, month ledger, pay one open month, own receipt archive. */
export default function ResidentDues() {
  const { db } = useData();
  const { run } = useAction();
  const toast = useToast();
  const params = useSearchParams();
  const pay = usePayFlow();
  const h = me(db);
  const s = useMemo(() => standing(db, h), [db, h]);
  const next = nextRate(h);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [receipt, setReceipt] = useState<number | null>(null);
  useEffect(() => {
    if (params.get('pay') === '1' && s.open.length) setPayFor(s.open[0].period);
    // Open once on arrival from the home page's "Pay" shortcut.
  }, []);

  const months = [...s.bills].reverse();
  const shownMonths = showAll ? months : months.slice(0, 12);
  const receipts = db.payments.filter((p) => p.homeownerId === h.id && p.status === 'paid' && (view === 'archived' ? p.residentArchived : !p.residentArchived)).sort((a, b) => (b.paidAt! + b.time).localeCompare(a.paidAt! + a.time));

  const toggleArchive = async (id: number, archived: boolean) => {
    if (!(await run(() => setMyReceiptArchived(id, !archived)))) return;
    toast(archived ? 'Receipt restored to your list' : 'Receipt archived — your balance is unchanged', { action: { label: 'Undo', onClick: () => void run(() => setMyReceiptArchived(id, archived)) } });
  };

  return (
    <div className="page">
      <PageHead
        eyebrow="Dues"
        title="Dues & receipts"
        lede={`${peso(dueFor(h, CUR))} per month, due every 10th${next ? ` (${peso(next.due)} from ${fmtPeriodLong(next.from)})` : ''}. Pay one month at a time with GCash or Maya.`}
        actions={
          s.open.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => setPayFor(s.open[0].period)}>
              <Icon name="wallet" /> Pay dues
            </button>
          )
        }
      />

      <section className="stat-grid">
        <div className={s.balance ? 'stat stat--alert' : 'stat'}>
          <div className="stat-label">Outstanding</div>
          <div className="stat-value">{peso(s.balance)}</div>
          <div className="stat-sub">{s.balance ? 'Includes this month' : 'All settled'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Unpaid months</div>
          <div className="stat-value">{s.open.length}</div>
          <div className="stat-sub">{s.open.map((b) => fmtPeriod(b.period)).join(', ') || '—'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Unpaid streak</div>
          <div className="stat-value">{plural(s.streak, 'month')}</div>
          <div className="stat-sub">in a row, up to now</div>
        </div>
        <div className="stat">
          <div className="stat-label">Months settled</div>
          <div className="stat-value">{s.paidPct}%</div>
          <div className="stat-sub">since {fmtPeriod(h.duesStart!)}</div>
        </div>
      </section>

      <section className="card mt-16">
        <div className="card-head">
          <h2 className="card-title">Your dues ledger</h2>
          <LedgerLegend />
        </div>
        <div className="card-body">
          <MonthLedger bills={s.bills} />
        </div>
      </section>

      <div className="grid-2 mt-16" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Month by month</h2>
            <span className="small muted">Future months can&apos;t be paid ahead</span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="t-num">Due</th>
                  <th className="t-num">Paid</th>
                  <th>Status</th>
                  <th className="t-actions">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownMonths.map((b) => (
                  <tr key={b.period}>
                    <td>{fmtPeriodLong(b.period)}</td>
                    <td className="t-num">{peso(b.due)}</td>
                    <td className="t-num">{b.paid ? peso(b.paid) : '—'}</td>
                    <td>
                      <StatusPill kind="bill" value={b.status} />
                    </td>
                    <td className="t-actions">{b.remaining > 0 && <PayButton bill={b} onPay={() => setPayFor(b.period)} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {months.length > 12 && (
            <div className="card-foot">
              <button type="button" className="link-btn" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show last 12 months' : `Show all ${months.length} months`}
              </button>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Receipts</h2>
            <Segmented
              name="rc-view"
              label="Receipts view"
              value={view}
              onChange={setView}
              options={[
                { value: 'active', label: 'Active' },
                { value: 'archived', label: 'Archived' },
              ]}
            />
          </div>
          {view === 'archived' && (
            <div style={{ padding: '12px 20px 0' }}>
              <Notice tone="plain">Archiving only tidies this list. Archived payments still count toward your balance.</Notice>
            </div>
          )}
          {receipts.length === 0 ? (
            <Empty icon="receipt" title={view === 'archived' ? 'No archived receipts' : 'No receipts yet'} />
          ) : (
            <ul className="list">
              {receipts.slice(0, 12).map((p) => (
                <li key={p.id} className="list-item">
                  <span className="li-main">
                    <strong>{fmtPeriodLong(p.period)}</strong>
                    <small>
                      {fmtDate(p.paidAt)} · {p.receipt} · <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} />
                    </small>
                  </span>
                  <span className="li-end num strong">{peso(p.amount)}</span>
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={`Receipt ${p.receipt}`} title="Receipt" onClick={() => setReceipt(p.id)}>
                    <Icon name="printer" />
                  </button>
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={`${view === 'archived' ? 'Restore' : 'Archive'} ${p.receipt}`} title={view === 'archived' ? 'Restore' : 'Archive'} onClick={() => toggleArchive(p.id, p.residentArchived)}>
                    <Icon name={view === 'archived' ? 'restore' : 'archive'} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {payFor && <PayDuesDialog open={s.open} initial={payFor} onClose={() => setPayFor(null)} onContinue={(period, amount, method) => (setPayFor(null), pay.start({ purpose: 'dues', homeownerId: h.id, period, amount, method }))} />}
      {pay.dialog}
      {receipt !== null && <ReceiptDialog source={{ kind: 'dues', id: receipt }} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function PayButton({ bill, onPay }: { bill: Bill; onPay: () => void }) {
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={onPay} aria-label={`Pay ${fmtPeriodLong(bill.period)}`}>
      Pay {peso(bill.remaining)}
    </button>
  );
}

function PayDuesDialog({ open, initial, onClose, onContinue }: { open: Bill[]; initial: string; onClose: () => void; onContinue: (period: string, amount: number, method: 'gcash' | 'maya') => void }) {
  const [period, setPeriod] = useState(initial);
  const [method, setMethod] = useState<'gcash' | 'maya'>('gcash');
  const bill = open.find((b) => b.period === period);
  return (
    <Dialog
      title="Pay monthly dues"
      description="Choose one month. The amount comes from your ledger."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!bill} onClick={() => bill && onContinue(bill.period, bill.remaining, method)}>
            Continue · {bill ? peso(bill.remaining) : ''}
          </button>
        </>
      }
    >
      <div className="stack">
        <fieldset className="fieldset">
          <legend className="field-label">Month</legend>
          <div className="facility-pick">
            {open.map((b, i) => (
              <label key={b.period} className="facility-opt">
                <input type="radio" name="pay-period" checked={period === b.period} onChange={() => setPeriod(b.period)} />
                <span className="li-main">
                  <strong>{fmtPeriodLong(b.period)}</strong>
                  <small>
                    {b.paid ? `${peso(b.paid)} already paid · ` : ''}
                    {i === 0 && open.length > 1 ? 'Oldest open month' : b.status === 'due' ? 'Due today' : 'Unpaid'}
                  </small>
                </span>
                <strong className="num">{peso(b.remaining)}</strong>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <span className="field-label">Pay with</span>
          <Segmented
            name="pay-method"
            label="Pay with"
            full
            value={method}
            onChange={setMethod}
            options={[
              { value: 'gcash', label: <span className="method method--gcash">GCash</span> },
              { value: 'maya', label: <span className="method method--maya">Maya</span> },
            ]}
          />
        </div>
        <p className="small muted row" style={{ alignItems: 'flex-start', gap: 8 }}>
          <Icon name="lock" className="faint" />
          <span>You&apos;ll confirm with an email code, then finish on PayMongo&apos;s secure page.</span>
        </p>
      </div>
    </Dialog>
  );
}
