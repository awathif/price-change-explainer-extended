# Scenario 2 operator runbook

The portal runs as a Nuxt production server with its own SQLite database. The default deployment listens on the local PC and mounts the legacy inputs read-only.

## Install and configure

1. Start Docker Desktop and verify the Linux engine with `docker info`.
2. Clone the repository. Copy `.env.example` to `.env` at the repository root.
3. Set `ADMIN_NAME`, `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 12 characters for the first launch. Use a fictional administrator identity during a demo.
4. Leave the sample mounts in place for the first smoke test. For course data, set `EXPORTS_MOUNT` and `COMPANY_MOUNT` to the actual paths. In Windows `.env` files, quote paths containing spaces and use forward slashes.
5. Run the deployment commands from `src`.

| Configuration | Setting |
| --- | --- |
| Address and port | `BIND_ADDRESS=127.0.0.1`, `PORT=3000`, `PUBLIC_ORIGIN=http://127.0.0.1:3000` by default. Change the origin to match the URL in the browser. |
| Legacy input | Compose mounts `EXPORTS_MOUNT` and `COMPANY_MOUNT` as `/legacy/exports` and `/legacy/company`. Native execution uses `LEGACY_EXPORTS` and `LEGACY_COMPANY`. |
| Database | Compose stores `/app/data/procurement.sqlite` on the `portal-data` volume. The native default is `src/.data/procurement.sqlite`. |
| AI | Set `LLM_API_KEY` and `LLM_MODEL` for live AI. Set model prices in `AI_INPUT_MICRO_USD_PER_1K` and `AI_OUTPUT_MICRO_USD_PER_1K`. Multiply a price in USD per million tokens by 1,000 to get this unit. `AI_DAILY_MICRO_USD` controls the daily reservation limit. |
| HTTPS | For a shared deployment, place the portal behind a TLS reverse proxy. Set `PUBLIC_ORIGIN` to its HTTPS address and `COOKIE_SECURE=true`. Keep the application’s HTTP port accessible only to the trusted proxy. |

## Start, check and stop

```powershell
docker compose --env-file ../.env up -d --build
docker compose --env-file ../.env ps
Invoke-RestMethod http://127.0.0.1:3000/api/health
docker compose --env-file ../.env logs --tail 100 portal
```

Expect `status: ok`, `database: ok` and `legacy: ready`. If legacy status is awaiting import, check the mounts and start the import from Administration. Sign in as the first administrator and remove the bootstrap password, name and email from the local `.env`. Apply the changed configuration with `docker compose --env-file ../.env up -d --force-recreate`.

Stop with `docker compose --env-file ../.env down`. Preserve the data volume. If you need to restart with the same settings, run `docker compose --env-file ../.env up -d`.

## Accounts, imports and handoff

- In **Administration**, create accounts for suppliers, item managers, procurement and administrators. Assign every supplier account to its SAP supplier. Disabling an account revokes its sessions. Maintain a second administrator where appropriate so another authorized operator can disable an account if needed.
- After SAP exports are refreshed, select **Import configured folders**. Review warnings and check the costing date and product totals. An import updates the snapshot and retains portal history.
- The item manager approves or rejects a pending quote with a reason. The approved amount takes effect on its calendar date in **Asia/Kuala_Lumpur**. Review and submission timestamps are stored in UTC.
- The manager downloads the effective-price CSV. The SAP operator enters the approved price manually, retaining leading zeros in SAP identifiers. Verify the price against the next export and refresh the portal snapshot.

## Backup, restore and recovery

Run from `src`. Use new filenames for each backup and restore. The backup command uses SQLite’s backup API while the portal is running.

```powershell
New-Item -ItemType Directory -Force .data/backups | Out-Null
docker compose --env-file ../.env exec portal node scripts/operate.mjs backup /app/data/checkpoint.sqlite
docker compose --env-file ../.env cp portal:/app/data/checkpoint.sqlite .data/backups/checkpoint.sqlite
docker compose --env-file ../.env exec -e DB_PATH=/app/data/restore-check.sqlite portal node scripts/operate.mjs restore /app/data/checkpoint.sqlite
docker compose --env-file ../.env exec portal node
```

In the Node prompt, replace `1` with a submission ID recorded before backup.

```javascript
const { DatabaseSync } = require('node:sqlite')
const db = new DatabaseSync('/app/data/restore-check.sqlite', { readOnly: true })
db.prepare('PRAGMA quick_check').get()
db.prepare('SELECT id, status FROM submissions WHERE id=?').get(1)
db.prepare('SELECT action, timestamp FROM audit WHERE subject=? ORDER BY id').all('1')
db.close()
.exit
```

Record the submission status and audit events. Copy backups to a protected location away from the application volume. Schedule backups and restore drills at a frequency the data owner approves.

For an actual recovery, stop the production portal, keep the old database and the original backup, and restore into a **new** SQLite file on the data volume. If the backup came from outside the volume, stage it there using a maintenance container with access to the volume before invoking `scripts/operate.mjs restore`. Use a local Compose override with `services.portal.environment.DB_PATH` pointing to the verified restored file and pass both Compose files when starting the service. Run health, sign-in and history checks before returning the portal to users. Keep the previous database until the recovery is accepted. Avoid copying a live SQLite database file directly.

## Logs, secrets and incidents

| Situation | Operator action |
| --- | --- |
| Find a request | Read `docker compose --env-file ../.env logs portal`. Match the response’s `X-Request-ID` with the console record. Review status and latency. |
| Find AI usage | Read `logs/ai-runs.jsonl` in the Scenario 2 project root. Docker bind-mounts this folder to `/app/logs`. Check attempt, status, recorded tokens and elapsed time. If log writing fails, check the mount is writable by the service user and review console errors. |
| AI unavailable or limit reached | The costing comparison and source-based summary remain available. Check provider access, model, pricing settings, rate/cost limits and logging before retrying. |
| Rotate an AI key | Update the local `.env`, recreate the service and verify a test question. Revoke the old key in the provider console. Do not put either key into logs or screenshots. |
| Database unhealthy | Check the data volume, free space, permissions and console events. Preserve the original files and restore a known-good backup into a new file. Validate the restored data before switching the service. |
| Sign-in rejected | Check the address, HTTPS/cookie settings and account status. Allow a temporary failed-login lock to expire. Use another enabled administrator for account support. Bootstrap only creates the first administrator. |

## Data protection

The application stores account names, sign-in emails, supplier references, quotes and audit events. Avoid putting personal contact details in quote reasons. Restrict portal and backup access by role. The data owner should tell suppliers what is collected and why, provide a route for access or correction requests, and agree on a retention period for accounts, business records, logs and backups. Review disabled accounts and expired backups on an agreed schedule. The application has no automated purge for business history. [Malaysia’s personal data protection principles](https://www.pdp.gov.my/en/principles-of-personal-data-protection/)

## Release verification record

| Requirement | Evidence to retain |
| --- | --- |
| PR-1–PR-3 | Production start command, version, health response, request log and restart persistence |
| PR-4–PR-5 | Audit events and the same submission ID/status verified in the restored database |
| PR-6–PR-10 | Four-role workflow, second-supplier isolation, invalid inputs, effective date, import warnings and CSV example |
| PR-11–PR-12 | Audit output, response headers, sanitized AI log and controlled fallback result |
| PR-13–PR-15 | Green CI URL, keyboard/mobile smoke checks, 20-user p95 and AI timings |
| PR-16–PR-17 | Reviewed runbook and approved data retention/access procedure |

Earlier local production tests used a mock provider and sample fixtures and recovered an approved submission. Add target-PC results and screenshots with real SAP exports before marking that deployment verified. [Development guide](../DEVELOPING.md)
