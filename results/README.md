# Guardian experiment results

The [workflow records](workflow-runs.json) contain 15 local pilot runs, including unresolved attempts, independent validation observations, approvals and available post-merge checks. The three approved patch files are changes to the pinned Juice Shop login handler. Their filenames use commit IDs from the isolated experiment repositories.

| Repair model and setting | Outcome |
|---|---|
| Qwen2.5-Coder 14B, first single-pass method | All three seeds used replacements and missed the bind requirement. |
| Qwen2.5-Coder 14B, measured Guardian workflow | All three candidates passed the pilot requirements. |
| GPT-6 Astra, approved candidate 6eddbe6 | Passed on the first attempt. Merged locally and passed repeat validation. |
| Qwen3 30.5B, 220 output tokens | Three attempts returned empty final answers. Run ended unresolved. |
| Qwen3 30.5B, 1,024 output tokens | First attempt used 499 output tokens and passed five development and seven final checks. Candidate 8809d8d was approved and merged locally. |

[Independent benchmark report](independent/Report.md) · [Per-seed measurements](independent/comparison.csv) · [Earlier iterative benchmark](iterative/Report.md) · [First pilot](first-pilot/Report.md) · [Single-pass scorecard](single-pass/Benchmark%20scorecard.md)

The historical baseline has one documented successful SQL-injection observation. Candidate attack success rates and the 70% verified repair target lack matched evaluator evidence. The approvals and functional results above refer to the pilot acceptance checks.

This export includes measured results and approved changes. Raw machine databases, private conversation history, and local account configuration stay on the workstation.
