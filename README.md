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

## Install and use (user copy)
Download the installer from the Releases page (link), run it (Windows: More info, Run anyway), open the system,
enter your key and select the two folders (or press Use sample data) on first start. Screenshot of the pop-up.

<Short, with a screenshot of the pop-up, for a person who has never programmed:
Download the installer from the Releases page (link).
Run it and follow the screens (the "More info, Run anyway" note).
Open the system from the Start menu or the desktop icon.
First time only: paste your key, select the two folders or press Use sample data (Scenario 2: create the first administrator), press Save and start.
Use it: Scenario 1, choose a product and read why its price changed. Scenario 2, sign in; a supplier submits a price, the item manager approves it, and procurement reads the explanation.
Also in the README: what the system is and who uses it; the fact that the key is the user's own and the AI service charges that account (quote your cost per question from submission/cost_estimate.md); where the data lives; how to uninstall; and troubleshooting ("the page does not open", "key rejected", "port in use", "folder not accepted").>

## Demo video
<paste the video link here, on its own line (see step 6)>

## Architecture
Diagram of the data flow: what comes from the legacy system and what is new.
![Architecture](docs/architecture.png)

## Run from source (developers)
Full steps are in `DEVELOPING.md`. In short:

1. Prerequisites: <versions>
2. Install: <commands>
3. Settings: copy `.env.example` to `.env` and fill in your own values.
4. Data: <which exported files are needed and which folder to put them in>
5. Start: <command, and the address to open>
6. Scenario 2 only: <the test supplier accounts you created (fake names and passwords)>

## Example
One real question, the answer shown, and where each reason came from (a screenshot is fine). Scenario 2: also one submission and the answer it produced.

## Production readiness (Scenario 2)
How to run the production build, the health check, how to run the tests and the CI status, backup and
restore, a link to `docs/runbook.md`, and what is simulated (for example email).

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
