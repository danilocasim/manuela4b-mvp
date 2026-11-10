import { AUTH_TEMPLATES } from '@/lib/email/auth-templates';

/** GoTrue fetches these (MAILER_TEMPLATES_*). Public, static, no user data. */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const html = AUTH_TEMPLATES[file];
  if (!html) return new Response('Not found', { status: 404 });
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
