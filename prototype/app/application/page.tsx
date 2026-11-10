'use client';

import Link from 'next/link';
import { AuthFrame } from '@/components/auth-frame';
import { Icon } from '@/components/icons';
import { Notice } from '@/components/ui';
import { addressOf } from '@/lib/domain';
import { fmtDate } from '@/lib/format';
import { useStore } from '@/lib/store';

/** Pending applicants may only see their own application (permission matrix §8.4). */
export default function ApplicationStatus() {
  const { db } = useStore();
  const app = db.homeowners.filter((h) => h.status === 'pending').at(-1);
  const approved = !app;
  return (
    <AuthFrame>
      <title>Application status · Manuela 4B</title>
      <p className="eyebrow">Application status</p>
      <h1>{approved ? 'Your account is active' : `Hi ${app.first.split(' ')[0]}, we're reviewing your application`}</h1>
      {app && (
        <>
          <p className="lede">Submitted {fmtDate(app.createdAt)}. You&apos;ll get an email once an officer verifies your ID.</p>
          <ol className="track mt-24">
            <li className="is-done">
              <span className="track-dot">
                <Icon name="check" />
              </span>
              <div>
                <strong>Application submitted</strong>
                <small>{fmtDate(app.createdAt)}</small>
              </div>
            </li>
            <li className="is-current">
              <span className="track-dot">
                <Icon name="clock" />
              </span>
              <div>
                <strong>Officer review</strong>
                <small>ID and address check against the homeowner roster</small>
              </div>
            </li>
            <li>
              <span className="track-dot">
                <Icon name="home" />
              </span>
              <div>
                <strong>Account active</strong>
                <small>Dues start from your approval month</small>
              </div>
            </li>
          </ol>
          <div className="card mt-24">
            <div className="card-body">
              <dl className="dl">
                <dt>Name</dt>
                <dd>{app.name}</dd>
                <dt>Address</dt>
                <dd>{addressOf(app)}</dd>
                <dt>Username</dt>
                <dd>@{app.username}</dd>
                <dt>Email</dt>
                <dd>{app.email}</dd>
                <dt>ID uploaded</dt>
                <dd>{app.idBack ? 'Front and back' : 'Front only'}</dd>
              </dl>
            </div>
          </div>
          <div className="mt-16">
            <Notice tone="plain">Payments, bookings and community features unlock after approval.</Notice>
          </div>
        </>
      )}
      <div className="row mt-24">
        <Link href="/login" className="btn btn-secondary">
          <Icon name="logout" /> Sign out
        </Link>
      </div>
    </AuthFrame>
  );
}
