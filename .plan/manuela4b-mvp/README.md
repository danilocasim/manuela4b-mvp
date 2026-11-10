# Manuela 4B MVP — Plan

The production version of the Manuela 4B MIS prototype. It keeps the [`prototype/`](../../prototype) look and features and runs on **Coolify**, with **self-hosted Supabase** (Postgres, Auth, Storage) and **Resend** for email.

**Status (2026-11-10):** staging is live on Coolify in PayMongo test mode at <https://manuela4b.46.225.143.160.sslip.io>, with code in `web/`. Per-task progress, evidence and blockers are in [todo.md § Status](./todo.md#status--2026-11-10-staging-build). Decisions made while building are D16–D22 in [decisions.md](./decisions.md).

## Read in this order

| Doc | What it answers |
| --- | --- |
| [architecture.md](./architecture.md) | How the system fits together: topology, components, data, auth, email, payments, hosting, security. |
| [decisions.md](./decisions.md) | Decisions already made (with reasons) and the open owner decisions that block work. |
| [todo.md](./todo.md) | Phased delivery plan. Every task has a **Verify** step and every phase has an exit check. |
| [feature-parity.md](./feature-parity.md) | Each prototype feature (A01–A32, C01–C25) mapped to its route, data and task, with an acceptance check. |

## Reference specs (used while building)

| Doc | Contents | Phases |
| --- | --- | --- |
| [environments.md](./environments.md) | Hostnames, DNS records, and every environment variable per service and environment | 1–3, 12 |
| [coolify-setup.md](./coolify-setup.md) | Click-path for the Coolify project, Supabase service, `web` app, scheduled tasks and backups | 1, 3, 12 |
| [resend-setup.md](./resend-setup.md) | Resend onboarding, domain DNS, API keys, Supabase SMTP, and the email catalogue | 2, 5, 7 |
| [data-model.md](./data-model.md) | Enums, tables, constraints, RLS policies, Postgres functions and storage policies | 4 onward |
| [auth.md](./auth.md) | Sign-in, application, confirmation, recovery, payment step-up and deactivation flows | 5, 7 |
| [payments.md](./payments.md) | PayMongo checkout, webhook verification, settlement, reconciliation, refunds and state machines | 7, 8 |
| [testing.md](./testing.md) | Test layers, tools, fixtures, the e2e scenario list and the CI gates | all |
| [legacy-migration.md](./legacy-migration.md) | MySQL → Postgres mapping, file and account migration, cutover and rollback | 11, 12 |
| [runbooks.md](./runbooks.md) | Operations: deploy, roll back, restore, rotate keys, replay a webhook, refunds, access | 12 onward |
| [risks.md](./risks.md) | Risk register with likelihood, impact, mitigation and owner | reviewed each phase |

## Status

| Item | State |
| --- | --- |
| Prototype | Done. Feature-complete with mock data in `prototype/`. |
| Plan | Drafted 2026-11-10. |
| Owner decisions | **Open.** See [decisions.md § Open](./decisions.md#open-decisions). |
| Infrastructure | Not started. Coolify 4.7.3 with one server, `localhost`; Sentinel metrics are off. |

## Ground rules

- `prototype/` stays frozen as the visual reference until parity is signed off; build in `web/`.
- No secrets in this folder, in Git or in chat. They go only into Coolify environment variables and provider dashboards.
- `<domain>` and `<env>` are placeholders until decision O1 is closed.
