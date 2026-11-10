# Authentication and accounts

This is the spec for todo Phase 5 (and C13 in Phase 7). It implements the prototype screens `/login`, `/admin/login`, `/register`, `/application`, `/forgot-password` and `/settings` against self-hosted Supabase Auth (GoTrue). Password only; no OAuth (D3).

## 1. Account states and access

| State (homeowner `status` + flags) | Can sign in? | Lands on | Allowed |
| --- | --- | --- | --- |
| Applied, email **not** confirmed | No (GoTrue blocks it) | — | Resend confirmation from `/application` |
| `pending`, email confirmed | Yes | `/application` | Own application only (HANDOFF §8.4) |
| `active` resident | Yes (`/login`) | `/home` | Resident routes, own data, payments and bookings |
| `inactive` or archived | No: the app signs them out and the Auth user is **banned** | `/login` with "account inactive" | Nothing |
| `admin` | Yes (`/admin/login` only) | `/admin` | Admin routes |

**Guard order on every request:**
1. `proxy.ts` calls `getClaims()`, which refreshes the session.
2. The layout guard loads `profiles` and `homeowners` with the user client.
3. The guard checks the role for the route group, then `status`, then `archived_at`.
4. On any mismatch: `signOut()` and redirect with a reason code.

JWT claims are never trusted for role or status: a JWT can be up to an hour stale (`JWT_EXPIRY=3600`).

| Route group | Requires |
| --- | --- |
| `/login`, `/admin/login`, `/register`, `/forgot-password`, `/terms`, `/auth/confirm`, `/email-templates/*`, `/api/health` | Nothing |
| `/application` | A signed-in user with `pending` status, or with an unconfirmed email after signup |
| `(resident)/*`, `/checkout`, `/payment/result` | `is_active_resident()` |
| `/admin/*` (except `/admin/login`) | `role = admin` |
| `/api/jobs/*` | `Authorization: Bearer $CRON_SECRET` |
| `/api/webhooks/paymongo` | A valid PayMongo signature |

## 2. Sign-in (C01, A01)

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as web (Server Action)
  participant DB as Postgres
  participant A as GoTrue
  B->>W: identifier + password + portal
  W->>DB: count login_attempts (identifier hash, IP hash) in last 15 min
  alt over limit
    W-->>B: "Too many attempts…" (no Auth call)
  end
  W->>DB: resolve identifier → email (service role; username / phone_e164 / email)
  W->>A: signInWithPassword(email, password)
  A-->>W: session or error
  W->>DB: insert login_attempts(ok)
  W->>DB: load profile + homeowner (user client)
  alt role ≠ portal, inactive, archived, pending
    W->>A: signOut()
    W-->>B: prototype message + link
  else ok
    W-->>B: Set-Cookie, redirect /home or /admin
  end
```

- **Identifiers:**
  - usernames are `citext`;
  - phones are normalized to `+639XXXXXXXXX` from `09xx xxx xxxx`;
  - an email is used as entered (lower-cased).
- **Limits** (app-level):
  - 5 failures per identifier per 15 minutes;
  - 20 failures per IP per 15 minutes.

  GoTrue's own limits stay on as a backstop.
- **Errors:** "Wrong username or password" for both an unknown identifier and a wrong password. The throttle, pending, inactive and wrong-portal messages reuse the prototype copy.

## 3. Application (C02, C03)

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as web
  participant A as GoTrue
  participant S as Storage
  participant R as Resend (SMTP)
  B->>W: step 1–3 fields (validated client + server)
  W->>A: signUp(email, password, data{username, first, last, street, house, contact}, emailRedirectTo=/auth/confirm)
  A->>R: E1 Confirm email (template from web)
  Note over A: trigger creates profiles(role resident) + homeowners(pending)
  W->>S: createSignedUploadUrl ×2 (id-documents/<uid>/<app>/front|back)
  W-->>B: signed URLs
  B->>S: upload front, back
  B->>W: finalize(paths, terms_version)
  W->>S: stat objects (size, mime) — reject if invalid
  W->>W: insert applications row (user client, RLS)
  W-->>B: "Application received" → /application
```

- Usernames are unique (citext). The email must be unique among `homeowners`. Phone, street and house are validated like the prototype.
- The ID upload rules (JPG/PNG/WEBP, 5 MB each, 8 MB combined) are checked twice: by the bucket limits, and again by the server before the application is inserted.
- Clicking the email link → `/auth/confirm` → `verifyOtp({ type: 'signup', token_hash })` → `/application`.

## 4. Email link exchange: `/auth/confirm`

```ts
// app/auth/confirm/route.ts (sketch)
const type = params.get('type') as EmailOtpType;          // signup | invite | email_change
const next = safeNext(params.get('next'));                // only same-origin paths
const { error } = await supabase.auth.verifyOtp({ type, token_hash });
redirect(error ? `/login?e=link_expired` : next ?? defaultFor(type));
```

`defaultFor`: `signup` → `/application`, `invite` → `/settings/set-password`, `email_change` → `/profile`.

## 5. Password recovery with a 6-digit code (C04)

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as web
  participant A as GoTrue
  B->>W: email
  W->>A: resetPasswordForEmail(email)
  A-->>W: ok (same response for unknown emails)
  W-->>B: "If an account matches…" → code step
  B->>W: email + 6-digit code
  W->>A: verifyOtp({ email, token, type: 'recovery' })
  A-->>W: session (recovery)
  B->>W: new password ×2
  W->>A: updateUser({ password })
  W->>A: signOut({ scope: 'others' })
  W-->>B: "Password updated" → sign in
```

- GoTrue settings: `GOTRUE_MAILER_OTP_LENGTH=6`, `GOTRUE_MAILER_OTP_EXP=600`, `GOTRUE_SMTP_MAX_FREQUENCY=60s` (which drives the 60 s resend cooldown).
- **Attempts:** GoTrue limits verification. The app adds 5 wrong codes per email per 15 minutes, using `login_attempts` with a `recovery:` prefix.

## 6. Payment step-up code (C13)

This is app-owned (D14); Supabase OTP is never used for it.

| Rule | Value |
| --- | --- |
| Code | 6 digits from `crypto.randomInt`; store `HMAC-SHA256(PAYMENT_OTP_PEPPER, user_id ‖ code)` |
| Expiry | 10 minutes from send |
| Attempts | 5 per challenge; then it is dead |
| Resend | 60 s cooldown; at most 5 sends per user per 15 minutes |
| Binding | `user_id`; a verified challenge can be consumed by exactly one `payment_attempts` row (`attempt_id` unique) |
| Delivery | E5 via the Resend API, idempotency key `challenge/<id>/<send_no>` |
| Skipped | Free equipment bookings (total 0) |

**Flow:**
1. Pay is clicked and the server checks whether there is an unconsumed verified challenge less than 10 minutes old.
2. If there isn't, the dialog appears: "Email me a code" → `createChallenge()`.
3. The user enters the code → `verifyChallenge()`.
4. `startCheckout(intent)` consumes the challenge in the same transaction that inserts the payment attempt.

## 7. Settings (A23, C08, C24)

- **Change password:** re-authenticate with `signInWithPassword(current)` (to check the current password without changing the session), then `updateUser({ password })`, then sign out other sessions. Rules: at least 8 characters, matches the confirmation, differs from the current one.
- **Avatar / admin photo:** signed upload to `avatars/<uid>.<ext>` (2 MB, images only), then `profiles.photo_path`.
- **Sign out:** `signOut()` clears the cookies → `/login` or `/admin/login`.
- **Email change (C07):** `updateUser({ email })` → E4 to the new address. The homeowner's email updates only after `/auth/confirm` type `email_change` succeeds.

## 8. Officers (A01, A09) and deactivation

| Action | Mechanism |
| --- | --- |
| Create an officer | `scripts/create-admin.ts --email … --name …` (service role): `auth.admin.createUser({ email, email_confirm: true })`, `profiles.role = 'admin'`, sends E3 (invite) to set the password. Never from the UI. |
| Reset a resident password (A09) | Admin Server Action: `auth.admin.updateUserById(id, { password: tmp })` with `tmp` = 12 random characters, shown once in the UI, never stored; then `activity_log` ("password reset by …"). |
| Deactivate or archive | `set_homeowner_status` / `archive_homeowner` RPC, then `auth.admin.updateUserById(id, { ban_duration: '876000h' })`. Open tabs fail the guard on the next request. |
| Reactivate or restore | RPC, then `ban_duration: 'none'`. |
| Remove an officer | `profiles.role` → `resident` with no homeowner link, plus a ban. Done by the script only. |

## 9. Session settings

| Setting | Value | Note |
| --- | --- | --- |
| Access token TTL | 3600 s | `JWT_EXPIRY` |
| Refresh token rotation | on (GoTrue default) | Reuse detection revokes the family. |
| Cookie | `@supabase/ssr` defaults, `Secure`, `SameSite=Lax`, `HttpOnly` | Set by the server only. |
| Caching | `Cache-Control: private, no-store` on authenticated responses | `@supabase/ssr` sets it on refresh; layouts are `dynamic`. |

## 10. Tests (minimum)

The Playwright and pgTAP files are listed in [testing.md](./testing.md#4-e2e-scenarios). Every row in §1 and every diagram above has an e2e journey (J1–J4, J18). Each limit in §2, §5 and §6 has a test that hits it.
