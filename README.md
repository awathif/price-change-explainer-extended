# Price Change Explainer Extended

Suppliers submit prices and reasons to Randicor Epic Sdn Bhd. Item managers review quotes, and procurement can see how effective approved prices change product costs.

**Author** awathif

## Which scenario fits you?

This is Scenario 2: a new supplier price submission system that the company has to roll out and adopt. If your company is not ready to roll out and adopt a new system and needs a workaround on its existing files, go to [Price change explainer](https://github.com/awathif/price-change-explainer) (Scenario 1).

## Problem

Randicor Epic Sdn Bhd builds finished products from 15 to 20 purchased items each. A few items come from one fixed supplier. Most come from several suppliers, both local (quoting in MYR) and overseas (quoting in different currencies).

Suppliers email their new price lists near the end of the year for the next year, and sometimes mid-year when something big happens. The item manager keeps one master price list in Excel for each item, with every supplier's price history, and jots down the reason each supplier gives for a price going up or down.

When a product's price increases, distributors and customers ask why. Whenever a supplier updates a price, the item manager has to update the item's latest price in the master price list, with the reason the supplier gave. Last year's BOM cost survives only in the Old Product Bom sheets. Today, to answer the question, procurement has to:

    1. download a copy of the new BOM from SAP
    2. compare it with last year's BOM in the Old Product Bom folder
    3. find which items changed price, up or down
    4. open the price list of each of those items and read this year's (2026) supplier remarks to justify the new price
It is slow.

## What it does

- Gives suppliers access to their assigned items and submission history. Requires a reason, flags large movements and retains approval or rejection history.
- Gives item managers an approval queue and a CSV of effective prices for manual SAP entry. Administrators manage accounts and refresh the legacy snapshot.
- Shows the prior-year BOM, current SAP BOM, and approved-price projection together. The displayed reasons trace to a dated submission or historical workbook row.
- Keeps accounts, sessions, workflow and audit records in SQLite. The production configuration and Windows launcher use the same Nuxt server routes. The AI explanation is optional and has a source-based fallback.

## Install and use on Windows

1. Download the Windows setup executable from [Releases](https://github.com/awathif/price-change-explainer-extended/releases). Run it and follow the wizard. For your own verified unsigned build, Windows SmartScreen may require **More info → Run anyway**.
2. Open the new shortcut. In **First-run setup**, enter your own OpenAI API key. Browse to the SAP exports and company workbook folders, or click **Use sample data**.
3. Click **Test key**. After verification, click **Save and start**. On the first launch, also choose the administrator name, email and password. Keep the launcher open while using the browser.

    ![First run popup](docs/popup.png)

Your settings live in `%APPDATA%\Price Change Explainer Extended\settings.json`. The local SQLite database is stored in the same folder. Use Windows **Installed apps** to uninstall. The uninstaller asks whether to remove your data.

| If this happens | Try this |
| --- | --- |
| The page does not open | Keep the launcher open. Open the address it displays. |
| The key is rejected | Check the key, model, network and provider account billing in **Settings**. |
| The usual port is busy | Use the alternate loopback address shown by the launcher. |
| A folder is rejected | Select the directory with the SAP reports and the company directory containing the workbook subfolders, or try the sample. |

## Demo video

https://github.com/user-attachments/assets/c3901256-0655-4457-af25-5a1f8f0fdd7c

## Architecture

![Scenario 2 data flow from SAP and supplier quotes through approval to costing and manual SAP handoff](docs/architecture.png)

[Architecture, data flow and route permissions](ARCHITECTURE.md)

## Run from source and operate

Use Node.js 24.15+ on the Node 24 release line and Python 3.12 on Windows for native development. Follow [DEVELOPING.md](DEVELOPING.md) for native startup and tests and the [operator runbook](docs/runbook.md) for Docker, health checks, backup, restore and troubleshooting.

The earlier local run passed the Nuxt production build, type check, browser sign-in and role workflow with a mock provider. The backup test recovered the approved submission. One local sample run measured **178 ms p95 for 20 concurrent authenticated comparison requests**. Reproduce the measurements on the target PC and record its configuration. Live Docker with SAP inputs, clean Windows installation and release CI require separate verification.

## Example

The fictional sample includes **Rice Cooker 1.8L (200001)**. As administrator, create a supplier account linked to **Anggun Packaging SDN BHD**, an item manager, and a procurement account. Use invented account details and distinct passwords. Select **Silicone Seal Ring (100005)** for the quote. Enter **MYR 1.50 per 1 unit** with an effective date on or after the displayed SAP costing date and a reason such as **Plastic resin costs increased**. Approve the submission and compare the rice cooker on its effective date. Before a submission takes effect, sample approved pricing equals SAP’s **MYR 61.6005**.

## Production readiness

Run the production build and automated tests from `src`:

```powershell
cd src
npm.cmd run build
npm.cmd run typecheck
npm.cmd test
```

npm.cmd test also runs a production build before the test suite. To start the built server and check its health:

```powershell
npm.cmd start
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

The health response should report status: ok and database: ok. The automated workflow runs lint, type checking, tests, and a high-severity production dependency audit on pushes and pull requests. Check the GitHub Actions runs for the latest hosted CI result. Previous local validation passed lint, type checking, production build, and the workflow tests. Tests include a backup-and-restore journey.

For Docker operations, backup, restore, and recovery instructions, see the operator runbook. Email delivery and direct SAP updates are not implemented: notifications stay in the portal, and approved prices are handed off through a CSV for an SAP operator to enter and verify. AI classification uses a live provider only when configured; automated tests use a provider stand-in.

[Runbook](docs/runbook.md)

## Time saved

This illustrative estimate assumes an 18-component BOM, eight items to investigate and three quote submissions. Actual time varies with the number of quotes and the quality of supporting evidence. Application times below are estimates, not timed user-study results.

| Step | Manual estimate | Estimated with application |
| --- | ---: | --- |
| Receive, identify and register quotes (3 submissions) | 4 min each = 12 min | 2 min each = 6 min |
| Check the reason and approve a quote (3 submissions) | 3 min each = 9 min | 2 min each = 6 min |
| Retrieve and compare the 18-component BOM | 10 min | 3 min |
| Find reasons across 8 items and prepare the explanation | 10 min | 5 min |

**Estimated total:** 51 min manually versus 20 min with the application. **Estimated time saved: 31 min (about 61%)** per example workflow, calculated as `(51 - 20) / 51 × 100`. The application estimate assumes supplier self-entry, one manager review per quote and a single BOM comparison; validate it by timing a real workflow before using it as a measured result.

## Cost estimate
The recorded gpt-6-luna run log contains 7 validated calls (2026-12-07 and 2026-12-08 UTC), averaging 415.14 input tokens and 214.14 output tokens per call. At the OpenAI pricing checked on 2026-12-08—$0.10 per million input tokens and $0.50 per million output tokens—the estimated cost is $0.0001486 per question. At 100 questions per month (about five per workday), that is approximately $0.0149/month. This is a token-based estimate, not a billing-dashboard reconciliation. See the cost estimate and evidence.

[Cost estimate](submission/cost_estimate.md)

## Evaluation
A live pilot compared gpt-5.6-luna and gpt-6-luna on the three built-in sample products, using the same prompt and costing date. Both models’ validated theme sets matched all 15 expected theme labels across those cases; no extra theme labels or fallbacks were recorded. 

[Two-model evaluation instructions](submission/evaluation.md)

## Security
Passwords are hashed, sessions use HTTP-only cookies, and routes enforce server-side roles. Enable secure cookies behind HTTPS. The project uses in-app statuses, a local Docker deployment and a CSV handoff. Account provisioning uses the portal. Cloud hosting, email delivery and direct SAP updates are outside the demonstrated workflow.

## Assumptions, risks and limits

SAP is read through exported files. The app uses the imported costing date’s exchange rates for projections and gates projections on baseline reconciliation. A supplier’s prior quote may be available only to the price report’s displayed precision, so a replacement impact can be an estimate. Dates take effect on the calendar day in Kuala Lumpur. Pending and rejected quotes have no costing effect. The answer should not be trusted for the hardcase like no reason or blank row as there is not enough information.

## Improvement plan

First, I would pilot the workflow with one product family and two willing suppliers. One item manager would own approval and track the CSV handoff, and a named SAP operator would confirm that each entered price appeared in the next export. Suppliers that still email would use the existing process during the pilot. I would record mismatches and turnaround time before expanding the rollout, then agree on a supplier onboarding plan and an operational retention policy.

## AI assistance and licence

Codex and Copilot assisted with implementation, tests and documentation.

## License
MIT License. See [LICENSE](LICENSE).
