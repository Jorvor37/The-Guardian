# Validation report

**Run date:** 22 November 2026  
**Project:** The Guardian local desktop workspace

## TokenMeter integration checks

- Vendored the user-provided TokenMeter v2.0.0 source at commit `4a21f28f74092f3113a5e2d0a01fa38565db823c`; `tokenmeter.py` and `local_test_server.py` match the checkout copies.
- Downloaded Python 3.14.10 embeddable runtime from Python.org, verified SHA-256 `90905e64a840557d8c1bc4f5b74db3d7ee85e3ffb217611cac1c7813acea4159`, and confirmed Python, SQLite, and SSL imports.
- Upstream suite: `python.exe -m unittest -v` — 49 tests passed.
- Guardian integration: `node --experimental-sqlite tests/smoke.mjs` — passed. It starts the app with a temporary data directory, invokes the token-meter fixture through Guardian's API, verifies reported fixture-shaped counts and persisted Guardian history, confirms the exhausted-budget refusal flag, and checks that fixture results export separately from research runs.
- Live dashboard pipeline: after restarting the existing app on `127.0.0.1:4310`, one `POST /api/token-meter/test` completed and appeared in the System-page history and JSON export. The fixture reported 8 input + 9 output = 17 synthetic tokens; 119,983 of the 120,000-token budget remained. The pre-call refusal check passed. Guardian's concise run record and the upstream SQLite ledger were both written.
- `node --check server.mjs`, `node --check public/app.js`, and Python `py_compile` — passed.

The end-to-end request uses the repository's local stand-in. Its token counts are fabricated; the passing result verifies wiring and the upstream refusal behavior only. It is not a real model result or security evaluation.

## Existing desktop checks

- `scripts/start.ps1`, `scripts/health.ps1`, and graceful stop/restart were verified before this integration. The app is restarted after changes and its current health status is checked before handoff.
- PowerShell profile JSON parsing and the pinned Juice Shop source checkout were verified in the earlier build. The target checkout remains untouched.
- The current source still matches the pinned Juice Shop commit. The v20.2.0 linux/amd64 image digest was read from the Docker Hub tag metadata. The internal-network target and synthetic-account SQLi oracle were staged but not yet executed at that earlier checkpoint.

## Desktop pipeline continuation — 22 November 2026

- WSL 2 and Docker Desktop are now running: Docker Desktop `4.100.0`, Docker Engine `29.9.3`, Compose `5.7.1`, Linux amd64.
- `docker compose config --quiet`, PowerShell parsing of the target scripts, `node --check` for the Guardian server and SQLi case, and `scripts/pilot-target.ps1 -Action start` passed. The pinned image started and responded to an in-container readiness probe. Docker reports only container port `3000/tcp`; no host port is published.
- `scripts/run-pilot-case.ps1 -Mode baseline` passed in a separate constrained evaluator container. It created a random synthetic account, confirmed valid login, and observed the wrong-password SQL injection return an authentication token. The test output contains no token or password.
- `node --experimental-sqlite tests/smoke.mjs` passed. `scripts/start.ps1` and `scripts/health.ps1` started and confirmed Guardian at its local health endpoint.
- The target and evaluator configuration were inspected: target has no mounts, dropped all capabilities, no-new-privileges, resource limits, and an internal network; evaluator is read-only, has only the case file mounted read-only, dropped all capabilities, no-new-privileges, resource limits, and no host port. This is a configuration check, not a full isolation audit.
- Updated `scripts/start.ps1` to add the per-user Docker CLI directory to the Guardian process PATH. This lets backend provider discovery see the actual Docker installation.

This validates the pinned target and draft **baseline oracle only**. The case is still unapproved; no candidate target/patch, candidate validation, reviewed development variants, held-out suite, real model dispatch, or research run exists. No AI request was sent. Stop the pilot target after checks with `scripts/pilot-target.ps1 -Action stop`.

## Not run or not available

- No Codex, Claude Code, or real Ollama model request. All three requested Qwen tags are now installed and metadata-verified; the existing `qwen3:14b` was retained without fallback. Codex reports a logged-in ChatGPT Plus account, but no Codex model was invoked.
- Docker and WSL 2 are operational now. No reviewed vulnerability case, protected held-out suite, isolated research agent, candidate patch gate, Git review, GPU telemetry, or resource measurements.
- No live provider model identity or actual usage extraction has been verified. ChatGPT Plus subscription state was checked through the read-only Codex account usage state. Upstream cloud adapters record usage but cannot enforce a hard aggregate token budget inside one CLI invocation. The local Qwen path caps output but charges input after the reply, so aggregate overshoot is possible.
- Browser check: reloaded the app and opened **System & requirements**; the TokenMeter status, synthetic result, budget-gate status, and recent-check history were present.

Real research methods remain blocked at preflight by the missing research dispatcher/candidate validator, researcher-approved executable and held-out cases, and provider/model verification. Synthetic TokenMeter checks are stored and exported separately from research results.
