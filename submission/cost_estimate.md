# AI cost estimate worksheet

Use measured live calls from your evaluation. Record each pricing date, model, and expected monthly volume. Keep raw logs and worksheets under `.data/`. This report is ready to fill after the live runs.

## Collect the usage

1. From the repository root run `python submission/evidence.py init .data/evidence`. This creates four CSV worksheets. It preserves existing worksheets.
2. For each model, run the same test questions one at a time. Check the mode after clicking **Classify with AI**. For a native server use `src/logs/ai-runs.jsonl` or a private `AI_LOG_PATH` set in `.env`. Docker writes into `src/logs/ai-runs.jsonl` on the host.
3. Copy the raw AI log into `.data/evidence/` using a distinct name for each model or session. Use a text editor with line numbering to identify physical lines. In `calls.csv`, add one row per question and model. Use `case,model,log,start,end`, with log paths relative to the worksheet folder. The start and end are one-based and inclusive. Include all attempts for the question in its range. If the app made no provider call, leave the last three fields empty.
4. Fill in `rates.csv` with the dated prices in **USD per million input/output tokens** and a whole-number monthly volume. Use the same volume for both models when comparing them. Explain how many procurement users or questions per week the volume represents. [OpenAI pricing](https://platform.openai.com/pricing/)

```powershell
python submission/evidence.py cost .data/evidence --sanitized-log logs/evaluation-usage.jsonl
```

The command prints measured input and output tokens per question, known cost per question and estimated monthly cost. It places only allowlisted call metadata in the optional output log. Inspect that log before publishing. For older log entries without a model field, the script uses the model you recorded in the manifest. The cost calculation uses `(input × input rate + output × output rate) / 1,000,000`. Requests that lack usage are marked partial and excluded from the average. A recorded no-call fallback counts as zero. Explain these cases and compare observed charges with the provider dashboard for the same test window, allowing for retries or other traffic. Explain differences above about 20%.

## Record the result

| Model | Run date | Questions | Pricing date | Mean USD/question | Questions/month | Estimated USD/month |
| --- | --- | ---: | --- | ---: | ---: | ---: |
| Model A | Pending live measurement | | | | | |
| Model B | Pending live measurement | | | | | |

Keep `logs/evaluation-usage.jsonl` and a token-per-question excerpt or table in the submission. Describe any usage gaps and use your actual measurements in the README. The Windows launcher’s key-verification probe is separate from a procurement answer.
