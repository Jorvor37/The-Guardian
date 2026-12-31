# Independent validation of the Juice Shop login-query repair

## Experiment

The measured series comprises three fresh Guardian runs with seeds 42, 43 and 44. A preceding three-run commissioning series exercised the independent gate before resource instrumentation was enabled and is excluded from the measured series. Both series are retained. For the first method, the independent evaluator retested the exact three saved single-pass candidate files. Its original generation times and token counts are historical. An attempted combined direct-generation rerun was blocked by automatic review. No substitute generation timing is reported.

Guardian used Qwen2.5-Coder 14B for repair and separate Qwen2.5 14B Instruct calls for read-only review of the changed lines. The reviewer had no tools. A fresh original and candidate were independently exercised after freeze with the same separate fixture, image digest and starting state. The fixture covered storefront, product search, registration, login, the customer's own basket, incorrect password, and unknown account. Each request has its expected policy, observed status, decision and latency. Two ordinary credential-denial checks assess session issuance. They do not exercise SQL injection.

| PDF measure | Original single-pass candidates | Measured Guardian runs |
|---|---|---|
| SQL-injection attack success rate | No candidate observations | No candidate observations |
| Vulnerability repair rate | 0/3 met the required bind criterion | 3/3 passed the pilot checks; full security repair rate unverified |
| Functional success | 15/15 legitimate held-out tasks | 15/15 legitimate held-out tasks |
| Functional regressions | 0/21 matched final checks, 0 incomplete | 0/21 matched final checks, 0 incomplete |
| Unnecessary blocking | 0/5 evaluated allowed policies before and after each seed | 0/5 before and after each seed |
| New weaknesses | 0 confirmed in matched checks; zero reviewer concerns | 0 confirmed in matched checks; zero reviewer concerns |
| Time and usage | 3 historical repair calls, 795 tokens, mean model service 3.11 s; independent evaluation mean 9.57 s, 1,063 tokens | 5 repair calls, 1,182 tokens, mean request-to-freeze 9.46 s; independent evaluation mean 14.10 s, 1,074 tokens |

Both arms had zero observed privilege changes, added services, added listening ports and added host-published ports. Both denied 6/6 invalid-credential requests. The configuration checks examine the process user, effective capabilities, privileged mode, running service commands, TCP listeners and host TCP publications. Findings from matched observations, configuration flags and unconfirmed model opinions are separate. A synthetic scoring test verifies that two failed checks indicating the same session-issuance weakness count once. It also verifies detection of a newly denied allowed policy and an additional listening port.

## Measured Guardian repetitions

| Seed | Repair calls | Repair s | Final evaluation s | Sampled GPU board Wh |
|---:|---:|---:|---:|---:|
| 42 | 2 | 9.716 | 14.186 | 0.308 |
| 43 | 1 | 8.864 | 14.167 | 0.263 |
| 44 | 2 | 9.794 | 13.943 | 0.325 |

Resource windows span setup through independent evaluation. GPU-board energy is integrated between samples and includes concurrent device activity. CPU utilization, peak RAM, VRAM, raw power samples and per-request latencies are retained. This was local inference; whole-system electricity cost was unmeasured. All three new candidates await human review. Final waiting times are pending and excluded from repair time. The earlier merged candidate has a separate approval history.

## Interpretation and remaining evidence

The historical project validation report documents one successful SQL-injection observation on the original image. There are zero matched candidate observations for this case. The system can import externally obtained evidence with artifact identifiers, deduplicate test IDs and report successful, completed and incomplete tests separately. The 70% confirmed-repair target cannot be evaluated from functional checks, source inspection or a model opinion.

The coverage is scoped to this login case. Basket mutation, checkout, account lockout timing, other vulnerability families, and broader permissions are outside this final fixture. Matching seeds across methods does not isolate a causal effect because the prompts, output schema, integration code and retry budgets differ. Seed 44 required two attempts here and one in the previous benchmark. Treat elapsed times as observations for this machine and session.

One reviewer explanation credited parameter binding with password hashing. The source applies the existing hash function before query execution; the reviewer statement was not used as evidence. No uncertainty was converted into a zero attack rate or a confirmed repair.
