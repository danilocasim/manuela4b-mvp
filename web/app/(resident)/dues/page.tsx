'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { usePayFlow } from '@/components/pay-flow';
import { ActionButton } from '@/components/progress';
import { ReceiptDialog } from '@/components/receipt';
import { LedgerLegend, MonthLedger } from '@/components/tiles';
import { useToast } from '@/components/toast';
import { Empty, MethodBadge, Notice, PageHead, Pill, Segmented, StatusPill } from '@/components/ui';
import { CUR, TODAY } from '@/lib/dates';
import { dueDateOf, dueFor, me, nextRate, standing, type Bill } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriodLong, peso } from '@/lib/format';
import { setMyReceiptArchived } from '@/lib/actions/resident';
import { useAction, useData } from '@/lib/data/provider';

/** C10–C13 — standing, month ledger, pay one open month, own receipt archive. */
export default function ResidentDues() {
  const { db } = useData();
  const { run, pending: savingReceipt } = useAction();
  const toast = useToast();
  const params = useSearchParams();
  const pay = usePayFlow();
  const h = me(db);
  const s = useMemo(() => standing(db, h), [db, h]);
  const next = nextRate(h);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showAllReceipts, setShowAllReceipts] = useState(false);
  const [checkoutPeriod, setCheckoutPeriod] = useState<string | null>(null);
  const [receiptBeingMoved, setReceiptBeingMoved] = useState<number | null>(null);
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [receipt, setReceipt] = useState<number | null>(null);
  useEffect(() => {
    if (params.get('pay') === '1' && s.open.length) setPayFor(s.open[0].period);
    // Open once on arrival from the home page's "Pay" shortcut.
  }, []);

  const months = [...s.bills].reverse();
  const shownMonths = showAll ? months : months.slice(0, 12);
  const overdue = s.open.filter((bill) => dueDateOf(bill.period) < TODAY).length;
  const receipts = db.payments.filter((p) => p.homeownerId === h.id && p.status === 'paid' && (view === 'archived' ? p.residentArchived : !p.residentArchived)).sort((a, b) => (b.paidAt! + b.time).localeCompare(a.paidAt! + a.time));

  const toggleArchive = async (id: number, archived: boolean) => {
    if (savingReceipt) return;
    setReceiptBeingMoved(id);
    const saved = await run(() => setMyReceiptArchived(id, !archived));
    setReceiptBeingMoved(null);
    if (!saved) return;
    toast(archived ? 'Receipt restored to your list' : 'Receipt archived — your balance is unchanged', { action: { label: 'Undo', onClick: () => void run(() => setMyReceiptArchived(id, archived)) } });
  };

  return (
    <div className="page">
      <PageHead
        eyebrow="Dues"
        title="Dues & receipts"
        lede={`${peso(dueFor(h, CUR))} per month, due on the 10th${next ? ` (${peso(next.due)} from ${fmtPeriodLong(next.from)})` : ''}. Pay one month at a time with GCash or Maya.`}
        actions={
          <>
            <a className="btn btn-secondary dues-action" href="#receipts">Go to receipts</a>
            {s.open.length > 0 && (
              <button type="button" className="btn btn-primary dues-action" disabled={pay.busy} onClick={() => setPayFor(s.open[0].period)}>
                <Icon name="wallet" /> Pay dues
              </button>
            )}
          </>
        }
      />

      <section className="stat-grid">
        <div className={s.balance ? 'stat stat--alert' : 'stat'}>
          <div className="stat-label">Total left to pay</div>
          <div className="stat-value">{peso(s.balance)}</div>
          <div className="stat-sub">{s.balance ? 'Across all months shown below' : 'Nothing to pay'}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Past-due months</div>
          <div className="stat-value">{overdue}</div>
          <div className="stat-sub">Still have a balance after the due date</div>
        </div>
        <div className="stat">
          <div className="stat-label">Months with a balance</div>
          <div className="stat-value">{s.open.length}</div>
          <div className="stat-sub">Includes dues that aren&apos;t late yet</div>
        </div>
        <div className="stat">
          <div className="stat-label">Dues settled</div>
          <div className="stat-value">{s.paidPct}%</div>
          <div className="stat-sub">{h.duesStart ? `Since ${fmtPeriodLong(h.duesStart)}` : 'No dues billed yet'}</div>
        </div>
      </section>

      <div className="grid-2 mt-16" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Monthly dues</h2>
          </div>
          <ul className="list">
            {shownMonths.map((b) => {
              const pastDue = b.remaining > 0 && dueDateOf(b.period) < TODAY;
              return (
                <li key={b.period} className="list-item dues-history-item dues-month-item">
                  <span className="li-main">
                    <strong>{fmtPeriodLong(b.period)}</strong>
                    <small>Billed {peso(b.due)} · Paid {peso(b.paid)}</small>
                  </span>
                  <span className="dues-history-actions">
                    {pastDue ? <Pill tone="bad">{b.paid > 0 ? 'Partly paid · past due' : 'Past due'}</Pill> : <StatusPill kind="bill" value={b.status} />}
                    {b.remaining > 0 && (
                      <ActionButton className="btn btn-secondary dues-action" disabled={pay.busy} pendingLabel={pay.busy && checkoutPeriod === b.period ? 'Preparing checkout…' : undefined} onClick={() => setPayFor(b.period)}>
                        Pay {peso(b.remaining)}<span className="sr-only"> for {fmtPeriodLong(b.period)}</span>
                      </ActionButton>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {months.length > 12 && (
            <div className="card-foot">
              <button type="button" className="btn btn-secondary dues-action" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show latest 12 months' : `Show older months (${months.length - 12})`}
              </button>
            </div>
          )}
        </section>

        <section className="card" id="receipts" aria-labelledby="receipts-title" tabIndex={-1}>
          <div className="card-head">
            <h2 className="card-title" id="receipts-title">Receipts</h2>
            <Segmented
              name="rc-view"
              label="Receipts view"
              value={view}
              onChange={(nextView) => { setView(nextView); setShowAllReceipts(false); }}
              options={[
                { value: 'active', label: 'Current list' },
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
            <>
              <ul className="list">
                {(showAllReceipts ? receipts : receipts.slice(0, 12)).map((p) => (
                  <li key={p.id} className="list-item dues-history-item">
                    <span className="li-main">
                      <strong>{fmtPeriodLong(p.period)}</strong>
                      <small>Paid {fmtDate(p.paidAt)} · <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} /></small>
                      <small>{p.receipt}</small>
                    </span>
                    <span className="li-end num strong">{peso(p.amount)}</span>
                    <span className="dues-history-actions">
                      <button type="button" className="btn btn-secondary dues-action" onClick={() => setReceipt(p.id)}>
                        <Icon name="receipt" /> View receipt<span className="sr-only"> {p.receipt}</span>
                      </button>
                      <ActionButton className="btn btn-ghost dues-action" disabled={savingReceipt} pendingLabel={savingReceipt && receiptBeingMoved === p.id ? (p.residentArchived ? 'Restoring…' : 'Archiving…') : undefined} onClick={() => toggleArchive(p.id, p.residentArchived)}>
                        {p.residentArchived ? 'Restore' : 'Archive'}<span className="sr-only"> {p.receipt}</span>
                      </ActionButton>
                    </span>
                  </li>
                ))}
              </ul>
              {receipts.length > 12 && (
                <div className="card-foot">
                  <button type="button" className="btn btn-secondary dues-action" aria-expanded={showAllReceipts} onClick={() => setShowAllReceipts(!showAllReceipts)}>
                    {showAllReceipts ? 'Show latest 12 receipts' : `Show older receipts (${receipts.length - 12})`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <section className="card mt-16">
        <div className="card-head">
          <h2 className="card-title">Dues at a glance</h2>
          <LedgerLegend />
        </div>
        <div className="card-body">
          <MonthLedger bills={s.bills} />
        </div>
      </section>

      {payFor && <PayDuesDialog open={s.open} initial={payFor} onClose={() => setPayFor(null)} onContinue={(period, amount, method) => {
        setCheckoutPeriod(period);
        setPayFor(null);
        pay.start({ purpose: 'dues', homeownerId: h.id, period, amount, method });
      }} />}
      {pay.dialog}
      {receipt !== null && <ReceiptDialog source={{ kind: 'dues', id: receipt }} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function PayDuesDialog({ open, initial, onClose, onContinue }: { open: Bill[]; initial: string; onClose: () => void; onContinue: (period: string, amount: number, method: 'gcash' | 'maya') => void }) {
  const [period, setPeriod] = useState(initial);
  const [method, setMethod] = useState<'gcash' | 'maya'>('gcash');
  const bill = open.find((b) => b.period === period);
  return (
    <Dialog
      title="Pay monthly dues"
      description="Choose the month to pay and the wallet you want to use."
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
            {open.map((b) => (
              <label key={b.period} className="facility-opt">
                <input type="radio" name="pay-period" checked={period === b.period} onChange={() => setPeriod(b.period)} />
                <span className="li-main">
                  <strong>{fmtPeriodLong(b.period)}</strong>
                  <small>
                    {b.paid ? `${peso(b.paid)} already paid · ` : ''}
                    {dueDateOf(b.period) < TODAY ? 'Past due' : `Due ${fmtDate(dueDateOf(b.period))}`}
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
          <span>You&apos;ll finish on PayMongo&apos;s secure page. If asked, confirm your identity with a code sent to your email.</span>
        </p>
      </div>
    </Dialog>
  );
}
