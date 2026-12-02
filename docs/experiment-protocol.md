# Experiment protocol — pilot draft

## Fixed across comparable runs

- Application source is Juice Shop v20.2.0 at commit `5658473cf8814459bf89000ce373b20ed0b4eb37`.
- Three independent repetitions and one active experiment at a time are confirmed handoff settings.
- A confirmed vulnerability receives at most 12 hours of repair time across generation, guidance revision, tools, builds, and development checks.
- Unmodified, non-AI, single-pass, and iterative repair are distinct methods. Unmodified and non-AI modes do not require model invocation.
- A held-out evaluation must remain inaccessible to the agent and its results must not feed the same repair run.

## Proposed pilot settings (not validated)

- One candidate submission for single-pass repair; at most three for iterative repair.
- Local input plus output budget of 120,000 tokens, local context window 16,384, per-request input ceiling 8,192, and output ceiling 8,192. TokenMeter v2.0.0 is integrated, but its input allowance is checked after a response, so aggregate budget overshoot remains possible; report `over_budget` rather than claiming a hard aggregate ceiling.
- Ten minutes for final evaluation, separate from repair time.
- Qwen sampling and seeds are in `profiles/pilot-defaults.json`. Guardian exercised the upstream Qwen3 profile against the fixture server only; inference behavior and these settings have not been validated on the installed local models.
- The TokenMeter cloud adapters record reported usage but return no per-run token budget; any future cloud run must preserve this monitoring-only capability label and enforce other confirmed limits separately.
- Check memory use, truncation, test duration, and repair feasibility before freezing a main-experiment profile.

## Comparison and stopping rules

Each method must start from the same confirmed case, target state, requirements, development checks, and held-out suite. Count submitted candidate patches, not model calls, as attempts. Select the first candidate that passes the complete development gate and freeze its hash before held-out evaluation. Report failed, timed-out, incomplete, cancelled, and preflight-failed records separately. No finding is reported as repaired without security and required-functionality evidence.

Prompt-memory revisions append exact starting instructions, parent revision, source, and revision reason. Research runs snapshot the selected revision. While a research run is active, manual draft edits are rejected; intervention must start a marked continuation or new run. Agent-generated revisions, case/attempt links, and allowed evidence are not recorded until a real agent path exists. No hidden reasoning is requested or displayed.

This document is a protocol draft. It has no real cases, executables, results, or approved holdout manifest. Research comparisons must remain disabled until those artifacts and isolation boundaries are reviewed.
