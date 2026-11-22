'use client';

import { useState } from 'react';
import { addressOf, facility, homeowner } from '@/lib/domain';
import { METHOD_LABEL, amountInWords, fmtDate, fmtPeriodLong, fmtTimeRange, peso2 } from '@/lib/format';
import { useData } from '@/lib/data/provider';
import type { Payment, Reservation } from '@/lib/types';
import { Dialog } from './dialog';
import { Icon, LogoMark } from './icons';
import { Segmented } from './ui';

export type ReceiptSource =
  | { kind: 'dues' | 'facility'; id: number }
  | { kind: 'dues'; sample: Payment }
  | { kind: 'facility'; sample: Reservation };

interface ReceiptData {
  no: string;
  date: string;
  from: string;
  address: string;
  amount: number;
  method: string;
  reference: string;
  forLine: string;
  note?: string;
  collector: string;
}

export function ReceiptDialog({ source, onClose }: { source: ReceiptSource; onClose: () => void }) {
  const { db } = useData();
  const [copies, setCopies] = useState<'1' | '2'>('1');
  let data: ReceiptData | null = null;
  if (source.kind === 'dues') {
    const p = 'sample' in source ? source.sample : db.payments.find((x) => x.id === source.id);
    const h = p && homeowner(db, p.homeownerId);
    if (p && h && p.paidAt)
      data = {
        no: p.receipt,
        date: p.paidAt,
        from: h.name,
        address: `${addressOf(h)}, Manuela 4B`,
        amount: p.amount,
        method: METHOD_LABEL[p.method],
        reference: p.reference || '—',
        forLine: `Monthly association dues — ${fmtPeriodLong(p.period)}`,
        note: p.notes || undefined,
        collector: p.source === 'admin' ? p.collector : 'Online payment via PayMongo',
      };
  } else {
    const r = 'sample' in source ? source.sample : db.reservations.find((x) => x.id === source.id);
    const h = r && homeowner(db, r.homeownerId);
    if (r && h && r.paidAt)
      data = {
        no: r.receipt,
        date: r.paidAt,
        from: r.residentName,
        address: `${addressOf(h)}, Manuela 4B`,
        amount: r.paid,
        method: METHOD_LABEL[r.method],
        reference: r.ref,
        forLine: `${facility(r.facility).name} reservation — ${fmtDate(r.date)}, ${fmtTimeRange(r.start, r.end)}`,
        collector: 'sample' in source ? 'Online payment' : 'Online payment via PayMongo',
      };
  }

  const preview = 'sample' in source;
  const demo = preview || (data?.no.startsWith('DEMO-') ?? false);

  const print = () => {
    document.body.classList.add('is-printing-dialog');
    const done = () => {
      document.body.classList.remove('is-printing-dialog');
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    window.print();
  };

  return (
    <Dialog
      title={preview ? 'Receipt preview' : demo ? 'Sample receipt' : 'Official receipt'}
      description={data ? `${data.no} · ${fmtDate(data.date)}` : undefined}
      onClose={onClose}
      size="lg"
      footer={
        data && (
          <>
            <Segmented
              name="copies"
              label="Copies"
              value={copies}
              onChange={setCopies}
              options={[
                { value: '1', label: '1 copy' },
                { value: '2', label: '2 copies' },
              ]}
            />
            <span className="grow hide-sm" />
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button type="button" className="btn btn-primary" onClick={print}>
              <Icon name="printer" /> Print / Save PDF
            </button>
          </>
        )
      }
    >
      {!data ? (
        <p className="muted">This record has no confirmed payment, so there is no receipt yet.</p>
      ) : (
        <div className="receipt-sheet">
          {(copies === '2' ? ['Homeowner copy', 'HOA copy'] : ['Homeowner copy']).map((label) => (
            <section className="receipt" key={label} aria-label={label}>
              <div className="receipt-head">
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <LogoMark />
                  <div>
                    <h3>Manuela 4B Homeowners Association</h3>
                    <p className="small muted">{demo ? `${preview ? 'Staging preview' : 'Demonstration only'} · Not proof of payment` : 'Manuela 4B Subdivision · Official receipt'}</p>
                  </div>
                </div>
                <div className="receipt-no">
                  <span className="receipt-copy-label">{label}</span>
                  <strong>{data.no}</strong>
                  <span className="small muted">{fmtDate(data.date)}</span>
                </div>
              </div>
              <dl className="dl">
                <dt>Received from</dt>
                <dd className="strong">{data.from}</dd>
                <dt>Address</dt>
                <dd>{data.address}</dd>
                <dt>Payment for</dt>
                <dd>{data.forLine}</dd>
                <dt>Method</dt>
                <dd>{data.method}</dd>
                <dt>Reference</dt>
                <dd className="num">{data.reference}</dd>
              </dl>
              <div className="receipt-amount">
                <span className="small">{amountInWords(data.amount)}</span>
                <strong>{peso2(data.amount)}</strong>
              </div>
              {data.note && <p className="small">{data.note}</p>}
              <div className="receipt-sign">
                <span>{data.collector}</span>
                <span>Authorized officer</span>
              </div>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}
