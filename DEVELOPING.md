# Development guide

## Clone, build and test

Use Windows PowerShell with Git, Node.js 24.15+ on the Node 24 release line, and Python 3.12. Docker Desktop is needed for the container deployment. Check `node --version` and `python --version` before proceeding.

```powershell
git clone https://github.com/awathif/price-change-explainer-extended.git
Set-Location price-change-explainer-extended
Copy-Item .env.example .env
Set-Location src
python -m pip install -r importer/requirements.txt
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd audit --omit=dev --audit-level=high
```

`npm test` builds Nuxt and runs the sample against the production server, a temporary SQLite database and a stand-in provider. It prints the 20-concurrent-comparison p95. GitHub Actions runs the checks on pushes and pull requests. [CI workflow](.github/workflows/ci.yml)

## Start the native production server

In the repository-root `.env`, set a first administrator using `ADMIN_NAME`, `ADMIN_EMAIL` and a distinct `ADMIN_PASSWORD` of at least 12 characters. Use a fictional address for a demo, such as `admin@example.test`. The default paths use sample data.

```powershell
# From src, after the build or npm test
npm.cmd start
```

Open `http://127.0.0.1:3000`. Create the other role accounts in **Administration**. The portal initializes `src/.data/procurement.sqlite` on first boot. Keep the imported data and SQLite file from a real installation private. Remove bootstrap variables after the first successful sign-in.

To switch to the course data, set `LEGACY_EXPORTS` and `LEGACY_COMPANY` to the actual folders in `.env`. Restart after changing configuration and use **Import configured folders**. The initial import runs on an empty database. The [runbook](docs/runbook.md) covers the equivalent Docker settings and lifecycle.

For a live AI test, set `LLM_API_KEY`, `LLM_MODEL` and its two billing rates. The settings are read on the server. Restart and start a new comparison before clicking **Classify with AI**. Native runs write AI metadata to the repository-root `logs/ai-runs.jsonl` by default. Docker bind-mounts that same root `logs/` directory to `/app/logs`. Keep raw logs local.

## Build the Windows installer

On a Windows build machine with Inno Setup 6, run from the repository root:

```powershell
python -m pip install pyinstaller -r src/importer/requirements.txt
powershell -ExecutionPolicy Bypass -File installer/build.ps1 -Version 0.1.0
```

The build bundles the exact Node runtime used during packaging, the Nuxt production build, a Python-based launcher and importer, prompts and sample data. The setup file is written to `dist/`. The [release workflow](.github/workflows/release.yml) builds it from a version tag. Verify the released installer and first-run administrator setup on a clean Windows 10 or 11 machine.

| To change | Files |
| --- | --- |
| Import and snapshot storage | `src/importer/legacy.py`, `src/server/lib/snapshot.mjs` |
| Costing and FX | `src/server/lib/costing.mjs` |
| Roles, validation and workflow | `src/server/lib/accounts.mjs`, `http.mjs`, `validation.mjs`, `workflow.mjs` |
| Migrations and audit | `src/server/lib/store.mjs` |
| Pages and AI | `src/app/components/`, `src/server/lib/ai.mjs`, `prompts/reason-themes-v1.txt` |
| Deployment and packaging | `src/Dockerfile`, `src/docker-compose.yml`, `installer/` |

## Change and publish

Work on a branch and review changes in a pull request. Before pushing, run `git ls-files | Select-String '(^|/)\.env$'` and `git grep -nI -E 'sk-[A-Za-z0-9_-]{20,}'`. Both should return no matches. Review screenshots and logs, and keep credentials, the full course exports, SQLite files and build artefacts outside Git.

Run `python submission/evidence.py init .data/evidence` from the repository root to create local cost and evaluation worksheets. [Cost workflow](submission/cost_estimate.md) · [Evaluation workflow](submission/evaluation.md)
