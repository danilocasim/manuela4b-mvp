# Coolify setup

These are the click-paths for todo Phases 1, 3 and 12. Screens and labels are from Coolify v4.7.x; if a label differs, follow the closest one and record the difference here. Variable names come from [environments.md](./environments.md).

Do everything for **staging** first. Production repeats the same steps in Phase 12.

---

## 0. Server prerequisites

1. **Servers → localhost → Sentinel** (or *Metrics*): enable Sentinel and wait 24 h.
2. Read peak memory, CPU and disk.

   **Go:** at least 4 GB RAM and 20 GB disk free at peak.
   **No-go:** add a second server (**Servers → + Add**). Put production Supabase there and record the change in [decisions.md](./decisions.md).
3. Server timezone **Asia/Manila** (**Servers → localhost → General → Server Timezone**), so the scheduled task crons read in local time.
4. **Notifications** (team settings): connect email or Discord. Enable deployment failed, backup failed, backup missing and server unreachable, then **Send test**.

## 1. Project and environments

1. **Projects → + Add** → `Manuela 4B`.
2. Inside the project, **+ New Environment** → `staging`, then `production`. Coolify may also create a `production` environment by default; keep that one.

## 2. S3 storage for backups

1. **S3 Storages → + Add**: endpoint, region, bucket, access key and secret, from the provider chosen in decision O8. Use a dedicated bucket, for example `m4b-backups`, with versioning on and an object lock or lifecycle rule (keep 30 days).
2. Click **Validate connection**. It must pass before you continue.

## 3. Supabase service

1. `Manuela 4B` → `staging` → **+ New → Service** → search for **Supabase** → **Supabase**.
2. **Destination:** the chosen server.
3. Before the first deploy, open the service:
   - **Domains:** on the **Kong** component (`supabase-kong`), set `https://api-staging.<domain>`. Clear the domains on the other components unless you need them; the Studio is reached through Kong.
   - **Environment Variables:** set everything in [environments.md §4](./environments.md#4-supabase-service-coolify-service-supabase-template). Copy these out of the generated values and paste them into the `web` app variables later (§5):
     - `SERVICE_SUPABASEANON_KEY` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SERVICE_SUPABASESERVICE_KEY` → `SUPABASE_SERVICE_ROLE_KEY`
   - **Edit Compose File:** under the `supabase-auth` service `environment:`, add any `GOTRUE_*` keys from environments.md §4 that the template lacks, for example:

     ```yaml
     GOTRUE_MAILER_OTP_LENGTH: ${GOTRUE_MAILER_OTP_LENGTH:-6}
     GOTRUE_MAILER_OTP_EXP: ${GOTRUE_MAILER_OTP_EXP:-600}
     GOTRUE_SMTP_MAX_FREQUENCY: ${GOTRUE_SMTP_MAX_FREQUENCY:-60s}
     GOTRUE_MAILER_TEMPLATES_CONFIRMATION: ${GOTRUE_MAILER_TEMPLATES_CONFIRMATION}
     GOTRUE_MAILER_TEMPLATES_RECOVERY: ${GOTRUE_MAILER_TEMPLATES_RECOVERY}
     GOTRUE_MAILER_TEMPLATES_INVITE: ${GOTRUE_MAILER_TEMPLATES_INVITE}
     GOTRUE_MAILER_TEMPLATES_EMAIL_CHANGE: ${GOTRUE_MAILER_TEMPLATES_EMAIL_CHANGE}
     GOTRUE_MAILER_SUBJECTS_CONFIRMATION: ${GOTRUE_MAILER_SUBJECTS_CONFIRMATION}
     GOTRUE_MAILER_SUBJECTS_RECOVERY: ${GOTRUE_MAILER_SUBJECTS_RECOVERY}
     GOTRUE_MAILER_SUBJECTS_INVITE: ${GOTRUE_MAILER_SUBJECTS_INVITE}
     GOTRUE_MAILER_SUBJECTS_EMAIL_CHANGE: ${GOTRUE_MAILER_SUBJECTS_EMAIL_CHANGE}
     GOTRUE_PASSWORD_MIN_LENGTH: ${GOTRUE_PASSWORD_MIN_LENGTH:-8}
     ```

     Leave the SMTP lines pointing at `${SMTP_*}` variables; their values are set in Phase 2.
4. **Deploy.** Wait until every component reports *running (healthy)*.
5. Smoke test (as in todo P1.4):

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' -H "apikey: $ANON" https://api-staging.<domain>/auth/v1/health   # 200
   curl -s -o /dev/null -w '%{http_code}\n' -H "apikey: $ANON" https://api-staging.<domain>/rest/v1/        # 200
   curl -s -H "apikey: $ANON" https://api-staging.<domain>/auth/v1/settings | jq '.mailer_autoconfirm'        # false
   ```

6. **Studio:** open `https://api-staging.<domain>`; it should ask for basic auth. Store the credentials in the HOA password manager and nowhere else.

### Backups for the Supabase database

1. Service → the Postgres component (`supabase-db`) → **Backups** → **+ Add** schedule:
   - frequency `0 2 * * *`
   - **Save to S3** using the storage from §2
   - S3 retention 14, local retention 3
   - timeout 3600
   - missing-backup notification after 2 days
2. **Backup now** → wait for success → confirm the object is in the bucket.
3. **Storage files:** under **Persistent Storage**, add a volume backup schedule for the Storage API's file volume (same frequency, S3 on).
4. Restore test: download the dump and run `pg_restore --list <file> | grep -E 'TABLE (public|auth)' | head`, or restore into a scratch Postgres container.

<a id="db-tunnel"></a>

## 4. DB tunnel (migrations and the legacy import)

Postgres is never published. From a developer machine:

```sh
# 1) find the container name on the server
ssh <user>@<server> "docker ps --format '{{.Names}}' | grep -E '^supabase-db'"
# 2) find its IP on the Docker network
ssh <user>@<server> "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' <supabase-db-container>"
# 3) open the tunnel
ssh -N -L 54322:<container-ip>:5432 <user>@<server>
# 4) use it
psql "postgresql://postgres:<POSTGRES_PASSWORD>@localhost:54322/postgres" -c 'select version()'
supabase db push --db-url "postgresql://postgres:<POSTGRES_PASSWORD>@localhost:54322/postgres"
```

The Postgres password is the service's generated Postgres password variable; read it in Coolify, never copy it into files. Close the tunnel when you're done.

## 5. `web` application

1. **Sources:** connect the GitHub App to the HOA-owned repo (**Sources → + Add → GitHub App**), with access to that repo only.
2. `Manuela 4B` → `staging` → **+ New → Application** → **Private Repository (GitHub App)** → choose the repo and branch `main`.
3. **Build pack:** Dockerfile. **Base directory:** `/web`. **Dockerfile location:** `/web/Dockerfile`. **Ports exposed:** `3000`.
4. **Domains:** `https://staging.<domain>`.
5. **Environment Variables:** everything in [environments.md §3](./environments.md#3-web-application-coolify-application).
   - `NEXT_PUBLIC_*`: Build **and** Runtime.
   - Every secret: **Runtime only** ("Not available during build"), locked or shown once.
6. **Health check:** the Dockerfile's `HEALTHCHECK` on `/api/health` takes precedence. If you use the dashboard check instead, set path `/api/health`, port 3000 and expected status 200.
7. **Advanced:** enable *Auto Deploy* (staging only). Leave *Preview Deployments* off; preview apps would need their own Supabase.
8. **Deploy.** Check: the deployment log is green, the container is healthy, and `https://staging.<domain>/login` serves valid TLS.

### Scheduled tasks

Go to `web` → **Scheduled Tasks** → **+ Add** for each task in [environments.md §6](./environments.md#6-coolify-scheduled-tasks-on-web). Use **Run now** once for each and check **Recent executions**: exit 0 and the JSON summary in the output.

### Production differences (Phase 12)

- Domains: `https://app.<domain>` and `https://api.<domain>`.
- Separate Supabase service, keys, backups and Resend/PayMongo keys. Nothing is copied from staging except non-secret settings.
- Auto Deploy **off**. Deploy a release tag manually with **Deploy** → choose the commit or tag.
- **Rollback:** `web` → **Deployments** → choose an earlier image → **Rollback** ([runbooks.md](./runbooks.md#roll-back-a-web-deploy)).
