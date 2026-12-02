# Architecture and implementation status

The dashboard uses Node's built-in HTTP server and SQLite module. A bundled CPython embeddable runtime runs the user-provided TokenMeter bridge without changing global Python settings; there are no npm packages. This remains a documented host-driven deviation from the FastAPI/React starting point.

| Handoff stage | Guardian boundary | Current status |
|---|---|---|
| Configure target and requirements | Versioned JSON profile, fixed local source commit | Profile exists; requirements are drafts and need researcher review |
| Preflight and environment manifest | `/api/preflight` and immutable run config | Records missing research dispatch, Docker, test suites, agent isolation, provider/model verification, and TokenMeter availability |
| Durable job and event state | SQLite `runs` and `events`, unique idempotency key | Implemented for preflight failures and synthetic demo jobs; research records cannot be dispatched |
| Worker and cancellation | One in-process Guardian demo worker; scoped AbortController | Demo only; no research worker dispatch |
| Live updates and reconnect | SSE stream with ordered event IDs and cursor replay | Implemented; restart marks unfinished jobs interrupted |
| Provider adapters | Pinned upstream TokenMeter module called through `integrations/tokenmeter/worker.py` | Synthetic Ollama-format request and budget refusal are verified against its fixture. No live provider dispatch is connected to research jobs. |
| Token accounting | TokenMeter SQLite ledger plus Guardian fixture-run records | Local Qwen budget is checked before calls and output is capped; input charges happen after the reply, so aggregate overshoot is possible. Cloud adapters count usage without a hard aggregate token limit. |
| Resource controller | Separate bounded counters for time, attempts, usage, evaluation | TokenMeter is integrated for model usage paths. Time, repair attempts, process supervision for real provider jobs, and validation allowance are not wired. |
| Target execution | Pinned Juice Shop image and loopback-only pilot Compose draft | Compose target and case oracle are staged but unverified; no research dispatcher, candidate builder, or target container is active |
| Protected evaluation | Separate development and held-out suites | Not configured; no holdout data exists in the Guardian app |
| Prompt memory | Append-only draft revisions with reasons; run snapshots exact starting text | Researcher versions are stored and exported; no generated revision or invocation exists |
| Git review | Hash-bound local package and human approval | Not implemented |
| Export | JSON, CSV, and Markdown run records | Implemented; synthetic controller and meter checks are separated from research records |

The control service binds to `127.0.0.1`, validates the Host header, applies same-origin checks to state-changing API calls, and sends a restrictive Content Security Policy. The meter fixture server binds to loopback on a dynamically allocated port and is stopped after its single test call. It does not mount target source or holdout tests into an agent because no agent runner is active.
