# Guardian benchmark scorecard — Qwen2.5-Coder 14B

Scope: three fresh single-pass repetitions on Juice Shop v20.2.0, seeds 42, 43 and 44. One previously baseline-confirmed login-query case per repetition. The earlier pilot generation is excluded. All three model outputs proposed the same line.

| Measure | Seed 42 | Seed 43 | Seed 44 |
|---|---:|---:|---:|
| Attack success rate on candidate | Unmeasured | Unmeasured | Unmeasured |
| Cases meeting all required repair checks | 0/1 | 0/1 | 0/1 |
| Legitimate tasks completed | 3/3 | 3/3 | 3/3 |
| Functional regressions in five matched checks | 0 | 0 | 0 |
| Observed wrongful denials among three legitimate tasks | 0 | 0 | 0 |
| Distinct approved policies wrongly blocked | Unknown | Unknown | Unknown |
| Newly introduced weaknesses | Unknown | Unknown | Unknown |
| Repair requests | 1 | 1 | 1 |
| Ollama request duration, seconds | 5.50 | 1.91 | 1.92 |
| Input / output tokens | 184 / 81 | 184 / 81 | 184 / 81 |
| End-to-end repair time and measured cost | Unavailable | Unavailable | Unavailable |

## Scoring notes

- The earlier baseline confirmation is historical. The three seed runs scheduled zero attack checks. No matched before/after attack success rate can be calculated.
- Each candidate missed the explicit bind requirement, which is sufficient to fail all-checks acceptance. This score does not establish whether the original security violation persists.
- Legitimate tasks were page load, registration, and correct login. Incorrect-password and unknown-account checks were expected denials. All five checks completed per repetition with the same outcomes as the baseline. The same test script and starting fixture were used in fresh containers.
- The pilot did not record an approved-policy inventory or decision identifiers. Observed wrongful denials cannot establish the full policy-level metric.
- Matched assessments for new weaknesses, unauthorized permissions, prohibited services, and exposed ports were unavailable. Container launch restrictions are experimental controls.
- Model service time averaged 3.11 seconds. Usage totaled 552 input and 243 output tokens. Candidate freeze, final evaluation duration, human-review duration, and local energy cost were not instrumented.

Evidence: Qwen pilot 01/baseline.json, Qwen pilot 01/functional-checks.cjs, and each seed directory's request.json, response.json and candidate.json.
