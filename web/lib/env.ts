import 'server-only';
import { z } from 'zod';

/** Server environment. Validated once, on first use (and at boot by instrumentation.ts). */
const schema = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
    APP_URL: z.url(),
    RESEND_API_KEY: z.string().startsWith('re_'),
    MAIL_FROM: z.string().min(3),
    MAIL_REPLY_TO: z.string().email().optional(),
    PAYMONGO_SECRET_KEY: z.string().regex(/^sk_(test|live)_/),
    PAYMONGO_WEBHOOK_SECRET: z.string().startsWith('whsk_'),
    PAYMONGO_API_BASE: z.url().default('https://api.paymongo.com/v1'),
    PAYMONGO_MODE: z.enum(['test', 'live']),
    PAYMENT_OTP_PEPPER: z.string().min(32),
    /** `off` skips the emailed payment code (staging only, until a sending domain exists; D25). */
    PAYMENT_STEP_UP: z.enum(['on', 'off']).default('on'),
    AUTH_HASH_PEPPER: z.string().min(32),
    CRON_SECRET: z.string().min(32),
    APP_FIXED_NOW: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    const keyMode = v.PAYMONGO_SECRET_KEY.startsWith('sk_live_') ? 'live' : 'test';
    if (keyMode !== v.PAYMONGO_MODE) ctx.addIssue({ code: 'custom', path: ['PAYMONGO_MODE'], message: `PAYMONGO_MODE=${v.PAYMONGO_MODE} but the secret key is a ${keyMode} key` });
    if (v.PAYMENT_STEP_UP === 'off' && v.PAYMONGO_MODE === 'live') ctx.addIssue({ code: 'custom', path: ['PAYMENT_STEP_UP'], message: 'the payment code can only be turned off in PayMongo test mode' });
    if (v.APP_FIXED_NOW && process.env.NODE_ENV === 'production' && !process.env.ALLOW_FIXED_NOW) {
      ctx.addIssue({ code: 'custom', path: ['APP_FIXED_NOW'], message: 'APP_FIXED_NOW is for tests only' });
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const r = schema.safeParse(source);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return r.data;
}

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Request time; APP_FIXED_NOW pins it in tests. */
export function serverNow(): Date {
  const fixed = env().APP_FIXED_NOW;
  return fixed ? new Date(fixed) : new Date();
}
