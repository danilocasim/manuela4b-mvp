'use client';

import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { EditPaymentDialog, RecordPaymentDialog, ReminderDialog } from '@/components/admin-dialogs';
import { ConfirmDialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { ReceiptDialog } from '@/components/receipt';
import { useToast } from '@/components/toast';
import { Empty, MethodBadge, PageHead, Pager, StatusPill, Tabs, downloadCsv, paginate } from '@/components/ui';
import { TODAY } from '@/lib/dates';
import { addressOf, homeowner, nextId, nextStamp, sum } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriod, peso, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import { STREETS, type Payment } from '@/lib/types';

type Modal = { kind: 'record' } | { kind: 'receipt'; id: number } | { kind: 'edit'; id: number } | { kind: 'remind'; hid: number } | { kind: 'archive'; p: Payment } | null;

/** A12–A16 — the dues payment register. */
export default function Payments() {
  const { db, update } = useStore();
  const toast = useToast();
  const params = useSearchParams();
  const [view, setView] = useState<'active' | 'archive'>('active');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [street, setStreet] = useState('all');
  const [method, setMethod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<Modal>(params.get('record') === '1' ? { kind: 'record' } : null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.payments
      .filter((p) => (view === 'archive' ? p.archived : !p.archived))
      .map((p) => ({ p, h: homeowner(db, p.homeownerId)! }))
      .filter(({ p, h }) => {
        if (street !== 'all' && h.street !== street) return false;
        if (method === 'legacy' ? p.method === 'gcash' || p.method === 'maya' : method !== 'all' && p.method !== method) return false;
        if (from && (!p.paidAt || p.paidAt < from)) return false;
        if (to && (!p.paidAt || p.paidAt > to)) return false;
        return !needle || `${p.receipt} ${h.name}`.toLowerCase().includes(needle);
      })
      .sort((a, b) => (b.p.paidAt ?? '9999').localeCompare(a.p.paidAt ?? '9999') || b.p.time.localeCompare(a.p.time));
  }, [db, view, q, street, method, from, to]);
  const pg = paginate(rows, page, 20);
  const total = sum(rows.filter((r) => r.p.status === 'paid'), (r) => r.p.amount);
  const filtered = q || street !== 'all' || method !== 'all' || from || to;
  const reset = () => {
    setQ('');
    setStreet('all');
    setMethod('all');
    setFrom('');
    setTo('');
    setPage(1);
  };
  const exportCsv = () => {
    downloadCsv('payments.csv', [
      ['Receipt', 'Homeowner', 'Street', 'House', 'Month covered', 'Amount', 'Method', 'Paid on', 'Status', 'Reference', 'Recorded by'],
      ...rows.map(({ p, h }) => [p.receipt, h.name, h.street, h.house, p.period, p.amount, METHOD_LABEL[p.method], p.paidAt ?? '', p.status, p.reference, p.collector || 'PayMongo']),
    ]);
    toast(`Exported ${plural(rows.length, 'payment')}`);
  };

  return (
    <div className="page">
      <PageHead
        eyebrow="Money"
        title="Payments"
        lede="Monthly dues received through PayMongo or recorded by an officer."
        actions={
          <>
            {view === 'active' && (
              <button type="button" className="btn btn-secondary" onClick={exportCsv}>
                <Icon name="download" /> Export CSV
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setModal({ kind: 'record' })}>
              <Icon name="plus" /> Record payment
            </button>
          </>
        }
      />
      <Tabs
        label="Register views"
        value={view}
        onChange={(v) => (setView(v), setPage(1))}
        items={[
          { value: 'active', label: 'Register', count: db.payments.filter((p) => !p.archived).length },
          { value: 'archive', label: 'Archive', count: db.payments.filter((p) => p.archived).length },
        ]}
      />
      <section className="card">
        <div className="filters-panel">
          <div className="field" style={{ flex: '1 1 220px' }}>
            <label className="field-label" htmlFor="pay-q">
              Search
            </label>
            <div className="input-wrap">
              <Icon name="search" />
              <input id="pay-q" className="input" type="search" placeholder="Receipt no. or name" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
            </div>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pay-street">
              Street
            </label>
            <select id="pay-street" className="select" value={street} onChange={(e) => (setStreet(e.target.value), setPage(1))}>
              <option value="all">All streets</option>
              {STREETS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pay-method">
              Method
            </label>
            <select id="pay-method" className="select" value={method} onChange={(e) => (setMethod(e.target.value), setPage(1))}>
              <option value="all">All methods</option>
              <option value="gcash">GCash</option>
              <option value="maya">Maya</option>
              <option value="legacy">Legacy (cash/other)</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pay-from">
              Paid from
            </label>
            <input id="pay-from" className="input" type="date" max={TODAY} value={from} onChange={(e) => (setFrom(e.target.value), setPage(1))} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pay-to">
              to
            </label>
            <input id="pay-to" className="input" type="date" max={TODAY} value={to} onChange={(e) => (setTo(e.target.value), setPage(1))} />
          </div>
          <button type="button" className="btn btn-ghost" onClick={reset} disabled={!filtered}>
            Clear
          </button>
        </div>
        <div className="applied" style={{ borderRadius: 0, borderBottom: '1px solid var(--line)' }} aria-live="polite">
          <strong className="num">{peso(total)}</strong> received across <strong className="num">{plural(rows.filter((r) => r.p.status === 'paid').length, 'payment')}</strong>
          {rows.some((r) => r.p.status === 'pending') && <span>· {rows.filter((r) => r.p.status === 'pending').length} unconfirmed checkout(s)</span>}
          {view === 'archive' && <span>· archived receipts are hidden from the register but still count toward balances</span>}
        </div>
        {pg.total === 0 ? (
          <Empty icon="receipt" title={filtered ? 'No payments match' : 'Nothing here yet'} action={filtered && <button type="button" className="btn btn-secondary" onClick={reset}>Clear filters</button>} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Homeowner</th>
                  <th>Covers</th>
                  <th className="t-num">Amount</th>
                  <th className="hide-sm">Method</th>
                  <th className="hide-sm">Paid on</th>
                  <th>Status</th>
                  <th className="t-actions">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pg.items.map(({ p, h }) => (
                  <tr key={p.id}>
                    <td className="num nowrap">
                      {p.receipt || <span className="muted">—</span>}
                      <small>{p.source === 'admin' ? `by ${p.collector.split(' ')[0]}` : 'PayMongo'}</small>
                    </td>
                    <td>
                      <strong style={{ fontWeight: 560 }}>{h.name}</strong>
                      <small>{addressOf(h)}</small>
                    </td>
                    <td className="nowrap">{fmtPeriod(p.period)}</td>
                    <td className="t-num">{peso(p.amount)}</td>
                    <td className="hide-sm">
                      <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} />
                    </td>
                    <td className="hide-sm nowrap">{fmtDate(p.paidAt)}</td>
                    <td>
                      <StatusPill kind="payment" value={p.status} />
                    </td>
                    <td className="t-actions">
                      <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
                        {p.status === 'paid' ? (
                          <button type="button" className="icon-btn icon-btn-sm" title="Receipt" aria-label={`Receipt ${p.receipt}`} onClick={() => setModal({ kind: 'receipt', id: p.id })}>
                            <Icon name="printer" />
                          </button>
                        ) : (
                          <button type="button" className="icon-btn icon-btn-sm" title="Send reminder" aria-label={`Remind ${h.name}`} onClick={() => setModal({ kind: 'remind', hid: h.id })}>
                            <Icon name="send" />
                          </button>
                        )}
                        {p.status === 'paid' && !p.archived && (
                          <button type="button" className="icon-btn icon-btn-sm" title={p.receipt.startsWith('PM-') ? 'PayMongo receipts are locked' : 'Edit'} aria-label={`Edit ${p.receipt}`} onClick={() => setModal({ kind: 'edit', id: p.id })}>
                            <Icon name={p.receipt.startsWith('PM-') ? 'lock' : 'pencil'} />
                          </button>
                        )}
                        <button type="button" className="icon-btn icon-btn-sm" title={p.archived ? 'Restore' : 'Archive'} aria-label={`${p.archived ? 'Restore' : 'Archive'} ${p.receipt || 'payment'}`} onClick={() => setModal({ kind: 'archive', p })}>
                          <Icon name={p.archived ? 'restore' : 'archive'} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-foot">
          <Pager {...pg} onPage={setPage} noun="payments" />
        </div>
      </section>

      {modal?.kind === 'record' && <RecordPaymentDialog onClose={() => setModal(null)} onRecorded={(id) => setTimeout(() => setModal({ kind: 'receipt', id }), 0)} />}
      {modal?.kind === 'receipt' && <ReceiptDialog source={{ kind: 'dues', id: modal.id }} onClose={() => setModal(null)} />}
      {modal?.kind === 'edit' && <EditPaymentDialog paymentId={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'remind' && <ReminderDialog homeownerId={modal.hid} onClose={() => setModal(null)} />}
      {modal?.kind === 'archive' && (
        <ConfirmDialog
          title={modal.p.archived ? 'Restore this receipt?' : 'Archive this receipt?'}
          confirmLabel={modal.p.archived ? 'Restore' : 'Archive'}
          onClose={() => setModal(null)}
          body={<p>{modal.p.archived ? 'It returns to the register.' : 'It moves out of the register view. The money stays on the ledger and still counts toward the household’s balance — this is not a refund or void.'}</p>}
          onConfirm={() => {
            const p = modal.p;
            update((d) => {
              const x = d.payments.find((y) => y.id === p.id)!;
              x.archived = !x.archived;
              d.activity.push({ id: nextId(d.activity), homeownerId: p.homeownerId, type: x.archived ? 'archived' : 'restored', text: `${x.archived ? 'Archived' : 'Restored'} receipt ${p.receipt || '(unconfirmed checkout)'}`, actor: d.admin.name, at: nextStamp(d) });
            });
            toast(p.archived ? 'Receipt restored' : 'Receipt archived');
          }}
        />
      )}
    </div>
  );
}
