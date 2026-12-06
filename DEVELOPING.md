developer instructions (section 4), including how to build the installer

Getting the code: git clone <repo-url>. To suggest a change to someone else's repository, fork it on GitHub, clone your fork and open a pull request.

Run it from source (developers only; users use the installer). Say which versions are needed (Scenario 1: Python; Scenario 2: Node.js 20 or later, Docker for the production deployment). Give the steps for Windows PowerShell.

Copy the settings template and fill in your key. Never share this file:

Copy-Item .env.example .env

Install what the project needs, then start it. Give each command, and the address to open.

Point it at the folders that hold the legacy system's export files and the company's Excel files, or at sample_data/.

Tests: the command that runs them. They must pass without calling the AI service (use a stand-in model) so they cost nothing. Scenario 2: this is the command that CI runs.

Build the installer: follow installer/ and section 3.5; test the result on a clean machine (section 7).
How the installer is built (belongs in DEVELOPING.md)
The installer is built on Windows; a PyInstaller build does not cross-compile.
A GitHub Actions workflow .github/workflows/release.yml runs on a v* tag, builds on a Windows runner and uploads the file to the Release. It is required for Scenario 2 and recommended for Scenario 1; if you build by hand, say so in DEVELOPING.md and attach the file to the Release yourself.
Suggested tools: PyInstaller (Python runtime), Inno Setup (Windows installer), the Node.js runtime with Nuxt's production build for Scenario 2. Any equivalent tool is fine if it meets sections 3.2 and 3.3.

Working rules: work on a branch and merge through a pull request, commit small, never commit .env, installer files, a key or the company's files, and run the two checks in section 2 before you push. A pull request says what changed and how you checked it.

Where things live: a table of the main changes a developer may want to make, and the file to edit for each (for example the prompts, the cleaning code, the costing rule, the page, the permissions, the installer scripts).