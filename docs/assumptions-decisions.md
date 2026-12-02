# Assumptions and decisions

**Updated:** 22 November 2026

## Confirmed from the handoff

- Host is Windows 11; user supplied i5-13400F, RTX 5060 Ti 16 GB, 48 GB RAM.
- GPT via Codex subscription, Claude via Claude Code subscription, and Qwen local were requested.
- Three independent repetitions, one active experiment, and a 12-hour repair allowance are confirmed.
- The main application is a local research workspace. No public deployment is requested.
- Juice Shop v20.2.0 is the requested starting application.
- The user supplied the existing TokenMeter repository and asked to integrate it with Guardian and test the full local pipeline once.

## Verified on this desktop

- Node.js `v24.22.3`, Git `2.56.0.windows.2`, Codex CLI `0.171.0-alpha.13`, and Ollama `0.40.16` are available. Guardian bundles CPython `3.14.10` embeddable runtime; the system `python` command remains a Windows Store shim.
- Ollama `0.40.16` has all three requested Q4_K_M tags installed; `/api/show` confirms their family, parameter size, and quantization. Existing `qwen3:14b` remains installed and is not substituted. No inference request was made.
- Claude Code and Docker were not found on PATH. WSL is not installed; the current session is not elevated. Python resolves to the Windows Store shim; npm is not found.
- The local Juice Shop checkout is clean, tag `v20.2.0`, commit `5658473cf8814459bf89000ce373b20ed0b4eb37`.
- `node:sqlite` loads when Node is started with `--experimental-sqlite`.
- C: had about 746 GiB free on 22 November 2026.
- `codex login status` reports a ChatGPT login, and the read-only account usage state reports Plus. Requested Codex model access and provider invocation remain unverified. Docker Desktop and GPU telemetry were not verified.

## Implementation decisions

- Build the current workspace with Node built-ins so it does not need npm packages. Bundle app-local CPython `3.14.10` for the existing TokenMeter integration rather than changing the host's global Python configuration. This replaces the handoff's FastAPI/React/Vite starting architecture for the local control surface.
- Keep all app state under `.guardian-data/`, separate from the vulnerable target checkout.
- Integrate the user-provided TokenMeter v2.0.0 at pinned commit `4a21f28f74092f3113a5e2d0a01fa38565db823c`; keep its source unmodified and add a small JSON bridge plus a fixture-only dashboard run.
- Do not make live provider calls as part of this integration check. The stand-in returns fabricated counts and cannot verify real accounts, model identities, or actual provider usage.
- Use preflight failure records and a controller-only synthetic demo; do not present synthetic activity as a security result.
- Keep the target source checkout read-only and pin its commit in the profile. The linux/amd64 Docker Hub digest for Juice Shop v20.2.0 is now recorded; the image has not been pulled or run.

## Unresolved before a real pilot

- Enable WSL with administrator access, restart, install/start Docker Desktop, and accept its subscription terms only if the user's use qualifies. Verify the backend and loopback/internal-network boundary.
- Implement a real research dispatcher and candidate validator; prepare and run the reviewed development and held-out case suites.
- Inspect provider authentication and exact requested model identifiers through supported clients. Do not silently replace them.
- Before a real pilot, verify live usage extraction with each selected provider. The local Qwen path can overshoot its aggregate budget by post-response input usage; the cloud adapters have no hard per-run token limit inside an invocation.
- Confirm the intended distribution terms for the provided upstream source; the pinned checkout has no `LICENSE` or `COPYING` file.
- Review and freeze requirement expectations, the failed-login reset rule, approved ports/services, case oracles, development variants, and separate held-out manifests.
- Build an enforceable agent boundary that cannot read tests, credentials, Git secrets, or the protected evaluator.
- Define the non-AI baseline and target reset procedure. Add candidate patch validation, final evaluation, hash-bound review, and independent repetitions.
