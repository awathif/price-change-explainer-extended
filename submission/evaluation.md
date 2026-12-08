# Two-model evaluation: gpt-5.6-luna vs gpt-6-luna

Compare two model configurations using the same case IDs, exports and expected answers. The grader should be able to trace the expected facts to the source files and reproduce the comparison. Formal scores require prepared gold cases and human review.

## Prepare the expected answers

From the repository root run:

```powershell
python submission/evidence.py init .data/evidence
```

In `gold.csv`, fill one row per case using the product, question, holdout flag, expected reason IDs and source notes. Use **five or more actual questions**. Choose at least one product you have never used during implementation or calibration, with a prior BOM and enough evidence to review. Mark it `holdout=yes`. Write expected results before calling either model. Keep the sample as a smoke-test case or an explicitly identified calibration example.

| Suggested case | What to verify manually before running the app |
| --- | --- |
| Clear rise | Check the SAP subtotal, prior subtotal, one increase and its source. |
| Decrease or offset | Find a negative component contribution even if the finished product rose. |
| Several suppliers | Verify each supplier’s remark against its own matching price condition. |
| Blank, vague or conflicting evidence | Verify that the affected reason is missing or disputed. Record an empty expected ID set if there is no eligible explanation at all. |
| Unseen product | Reconcile totals and pick traceable facts from the real exports and workbooks. |
| Approval timing | Compare before and on an approved effective date. Verify the changed value and source submission ID. Include a rejected or pending quote as a control. |

Use short identifiers such as `C01-R1` for distinct reasons. Put the exact supplier and date, quote and file/sheet/row or submission ID in `source_notes`. Separate reason IDs with `|` in `expected_ids`. Record the signed amount and expected source for each case. The AI groups eligible themes. Score the theme with the correct source support, and check exact supplier quotes and approval IDs in the component evidence.

## Run and review

1. Run every case first with **gpt-5.6-luna**, then with **gpt-6-luna**. Set `LLM_MODEL` to the exact model ID in `.env` and restart the app after each change. Use that model's correct billing rates. Keep approved submissions and the projection date fixed between runs. Do not change the exports, prompts or eligible evidence between runs.
2. Enter one `observations.csv` row per case and model. In `shown_ids`, enter the expected IDs actually supported in the answer. Assign a new ID such as `C01-U1` for any unsupported claim and explain it in `notes`. Verify citations and totals independently. Use `pass`, `fail` or `na` for each check. Record `ai` or `fallback` from the portal status so you can report which responses used the provider.
3. Score the worksheet. The script compares your reviewed IDs and counts reasons found, missed and unsupported along with citation failures, total failures and fallback cases. It does not judge free-text claims automatically.

```powershell
python submission/evidence.py evaluate .data/evidence
```

## Preliminary live pilot (not scored)

On 2026-12-08, both models were called once for each of the three built-in sample products, using the SAP costing date 2026-12-01. All six responses were validated by the application. The models returned the same theme groups for every product:

| Sample product | gpt-5.6-luna and gpt-6-luna validated themes |
| --- | --- |
| Rice cooker 1.8L | Materials and components; Labour and wages; Commercial terms and discounts; Duties and tariffs |
| Electric kettle 1.7L | Materials and components; Commercial terms and discounts; Inflation; Labour and wages; Duties and tariffs |
| Blender 1.5L | Duties and tariffs; Materials and components; Labour and wages; Inflation; Currency and exchange rates; Commercial terms and discounts |

These are three pilot/calibration cases, not the required five or more. Source-based expected themes and pilot observations are recorded in the local gitignored `.data/evidence/gold.csv` and `observations.csv`. Both models matched all **15 of 15 expected theme labels** across the three products, with no extra theme labels. This is only theme-set coverage: the run log keeps the aggregate validated theme set, not the model's per-component assignments, so item-level attribution, citations and totals are marked `na` in the observations. It is not a full accuracy score. The call metadata is kept locally in the gitignored `.data/gpt-5.6-luna-pilot.jsonl` and `.data/gpt-6-luna-pilot.jsonl`. The built-in sample contains only these three products, all used in this pilot, so it cannot provide the required five or more cases or an unseen-product holdout. A valid holdout requires an additional product with a prior BOM, current exported BOM/cost, relevant supplier price conditions and source workbooks.

[Cost and log worksheet](cost_estimate.md)
