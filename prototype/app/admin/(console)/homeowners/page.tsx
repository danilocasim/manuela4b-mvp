'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { useToast } from '@/components/toast';
import { Avatar, Empty, PageHead, Pager, StatusPill, Tabs, downloadCsv, paginate } from '@/components/ui';
import { addressOf, nextId, nextStamp, standing } from '@/lib/domain';
import { fmtDate, peso, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import { STREETS, type Homeowner, type Street } from '@/lib/types';

type Sort = 'newest' | 'balance' | 'name';

/** A03 / A10 — directory with search, street filter, unpaid view, sort, archive and CSV. */
export default function Homeowners() {
  const { db, update } = useStore();
  const toast = useToast();
  const params = useSearchParams();
  const [view, setView] = useState<'directory' | 'archive'>('directory');
  const [q, setQ] = useState(params.get('q') ?? '');
  const [street, setStreet] = useState<Street | 'all'>('all');
  const [unpaid, setUnpaid] = useState(params.get('unpaid') === '1');
  const [sort, setSort] = useState<Sort>((params.get('sort') as Sort) || (params.get('unpaid') === '1' ? 'balance' : 'newest'));
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<Homeowner | null>(null);

  const base = useMemo(() => db.homeowners.filter((h) => h.status !== 'pending' && (view === 'archive' ? h.archived : !h.archived)), [db, view]);
  const withStanding = useMemo(() => base.map((h) => ({ h, s: standing(db, h) })), [base, db]);
  const rows = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    // Filter and sort the whole set before paging so "unpaid" and "balance" are exact.
    return withStanding
      .filter(({ h, s }) => (street === 'all' || h.street === street) && (!unpaid || s.balance > 0) && terms.every((t) => `${h.name} ${h.house} ${h.street} ${h.username} ${h.email}`.toLowerCase().includes(t)))
      .sort((a, b) => (sort === 'balance' ? b.s.balance - a.s.balance || a.h.name.localeCompare(b.h.name) : sort === 'name' ? a.h.last.localeCompare(b.h.last) : b.h.createdAt.localeCompare(a.h.createdAt)));
  }, [withStanding, q, street, unpaid, sort]);
  const counts = useMemo(() => Object.fromEntries(STREETS.map((s) => [s, withStanding.filter(({ h, s: st }) => h.street === s && (!unpaid || st.balance > 0)).length])), [withStanding, unpaid]);
  const pg = paginate(rows, page, 30);
  const active = db.homeowners.filter((h) => h.status === 'active' && !h.archived).length;
  const inactive = db.homeowners.filter((h) => h.status === 'inactive' && !h.archived).length;
  const archivedCount = db.homeowners.filter((h) => h.archived).length;
  const filtered = q || street !== 'all' || unpaid;

  const toggleArchive = (h: Homeowner) => {
    update((d) => {
      const x = d.homeowners.find((y) => y.id === h.id)!;
      if (x.archived) {
        x.archived = false;
        x.status = x.prevStatus ?? 'active';
        x.prevStatus = null;
      } else {
        x.prevStatus = x.status;
        x.status = 'inactive';
        x.archived = true;
      }
      d.activity.push({ id: nextId(d.activity), homeownerId: h.id, type: x.archived ? 'archived' : 'restored', text: x.archived ? 'Record archived — account set to inactive' : `Record restored as ${x.status}`, actor: d.admin.name, at: nextStamp(d) });
    });
    toast(h.archived ? `${h.name} restored` : `${h.name} archived`, { action: { label: 'Undo', onClick: () => toggleArchive({ ...h, archived: !h.archived }) } });
  };

  const exportCsv = () => {
    downloadCsv(`homeowners-${view}${street !== 'all' ? '-' + street.toLowerCase() : ''}.csv`, [
      ['Name', 'Username', 'Street', 'House', 'Contact', 'Email', 'Monthly due', 'Balance', 'Unpaid months', 'Status', 'Dues start'],
      ...rows.map(({ h, s }) => [h.name, h.username, h.street, h.house, h.contact, h.email, h.monthlyDue, s.balance, s.open.length, h.archived ? 'archived' : h.status, h.duesStart ?? '']),
    ]);
    toast(`Exported ${plural(rows.length, 'row')}`);
  };

  return (
    <div className="page">
      <PageHead
        eyebrow="Households"
        title="Homeowners"
        lede={`${active} active · ${inactive} inactive · ${archivedCount} archived`}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={exportCsv}>
              <Icon name="download" /> Export CSV
            </button>
            <Link href="/admin/homeowners/new" className="btn btn-primary">
              <Icon name="userPlus" /> Add homeowner
            </Link>
          </>
        }
      />
      <Tabs
        label="Directory views"
        value={view}
        onChange={(v) => (setView(v), setPage(1))}
        items={[
          { value: 'directory', label: 'Directory', count: db.homeowners.filter((h) => h.status !== 'pending' && !h.archived).length },
          { value: 'archive', label: 'Archive', count: archivedCount },
        ]}
      />
      <section className="card">
        <div className="toolbar">
          <div className="input-wrap">
            <Icon name="search" />
            <input className="input" type="search" placeholder="Search name, house no. or street" aria-label="Search homeowners" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
          </div>
          <label className="switch">
            <input type="checkbox" checked={unpaid} onChange={(e) => (setUnpaid(e.target.checked), setPage(1))} />
            Unpaid only
          </label>
          <span className="grow" />
          <label className="row small muted">
            Sort
            <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort homeowners">
              <option value="newest">Newest first</option>
              <option value="balance">Highest balance</option>
              <option value="name">Surname A–Z</option>
            </select>
          </label>
        </div>
        <div className="toolbar-row">
          <div className="chips" role="group" aria-label="Filter by street">
            <button type="button" className="chip" aria-pressed={street === 'all'} onClick={() => (setStreet('all'), setPage(1))}>
              All streets <span className="chip-count">{Object.values(counts).reduce((a, b) => a + b, 0)}</span>
            </button>
            {STREETS.map((s) => (
              <button key={s} type="button" className="chip" aria-pressed={street === s} onClick={() => (setStreet(s), setPage(1))}>
                {s} <span className="chip-count">{counts[s]}</span>
              </button>
            ))}
          </div>
        </div>
        {pg.total === 0 ? (
          <Empty
            icon="search"
            title={filtered ? 'No homeowners match' : view === 'archive' ? 'Archive is empty' : 'No homeowners yet'}
            action={
              filtered && (
                <button type="button" className="btn btn-secondary" onClick={() => (setQ(''), setStreet('all'), setUnpaid(false))}>
                  Clear filters
                </button>
              )
            }
          >
            {filtered ? 'Try another name, street or turn off “Unpaid only”.' : undefined}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Homeowner</th>
                  <th>Address</th>
                  <th className="hide-md">Contact</th>
                  <th className="t-num hide-sm">Monthly due</th>
                  <th className="t-num">Balance</th>
                  <th className="hide-sm">Status</th>
                  <th className="t-actions">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pg.items.map(({ h, s }) => (
                  <tr key={h.id}>
                    <td>
                      <Link href={`/admin/homeowners/${h.id}`} className="person">
                        <Avatar name={h.name} photo={h.photo} />
                        <span>
                          <strong>{h.name}</strong>
                          <small>{h.hasAccount ? `@${h.username}` : 'No portal account'}</small>
                        </span>
                      </Link>
                    </td>
                    <td className="nowrap">{addressOf(h)}</td>
                    <td className="hide-md nowrap">{h.contact}</td>
                    <td className="t-num hide-sm">{h.monthlyDue === 0 ? <span className="muted">Exempt</span> : peso(h.monthlyDue)}</td>
                    <td className="t-num">
                      {s.balance > 0 ? (
                        <>
                          <strong>{peso(s.balance)}</strong>
                          <small>{plural(s.open.length, 'month')}</small>
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="hide-sm">
                      <StatusPill kind="homeowner" value={h.archived ? 'archived' : h.status} />
                    </td>
                    <td className="t-actions">
                      <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
                        <Link href={`/admin/homeowners/${h.id}/edit`} className="icon-btn icon-btn-sm" aria-label={`Edit ${h.name}`} title="Edit">
                          <Icon name="pencil" />
                        </Link>
                        <button type="button" className="icon-btn icon-btn-sm" aria-label={`${h.archived ? 'Restore' : 'Archive'} ${h.name}`} title={h.archived ? 'Restore' : 'Archive'} onClick={() => (h.archived ? toggleArchive(h) : setConfirm(h))}>
                          <Icon name={h.archived ? 'restore' : 'archive'} />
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
          <Pager {...pg} onPage={setPage} noun="homeowners" />
        </div>
      </section>
      {confirm && (
        <ConfirmDialog
          title={`Archive ${confirm.name}?`}
          tone="danger"
          confirmLabel="Archive"
          onClose={() => setConfirm(null)}
          onConfirm={() => toggleArchive(confirm)}
          body={
            <>
              <p>
                The household moves to the Archive and its portal account becomes inactive. You can restore it later with its previous status ({confirm.status}).
              </p>
              <p className="small muted">Payments, bookings and feedback stay in the records. Member since {fmtDate(confirm.createdAt)}.</p>
            </>
          }
        />
      )}
    </div>
  );
}
