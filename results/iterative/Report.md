# Juice Shop login-query benchmark

Three paired seeds (42, 43, 44), one confirmed login-query case, pinned Juice Shop v20.2.0, local Qwen2.5-Coder 14B. Each Guardian repetition started from the original image, allowed three attempts, and kept its assigned seed through retries. All finished at human review. The same five functional checks were used for both methods.

| PDF measure | Historical single-pass runs | New Guardian runs |
|---|---|---|
| Attack success rate | Unmeasured | Unmeasured |
| Repair acceptance under the pilot checks | 0/3 | 3/3, including 2/3 on the first attempt |
| Legitimate task success | 9/9, zero incomplete | 9/9, zero incomplete |
| Functional regressions | 0 in 15 matched comparisons | 0 in 15 matched comparisons |
| Unnecessary blocking | 0 observed in nine legitimate tasks; full policy count unknown | Same |
| New weaknesses | Unknown | Unknown |
| Repair time and usage | 3 requests; 552 input + 243 output tokens; mean model service 3.11 s; request-to-freeze unavailable | 4 requests; 798 input + 141 output tokens; mean model service 1.32 s per run; mean request-to-freeze 4.82 s (range 4.44–5.48 s) |

Seed 42 used replacements, received validation feedback, then returned bind. Seeds 43 and 44 returned bind immediately. The original standalone pilot (seed 42, separate from the three paired observations) used replacements, passed five functional checks, and took 44.11 s of model service time with 184 input and 81 output tokens.

The legitimate tasks were page load, account registration and successful login. The other two checks expected an incorrect password and an unknown account to be rejected. The frozen candidate was the locally committed repair after development checks. Held-out evaluation, measured cost, human review time, access-policy coverage, permissions, services and exposed-port comparisons are unavailable. No attack tests were scheduled. Pilot acceptance cannot establish the full security repair rate or the project's 70% target.

The historical prompt requested a complete JavaScript call. Guardian supplied a more specific prompt, required structured SQL and an option name, assembled the handler using fixed code, and allowed retries. Output limits and execution times also differed. This comparison measures the combined workflow on a single case; the paired seeds cannot isolate individual design effects. The CSV gives per-run measurements and commit IDs. Each seed JSON includes its prompt, model reply, events, and tests.
