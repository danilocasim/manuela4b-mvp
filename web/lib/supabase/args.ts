/**
 * `supabase gen types` types every Postgres function argument without a default as non-null,
 * but several RPCs take NULL on purpose (new row, no rate, not an incident). Pass those through here
 * so the generated types still check the argument names and the non-null values.
 */
export const nullable = <T>(value: T | null): T => value as T;
