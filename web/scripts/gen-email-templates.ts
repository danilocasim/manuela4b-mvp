/**
 * Writes the GoTrue templates (lib/email/auth-templates.ts) to supabase/templates for the
 * local stack. Deployed environments fetch them from the web app instead (MAILER_TEMPLATES_*).
 *
 *   bun scripts/gen-email-templates.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AUTH_TEMPLATES } from '../lib/email/auth-templates';

const dir = join(process.cwd(), 'supabase', 'templates');
mkdirSync(dir, { recursive: true });
for (const [file, html] of Object.entries(AUTH_TEMPLATES)) {
  writeFileSync(join(dir, file), html);
  console.log(`wrote supabase/templates/${file}`);
}
