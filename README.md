# <Project name>

<One sentence: what it does and for whom.>

- Author: <your name>

## Which scenario fits you?
This is Scenario 2: a new supplier price submission system that the company has to roll out and adopt. If your company is not ready to roll out and adopt a new system and needs a workaround on its existing files, go to [Price change explainer](https://github.com/awathif/price-change-explainer) (Scenario 1).

## Problem
Who is affected, how a "why did the price go up?" question is answered today, and what is slow.

## What it does
- Built and working: <list>
- Designed only: <list>

## Install and use (Windows 10/11, 64-bit)

1. Download `PriceChangeExplainerExtended-Setup-<version>.exe` from the [latest GitHub release](https://github.com/awathif/price-change-explainer-extended/releases/latest).
2. Run the installer. If Windows SmartScreen appears, choose **More info**, then **Run anyway**. No administrator permission is needed.
3. Open **Price Change Explainer Extended** from the Start menu or desktop.
4. On first start, enter your own OpenAI API key, choose the SAP export and company workbook folders, and create the first administrator account. Use **Use sample data** to try the included fictional example instead. **Test key** checks the key and selected data before **Save and start** is enabled. The model is under **Advanced**.
5. Sign in as administrator and create supplier, item manager, and procurement accounts. Suppliers submit prices; the item manager reviews them; procurement compares costs and can request an AI-classified summary.

The AI key belongs to you; OpenAI bills API usage to the account that owns that key. Do not share it. The app saves settings and its SQLite database under `%APPDATA%\Price Change Explainer Extended\`; AI call metadata is saved there too, without the key or personal details. Selected legacy folders are read-only inputs and are not changed by the app. The app reads exported files only; it does not connect to the legacy database.

To uninstall, use **Settings → Apps → Installed apps** (or **Apps & features**) and uninstall **Price Change Explainer Extended**. The uninstaller asks whether to also remove your data; the default is to keep it. To remove the data later, delete `%APPDATA%\Price Change Explainer Extended\` yourself.

### Troubleshooting

- **The page does not open:** leave the launcher window open, wait briefly, and use **Settings** to check the selected folders. Restart from the Start menu if needed.
- **The key is rejected:** confirm that it is an API key with access to the selected model and that its account has API billing enabled. Open **Settings**, test the key again, and save.
- **Folder not accepted:** choose the SAP export folder containing the required export files and a company folder containing 1–400 `.xlsx` workbooks. The setup check reports how many products, suppliers, and workbooks it found.
- **Port is in use:** the launcher automatically chooses another available loopback port and opens that address in your browser.

## Demo video
<paste the video link here, on its own line (see step 6)>

## Architecture
Diagram of the data flow: what comes from the legacy system and what is new.
![Architecture](docs/architecture.png)

## Run from source (developers)
Full steps are in [DEVELOPING.md](DEVELOPING.md). In short:

1. Install Node.js 24.15 or later in the 24.x line and Docker Desktop.
2. Copy `.env.example` to `.env`; add your own API key and local settings.
3. Run `npm ci` and `npm run start` from `src`.
4. For the production Docker deployment and sample logins, follow `DEVELOPING.md`.

## Example
One real question, the answer shown, and where each reason came from (a screenshot is fine). Scenario 2: also one submission and the answer it produced.

## Production readiness (Scenario 2)

The developer production deployment, health check, tests, CI, backup and restore steps are in [docs/runbook.md](docs/runbook.md). Email notifications are not configured; account and quote workflow is handled in the portal.

## Time saved
| Step | Before (minutes) | After (minutes) |
| --- | --- | --- |
| ... | ... | ... |
| **Total** | ... | ... |

Time saved: ... minutes (... %). Assumptions: ...

## Cost estimate
Model, tokens per question, price with source and date, cost per question and per month.

## Evaluation
Test questions, reasons found, reasons made up, models compared, errors explained.

## Security
How keys, supplier access or file handling, and prompt injection are handled.

## Assumptions, risks and limits
Include when the answer should not be trusted.

## Improvement plan
Your own discussion: weaknesses of your prototype, changes to the company's way of working, what
comes first, effort and cost, who has to change, and risks.

## AI assistance
Which AI coding assistants you used and for what.

## License
MIT (or Apache 2.0). See [LICENSE](LICENSE).
