import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Clears the session cookies (layout guards redirect here when an account loses access). */
export async function GET(req: NextRequest) {
  const sb = await createClient();
  await sb.auth.signOut({ scope: 'local' });
  const next = req.nextUrl.searchParams.get('next') ?? '/login';
  const e = req.nextUrl.searchParams.get('e');
  const u = req.nextUrl.clone();
  u.pathname = next.startsWith('/') && !next.startsWith('//') ? next : '/login';
  u.search = e ? `?e=${encodeURIComponent(e)}` : '';
  return NextResponse.redirect(u, 303);
}
