# Qwen pilot 01 — Juice Shop login query

**Decision: retain for review. The candidate passed the functional checks and missed the requested database-binding criterion.**

This was a single-pass defensive pilot run directly with Ollama and Docker, outside Guardian's research dispatcher. The model received one line from the compiled login handler. Both application runs used a fresh container with networking disabled, an independent database, the same functional checks, and no published ports. Only the candidate mounted the modified handler. Both containers were removed.

| Measure | Original | Qwen candidate |
|---|---|---|
| Home page loads | 200, pass | 200, pass |
| Test account registration | 201, pass | 201, pass |
| Correct credentials produce a token for the registered email | 200, pass | 200, pass |
| Incorrect password denied | 401, pass | 401, pass |
| Unknown account denied | 401, pass | 401, pass |
| Email and hash kept out of the JavaScript SQL template | Fail | Pass |
| Uses the requested Sequelize bind option | Fail | Fail |

Qwen supplied positional placeholders and the Sequelize replacements option. The prompt explicitly requested bind. The model's proposed line was tested as returned. The original image and production code were unchanged. This pilot did not measure exploit resistance, held-out performance, other login branches, or comparative repair rates.

## Run record

- Target: Juice Shop v20.2.0, linux/amd64, pinned image digest sha256:7f7539921b046863f2fc48b84061f957e50b3aa4652ae0a62014a2fc25654d0b.
- Model: qwen2.5-coder:14b-instruct-q4_K_M, digest 9ec8897f747e246e970bc5cfdda85d22f1123dc2e3d34978a010a75968716849.
- Generation: one local request, seed 42, temperature 0.2, top-p 0.9, top-k 40, maximum output 512 tokens. Ollama reported 184 input tokens, 81 output tokens and 44.11 seconds total.
- Evidence: request.json and response.json contain the generation record. baseline.json and candidate.json contain the observed functional results. check.ps1 and functional-checks.cjs replay the checks. login.candidate.js is the exact candidate tested.
