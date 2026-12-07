# Two-model evaluation worksheet

Compare two model configurations using the same case IDs, exports and expected answers. The grader should be able to trace the expected facts to the source files and reproduce the comparison. The results below require your live runs and review.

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

1. Run all cases using one configured model. Record the actual model and restart the app after changing it. Run the same cases with a second available Chat Completions model. Use the correct billing rates in `.env` for each model. Keep approved submissions and the projection date fixed between runs. Avoid changing the exports, prompts or eligible evidence between the two runs.
2. Enter one `observations.csv` row per case and model. In `shown_ids`, enter the expected IDs actually supported in the answer. Assign a new ID such as `C01-U1` for any unsupported claim and explain it in `notes`. Verify citations and totals independently. Use `pass`, `fail` or `na` for each check. Record `ai` or `fallback` from the portal status so you can report which responses used the provider.
3. Score the worksheet. The script compares your reviewed IDs and counts reasons found, missed and unsupported along with citation failures, total failures and fallback cases. It does not judge free-text claims automatically.

```powershell
python submission/evidence.py evaluate .data/evidence
```

## Record the result

| Model | Cases | Reasons found | Reasons missed | Unsupported reasons | Citation failures | Total failures | Fallbacks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Model A | Pending live measurement | | | | | | |
| Model B | Pending live measurement | | | | | | |

Publish the questions and verified expectations, with a short explanation of every miss or unsupported claim. Discuss ambiguous supplier matches and cases where a verified source is too vague. Identify the holdouts, record the export date, and distinguish model responses from the source-based fallback. Keep private workbook extracts, unpublished customer or supplier details, and keys outside Git. [Cost and log worksheet](cost_estimate.md)
