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

How to run the production build, the health check, how to run the tests and the CI status, backup and
restore, a link to `docs/runbook.md`, and what is simulated (for example email).

## Time saved

The manual column assumes an 18-component BOM, eight items to investigate and three quote submissions associated with the example. Review time varies with the number of quotes and the evidence supplied.

| Step | Manual estimate | Measured with application |
| --- | ---: | --- |
| Receive, identify and register quotes | 4 min per submission | Time for supplier entry and submission |
| Check the reason and approve a quote | 3 min per submission | Time the item manager spends on each review |
| Retrieve and compare BOMs | 10 min | Time to select and re-cost the product |
| Find reasons and prepare the explanation | 10 min | Time to open evidence and review the summary |

Multiply the per-submission figures by the number of submissions, then add the query steps. State the measured total, savings in minutes, and percentage saved using the manual total as the denominator.

## Cost estimate
Model, tokens per question, price with source and date, cost per question and per month.

[Cost evidence and script](submission/cost_estimate.md)

## Evaluation
Test questions, reasons found, reasons made up, models compared, errors explained.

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
