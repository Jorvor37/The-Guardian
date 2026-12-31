# Guardian workflow fork

Run `./scripts/start.ps1` in PowerShell and open http://127.0.0.1:4311. The research dashboard is also available at /index.html.

The overview supports single-pass and iterative login repairs through Codex or installed Qwen profiles. Codex preflight sends a short live model probe, cached for five minutes. Both paths use the independent local Qwen reviewer. The dedicated Qwen workflow page runs one defined Juice Shop v20.2.0 login-query repair case using local Docker Desktop, PowerShell 7, Git, and Ollama with qwen2.5-coder:14b-instruct-q4_K_M. Assessment inspects the pinned source. Qwen proposes SQL and its binding option. A fixed validator checks the statement and option, assembles the handler, and runs the five functional checks in a fresh container with networking disabled. Attempts, usage, feedback, and decisions persist in the fork's local database. The model request format differs from the earlier seed experiment.

Each run has an isolated Git repository and a local bare review remote under .guardian-data/framework. A successful validation pushes the repair branch there and opens a local merge request showing the diff and evidence. Approval applies only to the displayed commit and updates that run's local main branch. Requesting changes consumes the remaining attempt budget. A service interruption ends an active run as unresolved.

Run `node --experimental-sqlite --test tests/framework-review.mjs` for the isolated approval test and `node --experimental-sqlite tests/smoke.mjs` for the inherited dashboard checks.

## Original project documentation

# The Guardian — local research workspace

This is the first local Guardian control workspace built from the desktop handoff. It binds only to `127.0.0.1` and stores run metadata under `.guardian-data/`. The original Juice Shop reference checkout remains outside this project and was not modified.

## Current boundary

The dashboard, SQLite persistence, ordered event log, replayable event stream, prompt draft, exports, provider discovery, preflight records, and synthetic controller demo work locally. The existing TokenMeter repository is integrated through a small Python bridge and a dedicated synthetic end-to-end check. Research runs are preflight-only: this build has no research dispatcher or candidate validator, approved executable vulnerability cases, held-out suite, or model invocation path. The pinned Juice Shop target and a draft SQL-injection case now run on an internal Docker network; the baseline oracle confirmed the draft exploit against the pinned image. This is a local setup check, not an approved research result. Synthetic checks never touch the target or a real model and stay outside research comparisons.

The meter source is pinned to `pianphatikul-pho/token-meter` commit `4a21f28f74092f3113a5e2d0a01fa38565db823c` (v2.0.0). Guardian bundles a private Python 3.14.10 embeddable runtime so the bridge does not depend on the Windows Store Python shim or a global install. The runtime archive came from [Python.org](https://www.python.org/downloads/release/python-31410/) and was checked against the published SHA-256 before extraction. See [integration provenance](integrations/tokenmeter/PROVENANCE.md).

## Prerequisites and launch

- Windows 11 and Node.js 24 or newer. Verified on this desktop with Node `v24.22.3`.
- The app includes CPython `3.14.10` embeddable runtime and TokenMeter's standard-library-only bridge; no Python install or npm packages are required.
- No npm packages are required. The app uses Node built-ins, including the experimental `node:sqlite` module, enabled with `--experimental-sqlite`.

In PowerShell:

```powershell
cd "C:\path\to\The-Guardian"
node --experimental-sqlite .\server.mjs
```

Open [http://127.0.0.1:4310](http://127.0.0.1:4310). To run it in the background, use:

```powershell
.\scripts\start.ps1
```

Then check or stop it with:

```powershell
.\scripts\health.ps1
.\scripts\stop.ps1
```

Set a different port for a one-off process with `$env:PORT = '4311'`; that value affects only the current PowerShell session. Start and stop scripts verify the recorded process command line before acting. Logs and the PID file go under `.guardian-data/`.

## Using the workspace

1. Check the application profile and local service status under **System & requirements**. The source is pinned to Juice Shop v20.2.0, commit `5658473cf8814459bf89000ce373b20ed0b4eb37`; its Linux amd64 image digest is pinned in the profile and was pulled and run for the isolated baseline check.
2. Select a method and a requested model profile. Availability is shown from local executable and Ollama checks; unknown authentication or model access stays unknown.
3. Use **Check research readiness** to see blockers. **Create research run** records a failed preflight when required infrastructure is absent; it does not dispatch work.
4. Use **Run synthetic demo** to exercise durable job state, event replay, and scoped cancellation. This is not a security test and does not produce research results.
5. On **System & requirements**, run **Run synthetic end-to-end check** to exercise Guardian → TokenMeter → the upstream local stand-in server → TokenMeter's SQLite ledger → Guardian's persisted record. The stand-in's reported counts are fabricated, labelled synthetic, and excluded from research. The check also confirms that TokenMeter refuses a request once its budget is exhausted without sending that request to the server.
6. Edit the starting repair guidance under **Feedback loop & prompt memory** and provide a revision reason. Each save creates an immutable version; a research run snapshots the selected version. It is not sent by the synthetic fixture.
7. Export run records as JSON, CSV, or Markdown. Synthetic meter checks appear separately in JSON export. A failed or incomplete run is not a security result; empty findings mean no data.

To repeat the draft baseline oracle manually, start Docker Desktop and run `.\scripts\pilot-target.ps1 -Action start`, then `.\scripts\run-pilot-case.ps1 -Mode baseline`, and stop it with `.\scripts\pilot-target.ps1 -Action stop`. The target has no host-published port. The case runner joins only the target's internal network and mounts its test file read-only in a separate, resource-limited container. Candidate mode is intentionally unavailable until a separate candidate target and reviewed evaluation suite exist.

## Current desktop checks

| Component | Observed |
|---|---|
| Node.js | `v24.22.3` |
| Git | `2.56.0.windows.2` |
| Codex CLI | `0.171.0-alpha.13`; logged in through ChatGPT; account plan reports Plus; no model smoke test performed |
| Claude Code | Not found on PATH |
| Ollama | `0.40.16`; all three requested Q4_K_M profiles installed and metadata-verified; existing `qwen3:14b` retained |
| Docker | Docker Desktop `4.100.0`, Engine `29.9.3`, Compose `5.7.1`, Linux amd64 engine; WSL 2 is available; Guardian's launcher adds the per-user Docker CLI directory for child-process discovery |
| Python / npm | System Python resolves to Windows Store shim; app uses bundled CPython `3.14.10`; npm not found |
| C: free space | About 746 GiB at last check |
| GPU telemetry | `nvidia-smi.exe` not found at its standard path; hardware details remain user-provided and unmeasured here |

Ollama reports these exact installed artifacts: `qwen2.5:14b-instruct-q4_K_M` (14.8B, Q4_K_M), `qwen2.5-coder:14b-instruct-q4_K_M` (14.8B, Q4_K_M), and `qwen3:30b-a3b-q4_K_M` (30.5B, Q4_K_M). The fixture test uses the upstream stand-in and does not call any installed model; inference behavior and GPU allocation remain unverified. The existing `qwen3:14b` was retained and is not used as a substitute. The signed-in ChatGPT account reports Plus in the Codex usage state; this confirms the plan, not access to any particular model. The upstream TokenMeter supports local Qwen pre-call refusal and per-request output capping, but input usage is charged after a reply, so one call can overshoot the aggregate budget. Its Codex and Claude Code adapters record reported usage but do not enforce a hard aggregate token limit inside a CLI invocation. See [provider capability matrix](docs/provider-capability-matrix.md), [TokenMeter README](https://github.com/pianphatikul-pho/token-meter/blob/4a21f28f74092f3113a5e2d0a01fa38565db823c/README.md), [Python 3.14.10 release](https://www.python.org/downloads/release/python-31410/), [OpenAI reasoning models](https://developers.openai.com/api/docs/guides/reasoning), [Claude Code CLI reference](https://code.claude.com/docs/en/cli-reference), [Ollama chat API](https://docs.ollama.com/api/chat), and [Juice Shop releases](https://github.com/juice-shop/juice-shop/releases).

## Data and recovery

SQLite schema versions 1–3 are in `migrations/`. The app uses WAL mode, writes each event with a monotonic sequence number, and replays events after a supplied cursor. Prompt changes form an append-only revision chain, and runs retain the exact starting instruction version. Credential-like prompt values are rejected. TokenMeter keeps its own usage and budget ledger in `.guardian-data/tokenmeter-ledger.sqlite`; Guardian stores a concise fixture-run summary in `guardian.sqlite`. On startup, unfinished work is marked `interrupted`; it is not restarted automatically. Runtime data is ignored by Git; the pinned integration source and Python runtime are part of the local app package.

For isolated smoke checks, set `GUARDIAN_DATA_DIR` to a temporary directory. Do not delete `.guardian-data` if you want to preserve local run history and prompt drafts.

### Independent final evaluation

After candidate freeze, Guardian runs a fresh baseline and candidate with a separate fixture, then asks local Qwen2.5-14B-Instruct to review only the changed source. The repair model cannot see the final fixture or reviewer output. The dashboard exposes observations and counts for five allowed policies, two credential-denial checks, matched regressions, container privileges, services and listeners. Unresolved reviewer concerns or runtime changes stop promotion. Model comments require corroboration before they count as confirmed weaknesses. The evaluator measures request latency, token usage, final evaluation time, host utilization and sampled GPU-board energy. The PDF's full SQL-injection repair criterion also needs matched external evaluation evidence.

To score existing external security observations, use `node workflow/import-observations.mjs RUN_DIRECTORY OBSERVATIONS_JSON`. The JSON must contain commit, baselineHash and candidateHash (SHA-256 of the two handlers), evaluator, and a tests array with unique id, evidence reference, baseline and candidate outcomes. Allowed outcomes are violation, prevented, and incomplete. The dashboard displays the imported rate separately. Importing observations does not change approval status.


[Published experiment results and approved patches](results/README.md)
