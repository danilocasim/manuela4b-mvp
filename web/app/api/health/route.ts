export const dynamic = 'force-dynamic';

/** Liveness for the container HEALTHCHECK and Coolify. No secrets, no DB dependency. */
export function GET() {
  return Response.json({ ok: true, time: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } });
}
