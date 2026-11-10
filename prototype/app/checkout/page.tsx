'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { TODAY } from '@/lib/dates';
import { available, conflictsOf, facility, me, nextId, nextStamp, randomRef, standing } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriodLong, fmtTimeRange, peso2 } from '@/lib/format';
import { useStore } from '@/lib/store';

/**
 * Stand-in for PayMongo's hosted checkout. "Authorize" plays the role of the
 * signed webhook: the server re-checks the payable and settles it; the
 * browser return only shows the result.
 */
export default function Checkout() {
  const { db, update, checkout, setCheckout } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (!checkout)
    return (
      <div className="checkout">
        <title>Checkout · PayMongo (prototype)</title>
        <div className="checkout-card checkout-body" style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 20 }}>No checkout in progress</h1>
          <p className="muted">This session expired or was already completed.</p>
          <Link href="/dues" className="btn btn-secondary">
            Back to Manuela 4B
          </Link>
        </div>
      </div>
    );

  const desc =
    checkout.purpose === 'dues'
      ? `Monthly dues — ${fmtPeriodLong(checkout.period)}`
      : checkout.purpose === 'facility'
        ? (() => {
            const r = db.reservations.find((x) => x.id === checkout.reservationId)!;
            return `${facility(r.facility).name} — ${fmtDate(r.date)}, ${fmtTimeRange(r.start, r.end)}`;
          })()
        : `Equipment ${db.eqBookings.find((b) => b.id === checkout.bookingId)!.ref}`;
  const back = checkout.purpose === 'dues' ? '/dues' : checkout.purpose === 'facility' ? '/reserve' : '/equipment';

  const settle = () => {
    setBusy(true);
    const c = checkout;
    let resultId = 0;
    let outcome = 'success';
    update((d) => {
      const at = nextStamp(d);
      const receipt = 'PM-' + randomRef(d.clock * 31 + 7, 8);
      if (c.purpose === 'dues') {
        const h = d.homeowners.find((x) => x.id === c.homeownerId)!;
        const bill = standing(d, h).open.find((b) => b.period === c.period);
        if (!bill) {
          outcome = 'already';
          return;
        }
        resultId = nextId(d.payments);
        d.payments.push({ id: resultId, receipt, homeownerId: h.id, period: c.period, amount: Math.min(bill.remaining, c.amount), method: c.method, paidAt: TODAY, time: at.split('T')[1], source: 'paymongo', reference: 'cs_' + randomRef(d.clock * 17, 12).toLowerCase(), collector: '', notes: '', status: 'paid', archived: false, residentArchived: false });
      } else if (c.purpose === 'facility') {
        const r = d.reservations.find((x) => x.id === c.reservationId)!;
        resultId = r.id;
        const clash = conflictsOf(d, r).length > 0;
        r.paid = c.amount;
        r.paidAt = TODAY;
        r.method = c.method;
        r.receipt = receipt;
        if (clash) {
          r.review = 'conflict';
          outcome = 'conflict';
        } else r.status = 'approved';
      } else {
        const b = d.eqBookings.find((x) => x.id === c.bookingId)!;
        resultId = b.id;
        const ok = b.items.every((it) => available(d, it.eqId, b.start, b.end, b.id) >= it.qty);
        b.finance = 'paid';
        b.paidAt = TODAY;
        b.state = ok ? 'confirmed' : 'payment_review';
        if (!ok) outcome = 'review';
      }
    });
    setTimeout(() => {
      setCheckout(null);
      router.push(`/payment/result?status=${outcome}&purpose=${c.purpose}&id=${resultId}`);
    }, 700);
  };
  const cancel = () => {
    const purpose = checkout.purpose;
    setCheckout(null);
    router.push(`/payment/result?status=cancel&purpose=${purpose}`);
  };

  return (
    <div className="checkout">
      <title>Checkout · PayMongo (prototype)</title>
      <div className="checkout-card">
        <div className="checkout-top">
          <span className="row" style={{ gap: 6 }}>
            <Icon name="lock" /> PayMongo · secure checkout
          </span>
          <span className="tag tag--warn">Test mode</span>
        </div>
        <div className="checkout-body">
          <div>
            <p className="small muted">Pay Manuela 4B Homeowners Association</p>
            <p className="checkout-amount">{peso2(checkout.amount)}</p>
            <p className="small">{desc}</p>
          </div>
          <div className="notice notice--plain">
            <span className={`method method--${checkout.method}`}>{METHOD_LABEL[checkout.method]}</span>
            <span className="small muted">{me(db).name}</span>
          </div>
          <p className="tiny muted">Prototype stand-in for PayMongo&apos;s hosted page. No wallet is charged. Settlement is recorded as if the signed webhook arrived.</p>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={settle} disabled={busy} aria-busy={busy}>
            {busy ? 'Processing…' : `Authorize ${peso2(checkout.amount)}`}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={cancel} disabled={busy}>
            Cancel and return to Manuela 4B
          </button>
        </div>
      </div>
      <Link href={back} className="small muted" style={{ marginTop: 16 }}>
        Return without paying
      </Link>
    </div>
  );
}
