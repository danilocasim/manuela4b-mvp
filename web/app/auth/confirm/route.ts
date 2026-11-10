import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

const TYPES: EmailOtpType[] = ['signup', 'invite', 'email_change', 'email', 'recovery', 'magiclink'];
const DEFAULT_NEXT: Partial<Record<EmailOtpType, string>> = { signup: '/application', invite: '/auth/set-password', email_change: '/profile' };

/** Email links (E1, E3, E4) land here: exchange token_hash for a session, then continue. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const type = params.get('type') as EmailOtpType | null;
  const tokenHash = params.get('token_hash');
  const nextParam = params.get('next') ?? '';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : (type && DEFAULT_NEXT[type]) || '/login';
  // Behind the reverse proxy req.nextUrl carries the container address, so build from APP_URL.
  const to = (path: string) => NextResponse.redirect(new URL(path, env().APP_URL), 303);
  if (!type || !tokenHash || !TYPES.includes(type)) return to('/login?e=link_invalid');
  const sb = await createClient();
  const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return to('/login?e=link_expired');
  return to(next);
}
