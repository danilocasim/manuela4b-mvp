'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Icon, Logo } from '@/components/icons';
import { ReceiptDialog } from '@/components/receipt';
import { Notice } from '@/components/ui';
import { facility } from '@/lib/domain';
import { fmtDate, fmtPeriodLong, fmtTimeRange, peso } from '@/lib/format';
import { useStore } from '@/lib/store';

/** Browser return from checkout — display only; settlement already happened server-side. */
export default function PaymentResult() {
  const params = useSearchParams();
  const { db } = useStore();
  const [receipt, setReceipt] = useState(false);
  const status = params.get('status') ?? 'cancel';
  const purpose = params.get('purpose') ?? 'dues';
  const id = Number(params.get('id'));
  const back = purpose === 'dues' ? '/dues' : purpose === 'facility' ? '/reserve' : '/equipment';
  const backLabel = purpose === 'dues' ? 'Back to dues' : purpose === 'facility' ? 'My reservations' : 'My equipment bookings';

  let title = 'Payment cancelled';
  let body = 'No charge was made. You can try again anytime.';
  let ok = false;
  let detail: string | null = null;
  if (status === 'success' || status === 'conflict' || status === 'review') {
    ok = status === 'success';
    if (purpose === 'dues') {
      const p = db.payments.find((x) => x.id === id);
      title = 'Payment received';
      body = p ? `${peso(p.amount)} for ${fmtPeriodLong(p.period)} · ${p.receipt}` : 'Your payment is recorded.';
    } else if (purpose === 'facility') {
      const r = db.reservations.find((x) => x.id === id);
      detail = r ? `${facility(r.facility).name} · ${fmtDate(r.date)}, ${fmtTimeRange(r.start, r.end)}` : null;
      title = status === 'conflict' ? 'Paid — but the slot was taken' : 'Reservation confirmed';
      body = status === 'conflict' ? 'Another booking secured this time first. An officer will contact you about another slot or a refund.' : 'Paid in full. See you there!';
    } else {
      const b = db.eqBookings.find((x) => x.id === id);
      title = status === 'review' ? 'Paid — waiting for officer review' : 'Equipment booked';
      body = status === 'review' ? 'Payment arrived after some units were taken. An officer will confirm or refund.' : b ? `${b.ref} · pick up on ${fmtDate(b.start)} at the clubhouse office.` : '';
    }
  } else if (status === 'already') {
    title = 'This month was already paid';
    body = 'Nothing was charged twice. Your ledger is up to date.';
  }

  return (
    <div className="result-page">
      <title>{`${title} · Manuela 4B`}</title>
      <div className="stack" style={{ width: 'min(460px, 100%)', alignItems: 'center', textAlign: 'center' }}>
        <Logo dark />
        <div className="card" style={{ width: '100%' }}>
          <div className="card-body stack" style={{ alignItems: 'center' }}>
            <div className="empty-icon" style={ok ? { background: 'var(--brand-50)', color: 'var(--brand)' } : status === 'cancel' ? undefined : { background: 'var(--warn-50)', color: 'var(--warn)' }}>
              <Icon name={ok || status === 'already' ? 'checkCircle' : status === 'cancel' ? 'x' : 'alert'} />
            </div>
            <h1 style={{ fontSize: 22 }} role="status">
              {title}
            </h1>
            {detail && <p className="strong">{detail}</p>}
            <p className="muted">{body}</p>
            {status === 'cancel' && <Notice tone="plain">Unpaid requests don&apos;t hold a slot — pay soon if you still want it.</Notice>}
            <div className="row row-wrap" style={{ justifyContent: 'center' }}>
              {ok && purpose !== 'equipment' && (
                <button type="button" className="btn btn-secondary" onClick={() => setReceipt(true)}>
                  <Icon name="printer" /> View receipt
                </button>
              )}
              <Link href={back} className="btn btn-primary">
                {backLabel}
              </Link>
            </div>
          </div>
        </div>
      </div>
      {receipt && <ReceiptDialog source={{ kind: purpose === 'dues' ? 'dues' : 'facility', id }} onClose={() => setReceipt(false)} />}
    </div>
  );
}
