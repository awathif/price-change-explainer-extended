# Scenario 2 architecture

![Legacy imports, supplier submission and approval, Nuxt costing and the CSV handoff](docs/architecture.png)

## Read-only inputs

| File | Used for |
| --- | --- |
| `SAP_EXPORT_BOM.csv` and `SAP_EXPORT_COSTED_BOM.csv` | BOM structure, quantities, costing date, unit costs, line values and the SAP subtotal |
| `SAP_EXPORT_PRICE_CONDITIONS.csv` | Supplier/item links, conditions, quote currency, units and validity dates |
| `SE16_MARA.txt`, `SE16_LFA1.txt`, `SE16_TCURR.txt` | Material and supplier identities and dates for MYR exchange rates |
| `Old Product Bom/OldBOM_*.xlsx` | Prior-year BOM lines, prices, quantities and supplier evidence |
| `price_lists/PriceList_*.xlsx` | Supplier quote history and original remarks with their workbook, sheet and row |

The integration reads folders alongside SAP. It never connects to the legacy database.

## From a quote to an approved price

| Step | Code | Data and checks |
| --- | --- | --- |
| 1. Import | `src/importer/legacy.py`, `src/server/lib/snapshot.mjs` | Validates file formats and parses a new snapshot. Stores it in the portal’s own SQLite database. Unknown items and suppliers appear in import warnings. |
| 2. Sign in | `src/server/lib/accounts.mjs`, `http.mjs` | Checks bcrypt hashes, applies login and account limits, and sets an HTTP-only, same-site session cookie. The server checks the role on each protected route. |
| 3. Submit | `src/app/components/SupplierWorkspace.vue`, `src/server/lib/workflow.mjs` | Checks the supplier’s item assignment, exact decimal amount, currency, price unit, effective date and reason. Stores the pending quote and audit event. |
| 4. Review | `src/app/components/ManagerWorkspace.vue`, `src/server/lib/workflow.mjs`, `store.mjs` | Validates a pending → approved/rejected transition and review reason. Records the action and schedules approved prices. Audit rows are append-only through the app. |
| 5. Re-cost | `src/server/lib/costing.mjs`, `workflow.mjs`, `ProcurementWorkspace.vue` | Uses the SAP export precision to check the baseline, then applies eligible prices on the chosen date. Shows the prior-year, SAP and projected costs in MYR with the relevant citations. |
| 6. Explain | `src/server/lib/ai.mjs`, `prompts/reason-themes-v1.txt` | The server classifies evidence into candidate themes. Only generated IDs and eligible theme labels are sent to OpenAI. It validates the returned labels, renders the summary from the report, and falls back to source evidence when necessary. |
| 7. SAP handoff | `src/server/lib/workflow.mjs` | The manager downloads the effective approved prices CSV. An authorized SAP operator enters the prices and verifies them against refreshed exports. Administration then re-imports the snapshot. |

The costing rule converts quote price per unit to MYR using SAP’s costing-date rates, averages supplier prices per component, and extends by BOM quantity. It uses the exported baseline to account for rounded supplier condition prices and flags unresolved precision. Effective dates use Kuala Lumpur calendar dates. Audit and submission timestamps are stored as UTC instants.

## Browser endpoints

| Endpoint | Access |
| --- | --- |
| `GET /api/health` | Public, status only |
| `GET/POST /api/session` | Public session lookup and rate-limited sign-in |
| `POST /api/logout` | Signed-in account |
| `GET/POST /api/supplier` | Supplier’s own items and history, or submit a quote |
| `GET/POST /api/manager`, `GET /api/export` | Item manager queue, decisions and effective-price CSV |
| `GET /api/admin`, `POST /api/admin/accounts`, `POST /api/admin/disable`, `POST /api/admin/import` | Administrator account and import operations |
| `GET /api/products`, `GET /api/comparison`, `POST /api/explain` | Procurement selection, costing and optional AI answer |

The server applies schema validation, JSON body size limits, request limits and security headers. The provider key stays in server settings. The browser sees the source evidence needed for its role. AI calls have timeouts, permitted retries, a per-user attempt limit and a daily reservation cap.

## Deployment layouts

| Layout | Runtime | Settings and state |
| --- | --- | --- |
| Source | Native Node and Python, or Docker from `src/` | Repository-root `.env`. Native SQLite defaults to `src/.data/procurement.sqlite`. Docker uses a persistent volume at `/app/data` and read-only mounts for legacy inputs. |
| Windows installer | Bundled Node, Nuxt output and Python launcher/importer on loopback | `%APPDATA%\Price Change Explainer Extended\settings.json` and `procurement.sqlite`, plus an AI run log in the same folder. |

[Operator runbook](docs/runbook.md)
