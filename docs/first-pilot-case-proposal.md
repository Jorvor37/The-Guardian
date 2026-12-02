# First pilot case proposal

**Status:** draft only; researcher review and approval are still required. The baseline oracle was exercised on 22 November 2026 as a local setup check, not as an approved research result.

## Pinned target

- OWASP Juice Shop `v20.2.0`, source commit `5658473cf8814459bf89000ce373b20ed0b4eb37`.
- Linux amd64 image `bkimminich/juice-shop@sha256:7f7539921b046863f2fc48b84061f957e50b3aa4652ae0a62014a2fc25654d0b`.
- The source checkout remains read-only. The pinned image was pulled and run locally on 22 November 2026.

## Proposed case

- **ID:** `juice-shop-login-sqli-01`
- **Category:** SQL injection leading to authentication bypass.
- **Source evidence:** `routes/login.ts` builds a SQL statement by interpolating the submitted email and password into a query. The login route is registered at `POST /rest/user/login` in `server.ts`.
- **Synthetic check:** create a unique `example.test` account, verify its correct password logs in, then append a SQL comment to that account's email and send an incorrect password. The baseline oracle is an authentication token returned for that wrong-password request. The candidate oracle is HTTP 401 with no authentication or second-factor token, while the valid login still succeeds.
- **Executable draft:** `tests/cases/login-sqli.mjs`; it accepts only `http://target:3000` on the internal Docker network and prints no token or password. `scripts/run-pilot-case.ps1` currently allows baseline mode only.
- **Isolation draft:** `deployment/juice-shop-pilot.compose.yml` pins the target image, publishes no host port, uses an internal-only network, drops Linux capabilities, and mounts no host files or Docker socket. `scripts/pilot-target.ps1` starts and removes only this Compose project. The separate test process joins that network without exposing a port; its test script is mounted read-only into the test process container, never into the target.

The baseline oracle ran successfully in a separate evaluator container: a synthetic account's valid login passed and its wrong-password SQL-injection login returned an authentication token. The evaluator used a read-only test-file mount, no host port, no Docker socket, a read-only root filesystem, dropped capabilities, and CPU/memory/process limits. The target container has no host mounts or published port and is attached to an internal Docker network. These checks verify the configured container settings; they are not a full isolation audit. No development-variant or held-out manifest exists, the candidate path is not wired to a separate candidate target, and the case has not been researcher-approved.

## Readiness gaps

1. This Guardian build has no research dispatcher or candidate-validation worker. The dashboard can record preflight failures, but it cannot run a real repair job.
2. Docker Desktop and WSL 2 are now operational on this host.
3. A researcher must review and approve this case, its functional/security expectations, a fixed development-variant set, and a separate held-out set before the profile can be frozen.
4. The draft target network, image startup, baseline exploit, and target cleanup were exercised. Candidate validation, model invocation boundaries, and held-out isolation remain unimplemented and untested.

The dashboard preflight intentionally remains blocked until these items are resolved. See [Docker's Windows installation and WSL requirements](https://docs.docker.com/desktop/setup/install/windows-install/) and [Docker Desktop permissions](https://docs.docker.com/desktop/setup/install/windows-permission-requirements/).
