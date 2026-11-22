import Link from 'next/link';
import { CUR } from '@/lib/dates';
import { addressOf, boardState, type Bill, type BoardState } from '@/lib/domain';
import { fmtPeriodLong, monthShort, peso } from '@/lib/format';
import { STREETS, type Db } from '@/lib/types';

const BOARD_LABEL: Record<BoardState, string> = {
  clear: 'Settled through this month',
  due: 'Only this month open',
  behind: '1–3 earlier months unpaid',
  critical: '4+ months unpaid',
  inactive: 'Inactive',
  exempt: 'Exempt from dues',
};

/** Signature view: every house on the seven streets as one tile, coloured by dues standing. */
export function StreetBoard({ db }: { db: Db }) {
  const rows = STREETS.map((street) => {
    const hs = db.homeowners
      .filter((h) => h.street === street && h.status !== 'pending' && !h.archived)
      .sort((a, b) => Number(a.house) - Number(b.house))
      .map((h) => ({ h, state: boardState(db, h) }));
    const billable = hs.filter((x) => x.state !== 'inactive' && x.state !== 'exempt');
    const clear = billable.filter((x) => x.state === 'clear').length;
    return { street, hs, clear, billable: billable.length };
  });
  return (
    <div className="stack">
      <div className="board">
        {rows.map((r) => (
          <div className="board-row" key={r.street}>
            <div className="board-street">
              {r.street}
              <small>{r.hs.length} houses</small>
            </div>
            <ul className="board-tiles" aria-label={`${r.street} Street houses`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {r.hs.map(({ h, state }) => (
                <li key={h.id}>
                  <Link className={`tile tile--${state}`} href={`/admin/homeowners/${h.id}`} title={`${addressOf(h)} — ${h.name}: ${BOARD_LABEL[state]}`} aria-label={`${addressOf(h)}, ${h.name}: ${BOARD_LABEL[state]}`} />
                </li>
              ))}
            </ul>
            <div className="board-rate" title="Settled for this month">
              {r.clear}/{r.billable} paid
            </div>
          </div>
        ))}
      </div>
      <ul className="legend">
        {(['clear', 'due', 'behind', 'critical', 'inactive', 'exempt'] as BoardState[]).map((s) => (
          <li key={s}>
            <span className={`tile tile--${s}`} style={{ width: 12, height: 12, borderRadius: 3 }} />
            {BOARD_LABEL[s]}
          </li>
        ))}
      </ul>
    </div>
  );
}

const BILL_LABEL: Record<Bill['status'], string> = { paid: 'Paid', partial: 'Partly paid', unpaid: 'Unpaid', due: 'Due', exempt: 'Exempt' };

/** Month-by-month dues ledger, one row per year. */
export function MonthLedger({ bills, years, compact, startYear, onSelect }: { bills: Bill[]; years?: number; compact?: boolean; startYear?: number; onSelect?: (period: string) => void }) {
  const byPeriod = new Map(bills.map((b) => [b.period, b]));
  const curYear = Number(CUR.slice(0, 4));
  const billYear = bills.length ? Number(bills[0].period.slice(0, 4)) : curYear;
  const firstYear = Math.min(billYear, startYear ?? curYear);
  const ys: number[] = [];
  for (let y = years ? curYear - years + 1 : firstYear; y <= curYear; y++) ys.push(y);
  return (
    <div className={onSelect ? 'ledger ledger--interactive' : 'ledger'}>
      {ys.map((y) => (
        <div className="ledger-year" key={y} style={compact ? { gridTemplateColumns: '1fr' } : undefined}>
          {!compact && <span>{y}</span>}
          <ol className="ledger-months" aria-label={`${y} dues`}>
            {Array.from({ length: 12 }, (_, i) => {
              const p = `${y}-${String(i + 1).padStart(2, '0')}`;
              const b = byPeriod.get(p);
              const cls = b ? `mtile mtile--${b.status}` : 'mtile mtile--none';
              const text = b ? `${fmtPeriodLong(p)}: ${BILL_LABEL[b.status]}${b.remaining && b.status !== 'exempt' ? `, ${peso(b.remaining)} open` : ''}` : `${fmtPeriodLong(p)}: ${p > CUR ? 'not yet billed' : 'not billed'}`;
              if (onSelect && p <= CUR) {
                return (
                  <li key={p}>
                    <button type="button" className={cls} title={text} aria-label={`View history for ${text}`} aria-haspopup="dialog" onClick={(event) => { event.currentTarget.focus(); onSelect(p); }}>
                      {monthShort(p)}
                    </button>
                  </li>
                );
              }
              return (
                <li key={p} className={cls} title={text} aria-label={text}>
                  {monthShort(p)}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

export function LedgerLegend({ dark }: { dark?: boolean }) {
  const items: [string, string][] = [
    ['paid', 'Paid'],
    ['partial', 'Partly paid'],
    ['unpaid', 'Unpaid'],
    ['due', 'Due now'],
    ['none', 'Not billed'],
  ];
  return (
    <ul className="legend" style={dark ? { color: '#b9cfc7' } : undefined}>
      {items.map(([k, label]) => (
        <li key={k}>
          <span className={`mtile mtile--${k}`} style={{ width: 12, height: 12, borderRadius: 3, fontSize: 0 }} />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Decorative tile field for the sign-in screen (no real resident data). */
export function StreetArt() {
  const pattern = 'mmamdmmmammdmmamm';
  return (
    <div className="street-art" aria-hidden="true">
      {STREETS.map((s, r) => (
        <div className="street-art-row" key={s}>
          <span>{s}</span>
          <div className="street-art-tiles">
            {Array.from({ length: 14 }, (_, i) => {
              const c = pattern[(i * 3 + r * 5) % pattern.length];
              return <i key={i} className={c === 'm' ? '' : c} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
