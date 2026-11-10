import type { ReactNode } from 'react';
import { pesoShort } from '@/lib/format';

/** Round an axis maximum up to 1/2/2.5/5 × 10ⁿ. */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export interface Series {
  name: string;
  color: string;
}

export interface BarDatum {
  label: string;
  values: number[];
  partial?: boolean;
  future?: boolean;
}

export function Legend({ items }: { items: Series[] }) {
  return (
    <ul className="legend chart-legend">
      {items.map((s) => (
        <li key={s.name}>
          <span className="sw" style={{ ['--sw' as string]: s.color }} />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

export function Bars({
  data,
  series,
  label,
  height = 220,
  format = pesoShort,
  tipFormat,
  stacked = true,
  labelEvery = 1,
  legend = series.length > 1,
}: {
  data: BarDatum[];
  series: Series[];
  label: string;
  height?: number;
  format?: (n: number) => string;
  tipFormat?: (n: number) => string;
  stacked?: boolean;
  labelEvery?: number;
  legend?: boolean;
}) {
  const totals = data.map((d) => (stacked ? d.values.reduce((a, b) => a + b, 0) : Math.max(0, ...d.values)));
  const max = niceMax(Math.max(0, ...totals));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);
  const tf = tipFormat ?? format;
  return (
    <figure className="chart" aria-label={label}>
      <div className="bars" style={{ ['--h' as string]: `${height}px` }}>
        <div className="bars-y" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t}>{format(t)}</span>
          ))}
        </div>
        <div className="bars-plot">
          <div className="bars-grid" aria-hidden="true">
            {ticks.map((t) => (
              <i key={t} />
            ))}
          </div>
          <ol className="bars-cols">
            {data.map((d, i) => {
              const desc = series.length > 1 ? series.map((s, k) => `${s.name} ${tf(d.values[k])}`).join(', ') : tf(d.values[0]);
              return (
                <li
                  key={d.label + i}
                  className={`bars-col${d.partial ? ' is-partial' : ''}${d.future ? ' is-future' : ''}${i < 2 ? ' tip-left' : i >= data.length - 2 ? ' tip-right' : ''}`}
                  tabIndex={0}
                  aria-label={`${d.label}: ${desc}${d.partial ? ' (partial period)' : ''}${d.future ? ' (not yet)' : ''}`}
                >
                  <div className={stacked ? 'bars-stack' : 'bars-stack bars-stack--group'} aria-hidden="true">
                    {d.values.map((v, k) => (
                      <span key={k} className="bars-seg" style={{ height: `${(v / max) * 100}%`, background: series[k]?.color, animationDelay: `${i * 18}ms` }} />
                    ))}
                  </div>
                  <span className={`bars-x${i % labelEvery !== 0 && i !== data.length - 1 ? ' is-hidden' : ''}`} aria-hidden="true">
                    {d.label}
                  </span>
                  <span className="bars-tip" aria-hidden="true">
                    <b>{d.label}</b>
                    {d.partial ? ' · partial' : ''}
                    {series.map((s, k) => (
                      <span key={s.name} style={{ display: 'block' }}>
                        {series.length > 1 ? `${s.name}: ` : ''}
                        {tf(d.values[k])}
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      {legend && <Legend items={series} />}
    </figure>
  );
}

export interface LinePoint {
  label: string;
  actual?: number;
  est?: number;
  low?: number;
  high?: number;
}

export function LineChart({ points, label, height = 240, format = pesoShort, labelEvery = 1 }: { points: LinePoint[]; label: string; height?: number; format?: (n: number) => string; labelEvery?: number }) {
  const max = niceMax(Math.max(1, ...points.map((p) => Math.max(p.actual ?? 0, p.high ?? 0, p.est ?? 0))));
  const n = points.length;
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * 100;
  const actual = points.map((p, i) => (p.actual !== undefined ? `${x(i)},${y(p.actual)}` : null)).filter(Boolean).join(' ');
  const lastActual = points.reduce((idx, p, i) => (p.actual !== undefined ? i : idx), -1);
  const estPts = points.map((p, i) => ({ p, i })).filter(({ p, i }) => p.est !== undefined || i === lastActual);
  const est = estPts.map(({ p, i }) => `${x(i)},${y(p.est ?? p.actual!)}`).join(' ');
  const band = points.map((p, i) => ({ p, i })).filter(({ p }) => p.low !== undefined && p.high !== undefined);
  const bandPath = band.length ? band.map(({ p, i }) => `${x(i)},${y(p.high!)}`).concat([...band].reverse().map(({ p, i }) => `${x(i)},${y(p.low!)}`)).join(' ') : '';
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);
  return (
    <figure className="chart" aria-label={label}>
      <div className="line" style={{ ['--h' as string]: `${height}px` }}>
        <div className="bars-y" style={{ height }} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t}>{format(t)}</span>
          ))}
        </div>
        <div className="line-plot" aria-hidden="true">
          <div className="bars-grid">
            {ticks.map((t) => (
              <i key={t} />
            ))}
          </div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {bandPath && <polygon points={bandPath} fill="var(--c2)" opacity="0.14" />}
            {actual && <polyline points={actual} fill="none" stroke="var(--c1)" strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
            {estPts.length > 1 && <polyline points={est} fill="none" stroke="var(--c2)" strokeWidth="2.25" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
          </svg>
          {points.map((p, i) =>
            p.actual !== undefined ? (
              <span key={'a' + i} className="line-dot" style={{ left: `${x(i)}%`, bottom: `${100 - y(p.actual)}%` }} title={`${p.label}: ${format(p.actual)}`} />
            ) : p.est !== undefined ? (
              <span key={'e' + i} className="line-dot is-est" style={{ left: `${x(i)}%`, bottom: `${100 - y(p.est)}%` }} title={`${p.label}: est. ${format(p.est)}`} />
            ) : null,
          )}
        </div>
        <div style={{ gridColumn: 2, position: 'relative', height: 18, marginTop: 6 }} aria-hidden="true">
          {points.map((p, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              <span key={p.label} className="tiny muted num" style={{ position: 'absolute', left: `${x(i)}%`, transform: 'translateX(-50%)', whiteSpace: 'nowrap' }}>
                {p.label}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <Legend
        items={[
          { name: 'Actual collections', color: 'var(--c1)' },
          { name: 'Estimate (3-month average)', color: 'var(--c2)' },
          { name: 'Illustrative range', color: 'rgba(208,138,30,.25)' },
        ]}
      />
    </figure>
  );
}

/** Width of `text` in em at the donut's center font (digits ≈ 0.6em; separators narrower). */
const emWidth = (text: string) => [...text].reduce((w, ch) => w + (/[0-9]/.test(ch) ? 0.6 : /[.,:]/.test(ch) ? 0.3 : ch === ' ' ? 0.28 : 0.64), 0);

// Geometry (viewBox units): circumference 100 at r = 15.915, so dash lengths read as percentages.
const DONUT_PX = 160;
const RING = 5;
const HOLE_PX = ((15.915 - RING / 2) * 2 * DONUT_PX) / 42;
const SEGMENT_GAP = 0.8;

export function Donut({ items, center, sub, label }: { items: { label: string; value: number; color: string; display?: string }[]; center: ReactNode; sub: string; label: string }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const visible = items.filter((i) => i.value > 0).length;
  const gap = visible > 1 ? SEGMENT_GAP : 0;
  // Shrink long center values (e.g. ₱187,750) so they stay inside the ring.
  const centerText = typeof center === 'string' || typeof center === 'number' ? String(center) : '';
  const centerSize = centerText ? Math.min(24, Math.floor((HOLE_PX * 0.8) / Math.max(1, emWidth(centerText)))) : 24;
  let offset = 0;
  return (
    <figure className="chart donut-wrap" aria-label={label}>
      <div className="donut" style={{ width: DONUT_PX, height: DONUT_PX }}>
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--surface-3)" strokeWidth={RING} />
          {total > 0 &&
            items.map((it) => {
              const pct = (it.value / total) * 100;
              if (pct <= 0) return null;
              const dash = Math.max(pct - gap, 0.4);
              const el = <circle key={it.label} cx="21" cy="21" r="15.915" fill="none" stroke={it.color} strokeWidth={RING} strokeDasharray={`${dash} ${100 - dash}`} strokeDashoffset={-(offset + gap / 2)} />;
              offset += pct;
              return el;
            })}
        </svg>
        <div className="donut-center" style={{ maxWidth: HOLE_PX }}>
          <strong style={{ fontSize: centerSize }}>{center}</strong>
          <small>{sub}</small>
        </div>
      </div>
      <ul className="donut-legend">
        {items.map((it) => (
          <li key={it.label}>
            <span className="sw" style={{ ['--sw' as string]: it.color }} />
            <span>{it.label}</span>
            <span className="num strong">
              {it.display ?? it.value} <span className="muted small">{total ? Math.round((it.value / total) * 100) : 0}%</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function HBars({ items, format = (n: number) => String(n), color = 'var(--c1)', label }: { items: { label: string; value: number; color?: string; note?: string }[]; format?: (n: number) => string; color?: string; label: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="hbars" aria-label={label}>
      {items.map((it) => (
        <li key={it.label} className="hbar">
          <span className="hbar-label" title={it.label}>
            {it.label}
          </span>
          <span className="hbar-track" aria-hidden="true">
            <span style={{ width: `${(it.value / max) * 100}%`, background: it.color ?? color }} />
          </span>
          <span className="hbar-value">
            {format(it.value)}
            {it.note && <small className="muted"> {it.note}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}
