/**
 * Applies supabase/migrations/*.sql to a self-hosted Supabase over HTTPS, through
 * Kong → postgres-meta (/pg/query) with the service-role key. Used because the
 * Coolify server's Postgres has no public port and no SSH access is available.
 * Tracks versions in supabase_migrations.schema_migrations (same table the CLI uses).
 *
 *   SUPABASE_URL=https://api-… SUPABASE_SERVICE_ROLE_KEY=… bun scripts/db-apply.ts [--seed] [--dry-run]
 *
 * Each file runs as one simple-query batch, which Postgres executes in a single
 * implicit transaction: a failing statement rolls the whole file back.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
const dry = process.argv.includes('--dry-run');
const seed = process.argv.includes('--seed');

async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  const res = await fetch(`${url}/pg/query`, {
    method: 'POST',
    headers: { apikey: key!, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 2000)}`);
  return JSON.parse(body) as T[];
}

const dir = join(process.cwd(), 'supabase', 'migrations');
await sql(`create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);`);
const applied = new Set((await sql<{ version: string }>('select version from supabase_migrations.schema_migrations')).map((r) => r.version));
const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
for (const f of files) {
  const [version, ...rest] = f.replace(/\.sql$/, '').split('_');
  if (applied.has(version)) {
    console.log(`= ${f}`);
    continue;
  }
  console.log(`${dry ? '~' : '+'} ${f}`);
  if (dry) continue;
  const body = readFileSync(join(dir, f), 'utf8');
  const name = rest.join('_').replace(/'/g, "''");
  await sql(`${body}\n;insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name}');`);
}
if (seed && !dry) {
  console.log('+ seed.sql');
  await sql(readFileSync(join(dir, '..', 'seed.sql'), 'utf8'));
  console.log('+ demo-dues.sql');
  await sql(readFileSync(join(dir, '..', 'demo-dues.sql'), 'utf8'));
}
console.log('done');
