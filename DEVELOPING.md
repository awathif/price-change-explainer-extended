## Run from source

Use Windows 10/11 with Node.js 24.15 or newer in the 24.x line, Python 3.12, and Docker Desktop for the production deployment.

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
Set-Location src
npm.cmd ci
npm.cmd run start
```

The app opens on a loopback address. For the Docker production deployment, configure `.env` and run:

```powershell
docker compose --env-file ..\.env up -d --build
curl.exe http://127.0.0.1:3000/api/health
```

The tests use a stand-in AI endpoint and do not call the paid provider:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd audit --omit=dev --audit-level=high
```

Never commit `.env`, keys, passwords, production databases, or company files. The Windows launcher stores user settings and its local SQLite database under `%APPDATA%\Price Change Explainer Extended\`. It only reads the selected SAP exports and company workbooks.

Work on a feature branch and merge through a pull request. Run lint, typecheck, tests, and the production dependency audit before pushing.

## Build and release the Windows installer

The installer is built on Windows. The build needs Node.js 24, Python 3.12, PyInstaller, the Python importer requirements, and Inno Setup 6. The release workflow installs these on a Windows runner, builds the self-contained launcher and Nuxt app, and attaches `PriceChangeExplainerExtended-Setup-<version>.exe` to a GitHub Release when a `v*` tag is pushed:

```powershell
python -m pip install pyinstaller -r src\importer\requirements.txt
choco install innosetup --yes --no-progress
.\installer\build.ps1 -Version 0.1.1
```

The installer includes the small, fictional `sample_data` fixture, not the legacy system image or a user's configured folders. Installing an update keeps `%APPDATA%` settings and data. Uninstalling asks whether to remove that data, defaulting to **No**. Test the installer on a clean Windows machine before using it with real data.

The local build stops if `sample_data/` contains any uncommitted changes or untracked files. This is a safeguard against accidentally bundling local company data; use the clean, committed sample fixture for a release build.

Push a version tag to start the automated release:

```powershell
git tag v0.1.1
git push origin main
git push origin v0.1.1
```

The workflow in `.github/workflows/release.yml` creates the release and uploads the installer. No API key or password is required by the build.

Working rules: work on a branch and merge through a pull request, commit small, never commit .env, installer files, a key or the company's files, and run the two checks in section 2 before you push. A pull request says what changed and how you checked it.

Where things live: a table of the main changes a developer may want to make, and the file to edit for each (for example the prompts, the cleaning code, the costing rule, the page, the permissions, the installer scripts).