# AI usage and cost estimate

The `logs/ai-runs.jsonl` run log records **7 validated questions** for **gpt-6-luna**, run on **2026-12-07 and 2026-12-08 (UTC)**. The OpenAI [API pricing page](https://developers.openai.com/api/docs/pricing/) lists standard short-context rates of **$0.10 per million input tokens** and **$0.50 per million output tokens** for this model; checked **2026-12-08**.

| Question | Input tokens | Output tokens | Estimated cost (USD) |
| --- | ---: | ---: | ---: |
| 1 | 366 | 186 | 0.0001296 |
| 2 | 456 | 236 | 0.0001636 |
| 3 | 366 | 185 | 0.0001291 |
| 4 | 366 | 191 | 0.0001321 |
| 5 | 456 | 241 | 0.0001661 |
| 6 | 440 | 225 | 0.0001565 |
| 7 | 456 | 235 | 0.0001631 |
| **Mean** | **415.14** | **214.14** | **0.0001486** |

Cost uses `(input tokens × $0.10 + output tokens × $0.50) / 1,000,000`, assuming standard, non-cached short-context usage. At **100 questions/month**—one procurement user reviewing about five price changes per workday over 20 workdays—the estimated monthly cost is **$0.0149**.

`reservedMicroUsd` in the run log totals **5,998 micro-USD**; usage and published rates estimate **1,040.1 micro-USD** for these calls. This difference is expected: `reservedMicroUsd` is a conservative pre-call budget reservation (including a maximum-output allowance), not provider-reported spend. The log does not include billing-dashboard charges, so the estimate is token-based rather than invoice reconciliation.
