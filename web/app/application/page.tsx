import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthFrame } from '@/components/auth-frame';
import { Icon } from '@/components/icons';
import { ResendConfirmation } from '@/components/resend-confirmation';
import { Notice } from '@/components/ui';
import { manilaParts } from '@/lib/dates';
import { addressOf } from '@/lib/domain';
import { fmtDate } from '@/lib/format';
import { getSession } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Pending applicants may only see their own application (permission matrix §8.4). */
export default async function ApplicationStatus({ searchParams }: { searchParams: Promise<{ resend?: string }> }) {
  const { resend } = await searchParams;
  const s = await getSession();
  if (!s) {
    return (
      <AuthFrame>
        <title>Application status · Manuela 4B</title>
        <p className="eyebrow">Application status</p>
        <h1>Confirm your email to continue</h1>
        <p className="lede">Open the confirmation link we emailed you. It signs you in and shows your application here.</p>
        {resend && (
          <div className="mt-16">
            <ResendConfirmation email={resend} />
          </div>
        )}
        <div className="row mt-24">
          <Link href="/login" className="btn btn-secondary">
            <Icon name="arrowLeft" /> Back to sign-in
          </Link>
        </div>
      </AuthFrame>
    );
  }
  if (s.role === 'admin') redirect('/admin');
  if (s.status === 'pending' && s.archived) redirect('/auth/signout?next=%2Flogin&e=declined');
  const sb = await createClient();
  const { data: h } = s.homeownerId ? await sb.from('homeowners').select('first_name, last_name, street, house, email, status, created_at').eq('id', s.homeownerId).maybeSingle() : { data: null };
  const { data: a } = s.homeownerId ? await sb.from('applications').select('id_back_path').eq('homeowner_id', s.homeownerId).maybeSingle() : { data: null };
  const app =
    h && h.status === 'pending'
      ? { first: h.first_name as string, name: `${h.first_name} ${h.last_name}`, street: h.street, house: h.house as string, email: (h.email ?? s.email) as string, username: s.username ?? '', createdAt: manilaParts(h.created_at).date, idBack: !!a?.id_back_path }
      : null;
  const approved = !app;
  return (
    <AuthFrame>
      <title>Application status · Manuela 4B</title>
      <p className="eyebrow">Application status</p>
      <h1>{approved ? 'Your account is active' : `Hi ${app.first.split(' ')[0]}, we're reviewing your application`}</h1>
      {approved && (
        <div className="row mt-24">
          <Link href="/home" className="btn btn-primary">
            Go to your home page
          </Link>
        </div>
      )}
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
        <a href="/auth/signout?next=/login" className="btn btn-secondary">
          <Icon name="logout" /> Sign out
        </a>
      </div>
    </AuthFrame>
  );
}
