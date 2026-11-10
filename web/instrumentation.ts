/** Fail fast at boot when the environment is incomplete (lib/env.ts lists every variable). */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Runtime-gated import (Next.js convention): instrumentation also loads in the edge runtime.
    const { env } = await import('./lib/env');
    env();
  }
}
