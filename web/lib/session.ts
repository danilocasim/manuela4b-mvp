import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import type { HomeownerStatus } from '@/lib/types';

export interface SessionCtx {
  userId: string;
  email: string;
  role: 'admin' | 'resident';
  homeownerId: number | null;
  status: HomeownerStatus | null;
  archived: boolean;
  emailConfirmed: boolean;
  username: string | null;
  displayName: string | null;
  title: string | null;
  photoPath: string | null;
}

/** The verified user (Auth server round trip) plus profile and homeowner state. Cached per request. */
export const getSession = cache(async (): Promise<SessionCtx | null> => {
  const sb = await createClient();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) return null;
  const { data: p } = await sb
    .from('profiles')
    .select('role, homeowner_id, username, display_name, title, photo_path, homeowners(status, archived_at)')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!p) return null;
  const h = (Array.isArray(p.homeowners) ? p.homeowners[0] : p.homeowners) as { status: HomeownerStatus; archived_at: string | null } | null;
  return {
    userId: data.user.id,
    email: data.user.email ?? '',
    role: p.role,
    homeownerId: p.homeowner_id,
    status: h?.status ?? null,
    archived: !!h?.archived_at,
    emailConfirmed: !!data.user.email_confirmed_at,
    username: p.username,
    displayName: p.display_name,
    title: p.title,
    photoPath: p.photo_path,
  };
});

const signOutTo = (next: string, reason: string): never => redirect(`/auth/signout?next=${encodeURIComponent(next)}&e=${reason}`);

export async function requireAdmin(): Promise<SessionCtx> {
  const s = await getSession();
  if (!s) redirect('/admin/login');
  if (s.role !== 'admin') return signOutTo('/admin/login', 'not_admin');
  return s;
}

export async function requireResident(): Promise<SessionCtx> {
  const s = await getSession();
  if (!s) redirect('/login');
  if (s.role === 'admin') redirect('/admin');
  if (!s.homeownerId) return signOutTo('/login', 'no_household');
  if (s.status === 'pending') {
    if (s.archived) return signOutTo('/login', 'declined');
    redirect('/application');
  }
  if (s.status !== 'active' || s.archived) return signOutTo('/login', 'inactive');
  if (!s.emailConfirmed) return signOutTo('/login', 'unconfirmed');
  return s;
}

/** For Server Actions: the same checks, but failures become error results instead of redirects. */
export async function sessionFor(role: 'admin' | 'resident'): Promise<SessionCtx | null> {
  const s = await getSession();
  if (!s) return null;
  if (role === 'admin') return s.role === 'admin' ? s : null;
  return s.role === 'resident' && s.homeownerId && s.status === 'active' && !s.archived && s.emailConfirmed ? s : null;
}
