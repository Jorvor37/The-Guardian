"""Small JSON bridge from Guardian to the upstream tokenmeter module."""

from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "upstream"))

import tokenmeter  # noqa: E402


MODEL_KEY = "qwen3-30b-a3b"
MODEL_NAME = "qwen3:30b-a3b-q4_K_M"
EXPERIMENT = "guardian-synthetic-tokenmeter-pipeline"


def run(payload: dict) -> dict:
    from tokenmeter import BudgetExceeded, TokenMeter, Usage, ask, start_run

    run_id = str(payload["runId"])
    ledger = str(payload["ledger"])
    host = str(payload["host"])
    run_name = f"guardian-fixture/{run_id}"
    with TokenMeter(ledger, experiment=EXPERIMENT, synthetic=True, fixture="local_test_server") as meter:
        budget = start_run(meter, MODEL_KEY, run=run_name, host=host)
        if budget is None:
            raise RuntimeError("The configured fixture model did not create a local token budget.")

        reply = ask(
            meter,
            MODEL_KEY,
            "Reply with the single word: ready",
            seed=42,
            budgets=[budget],
            host=host,
            experiment=EXPERIMENT,
            run=run_name,
            task="TOKEN-METER-FIXTURE",
            round=1,
            step="dashboard_pipeline",
            synthetic=True,
            fixture="local_test_server",
        )
        call = meter.rows(experiment=EXPERIMENT, run=run_name)[-1]

        # Exercise TokenMeter's pre-call refusal without sending another request.
        refusal_budget = meter.budget(f"{run_name}/refusal-test", 1)
        meter.record(
            MODEL_NAME,
            Usage(input_tokens=1, output_tokens=0, model=MODEL_NAME),
            budgets=[refusal_budget],
            run=run_name,
            task="TOKEN-METER-FIXTURE",
            round=1,
            step="budget_gate_test_seed",
            flags=["synthetic_budget_seed"],
        )
        try:
            ask(
                meter,
                MODEL_KEY,
                "This request must be refused before it reaches the fixture server.",
                budgets=[refusal_budget],
                host=host,
                experiment=EXPERIMENT,
                run=run_name,
                task="TOKEN-METER-FIXTURE",
                round=1,
                step="budget_gate_test",
                synthetic=True,
                fixture="local_test_server",
            )
        except BudgetExceeded:
            refused = meter.rows(experiment=EXPERIMENT, run=run_name)[-1]
            gate_verified = "budget_refused" in (refused.get("flags") or "").split(",")
        else:
            gate_verified = False

        if not gate_verified:
            raise RuntimeError("TokenMeter did not record the expected pre-call budget refusal.")
        return {
            "tokenmeterVersion": tokenmeter.__version__,
            "modelKey": MODEL_KEY,
            "model": call["model"],
            "reportedModel": call["reported_model"],
            "usageSource": call["usage_source"],
            "inputTokens": call["input_tokens"],
            "outputTokens": call["output_tokens"],
            "totalTokens": call["total_tokens"],
            "budgetLimit": budget.limit,
            "budgetUsed": budget.used(),
            "budgetRemaining": budget.remaining(),
            "budgetGateVerified": gate_verified,
            "ledgerCallId": call["call_id"],
            "responsePreview": reply.text[:240],
        }


def main() -> int:
    payload = json.load(sys.stdin)
    result = run(payload)
    sys.stdout.write(json.dumps(result, separators=(",", ":")))
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        sys.stderr.write(f"{type(exc).__name__}: {exc}\n")
        raise
