import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC = ['/login', '/admin/login', '/register', '/forgot-password', '/terms', '/application', '/auth/', '/email-templates/', '/api/'];
const RESIDENT = ['/home', '/dues', '/reserve', '/equipment', '/feedback', '/profile', '/settings', '/payment'];

/**
 * Refreshes the Supabase session cookie on every request (getClaims first), then
 * makes the optimistic signed-in check. Role and status are enforced again in the
 * layouts and in every Server Action, Route Handler and database function.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims?.sub;
  const path = request.nextUrl.pathname;

  if (!signedIn && !PUBLIC.some((p) => path === p || path.startsWith(p))) {
    const isAdmin = path === '/admin' || path.startsWith('/admin/');
    const isResident = RESIDENT.some((p) => path === p || path.startsWith(`${p}/`));
    if (isAdmin || isResident) {
      const url = request.nextUrl.clone();
      url.pathname = isAdmin ? '/admin/login' : '/login';
      url.search = '';
      const redirect = NextResponse.redirect(url, 307);
      for (const c of response.cookies.getAll()) redirect.cookies.set(c);
      return redirect;
    }
  }
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|api/webhooks|api/health|api/jobs).*)'],
};
