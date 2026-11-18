import { readFileSync } from 'node:fs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const staging = 'https://api-manuela4b.46.225.143.160.sslip.io';
if (url !== staging || process.env.PAYMONGO_MODE !== 'test' || !key) {
  throw new Error('This command requires the Manuela 4B staging Supabase and PayMongo test mode.');
}

async function query(sql) {
  const response = await fetch(`${url}/pg/query`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Staging database query failed (HTTP ${response.status}).`);
  return response.json();
}

await query(readFileSync(new URL('../supabase/demo-dues.sql', import.meta.url), 'utf8'));
const [summary] = await query(`
  select count(*) filter (where p.period >= date '2025-01-01' and p.period < date '2026-01-01' and p.status = 'paid')::int as receipts_2025,
         max(p.period) filter (where p.receipt_no = 'DEMO-DUES-PARTIAL') as partial_period
  from public.payments p join public.profiles pr on pr.homeowner_id = p.homeowner_id
  where pr.id = '50d6da2e-eef9-4744-a587-febad8ba27fe'
`);
if (!summary?.partial_period || !summary.receipts_2025) {
  throw new Error('Demo history is incomplete: check the staging fixture account and available months.');
}
console.log(`Demo dues ready: ${summary.receipts_2025} receipts from 2025; sample partial payment for ${summary.partial_period}.`);
