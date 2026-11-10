import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const TYPES: EmailOtpType[] = ['signup', 'invite', 'email_change', 'email', 'recovery', 'magiclink'];
const DEFAULT_NEXT: Partial<Record<EmailOtpType, string>> = { signup: '/application', invite: '/auth/set-password', email_change: '/profile' };

/** Email links (E1, E3, E4) land here: exchange token_hash for a session, then continue. */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const tokenHash = url.searchParams.get('token_hash');
  const nextParam = url.searchParams.get('next') ?? '';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : (type && DEFAULT_NEXT[type]) || '/login';
  const to = (path: string) => {
    const u = url.clone();
    const [p, q] = path.split('?');
    u.pathname = p;
    u.search = q ? `?${q}` : '';
    return NextResponse.redirect(u, 303);
  };
  if (!type || !tokenHash || !TYPES.includes(type)) return to('/login?e=link_invalid');
  const sb = await createClient();
  const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return to('/login?e=link_expired');
  return to(next);
}
