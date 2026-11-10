'use client';

import { useParams } from 'next/navigation';
import { Fragment, useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Crumbs, Empty, PageHead, Pager, paginate } from '@/components/ui';
import { homeowner, timeline } from '@/lib/domain';
import { fmtPeriodLong, fmtStamp } from '@/lib/format';
import { useData } from '@/lib/data/provider';

/** A11 — read-only, newest-first history of recorded actions, payments and bookings. */
export default function Activity() {
  const { id } = useParams<{ id: string }>();
  const { db } = useData();
  const [page, setPage] = useState(1);
  const h = homeowner(db, Number(id));
  const items = useMemo(() => (h ? timeline(db, h) : []), [db, h]);
  if (!h)
    return (
      <div className="page">
        <Empty title="Homeowner not found" icon="search" />
      </div>
    );
  const pg = paginate(items, page, 25);
  let lastMonth = '';
  return (
    <div className="page page--narrow">
      <Crumbs items={[{ label: 'Homeowners', href: '/admin/homeowners' }, { label: h.name, href: `/admin/homeowners/${h.id}` }, { label: 'Activity' }]} />
      <PageHead title="Activity history" lede={`${h.name} · actions, payments and bookings, newest first.`} />
      <section className="card">
        <div className="card-body" style={{ paddingTop: 4 }}>
          {pg.items.length === 0 ? (
            <Empty icon="clock" title="No activity yet" />
          ) : (
            <ol className="timeline">
              {pg.items.map((t) => {
                const m = t.at.slice(0, 7);
                const header = m !== lastMonth;
                lastMonth = m;
                return (
                  <Fragment key={t.id}>
                    {header && (
                      <li className="tl-month" aria-hidden="true">
                        {fmtPeriodLong(m)}
                      </li>
                    )}
                    <li className="tl-item">
                      <span className={`tl-icon tl-icon--${t.kind}`}>
                        <Icon name={t.icon as IconName} />
                      </span>
                      <div className="tl-body">
                        <strong>{t.title}</strong>
                        <small>{[t.detail, t.actor].filter(Boolean).join(' · ')}</small>
                      </div>
                      <span className="tl-time">{fmtStamp(t.at)}</span>
                    </li>
                  </Fragment>
                );
              })}
            </ol>
          )}
        </div>
        <div className="card-foot">
          <Pager {...pg} onPage={setPage} noun="events" />
        </div>
      </section>
    </div>
  );
}
