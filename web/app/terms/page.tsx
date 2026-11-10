import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon, Logo } from '@/components/icons';

export const metadata: Metadata = { title: 'Terms & privacy' };

const SECTIONS = [
  ['Using the portal', 'The portal is for registered homeowners, tenants and caretakers of Manuela 4B. Keep your password private. Officers approve each account after checking your ID and address.'],
  ['Dues and payments', 'Monthly dues are billed from the month your account is approved and are due every 10th. Online payments use GCash or Maya through PayMongo. Each payment needs a one-time code sent to your email.'],
  ['Facility reservations', 'The Court (including tennis use) and the Clubhouse open 6:00 AM – 10:00 PM in one-hour blocks: ₱200 per hour before 4:00 PM and ₱300 per hour from 4:00 PM. A booking holds its slot only after payment. Cancellation, rescheduling and refunds follow the HOA policy in force at the time of booking.'],
  ['Borrowing equipment', 'Equipment is charged per day, pick-up and return days included. Items must be returned in the same condition. Paid cancellations are handled by an officer.'],
  ['Feedback and incident reports', 'Reports go to HOA officers only. Photos you attach are stored privately.'],
  ['Privacy', 'We collect your name, address, contact details, household information and ID images to verify residency and run HOA services. ID images are visible only to officers reviewing your application. We never sell your data.'],
  ['Contact', 'Questions about these terms? Message the HOA through Feedback in the portal or visit the clubhouse office.'],
];

export default function Terms() {
  return (
    <div className="doc">
      <div className="doc-head">
        <Link href="/login" aria-label="Manuela 4B sign-in">
          <Logo dark />
        </Link>
        <Link href="/register" className="btn btn-secondary btn-sm">
          <Icon name="arrowLeft" /> Back to application
        </Link>
      </div>
      <article>
        <p className="eyebrow">Version 2026-11 · pending HOA board approval</p>
        <h1>Terms of use & privacy notice</h1>
        <nav aria-label="Contents">
          <ol>
            {SECTIONS.map(([t], i) => (
              <li key={t}>
                <a href={`#s${i}`}>{t}</a>
              </li>
            ))}
          </ol>
        </nav>
        {SECTIONS.map(([t, body], i) => (
          <section key={t} id={`s${i}`}>
            <h2>
              {i + 1}. {t}
            </h2>
            <p>{body}</p>
          </section>
        ))}
      </article>
    </div>
  );
}
