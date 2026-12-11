# SPEC-017: CI pipeline and supply chain

- **Status:** Implemented. Every job passes locally (`npm run ci:local`); the first GitHub run follows the public push.
- **Milestone:** M8
- **Covers:** E3, R5, P3, S6 (secret scanning), S13 (dependencies)
- **Depends on:** SPEC-001, SPEC-004, SPEC-005

## 1. Context & Objective

The prototype had no CI and used unpinned dependencies (`*`, `latest`), as recorded in P3 and S13.

This increment adds a GitHub Actions pipeline that proves on every pull request:
- that the code builds and its rules hold on **both** databases;
- that `docker compose up` boots the stack first time, on MySQL;
- that no known-vulnerable dependency, leaked secret or vulnerable image layer ships.

The remote repository is created at the end of the project, so every job also runs locally, with the same tools, versions and flags.

## 2. Contracts / Interface

**Workflow** `.github/workflows/ci.yml`. Triggers: `pull_request`, `push` to `main`. Permissions: `contents: read` only. Actions are pinned to commit SHAs, and checkouts do not keep the token (`persist-credentials: false`).

| Job | Needs | Steps | Fails on |
|---|---|---|---|
| `check` | — | `npm ci` → `npm run check` (typecheck, lint, format check, unit tests with coverage) | any error; unit coverage of `src/**/model/**` < 90% |
| `integration` | check | `npm run test:integration`: **one run on both databases** (Testcontainers) | any failure |
| `e2e-compose` | check | `docker compose up --detach --wait --build` → `npm run test:e2e` with `E2E_DIALECT=mysql` → logs on failure → `docker compose down --volumes` | unhealthy stack, a failing smoke test, or the app not running on MySQL |
| `security` | — | `npm audit --omit=dev --audit-level=high` · gitleaks (full history) · Trivy `fs` (vulnerabilities, misconfiguration, secrets) · actionlint | high or critical issues; any secret; an invalid workflow |
| `image` | check | `docker build` → Trivy `image` (`--ignore-unfixed --severity HIGH,CRITICAL`) | high or critical vulnerabilities with a fix available |

**Integration is not split by database.** Schema parity compares the two databases in one run. A per-database matrix could also drop MySQL silently. Instead, global setup always starts both databases, and `R5 / AC-017.2` asserts the real server versions.

**Scanners run as pinned container images, not marketplace actions.** `scripts/ci/tools.mjs` pins gitleaks, Trivy and actionlint by digest. `scripts/ci/scan.mjs <secrets|fs|image|workflows>` is the single entry point for both CI and local runs. This keeps third-party action code off the runner, and the local run matches CI exactly.

**Runtime image.** It holds `node`, production dependencies and the build output only. The package managers bundled with the base image (npm, corepack, yarn) are removed, because nothing runs them at runtime and their own dependencies carried HIGH CVEs.

**The smoke test** (`test/e2e/smoke.test.ts`) follows the README walkthrough over real HTTP:
- the page is served under a strict CSP;
- nothing outside `public/` is served;
- health and readiness answer, on the database given by `E2E_DIALECT`;
- spoofed identity headers get 401;
- Maya is scoped to Payments and rejected over budget;
- Priya approves the version she saw, and the export holds approved rows only;
- logout revokes the session.

It can be re-run against the same stack.

**Dependabot** (`.github/dependabot.yml`): weekly updates for `npm` (minor and patch grouped), `github-actions`, `docker` (Dockerfile) and `docker-compose`.

**Repository files:**
- `.github/pull_request_template.md`;
- `.github/CODEOWNERS`.

**Running the checks locally:**

| Command | Equivalent CI job |
|---|---|
| `npm run check` | `check` |
| `npm run test:integration` | `integration` (Docker required) |
| `npm run test:e2e` | `e2e-compose`, against a running stack |
| `node scripts/ci/scan.mjs …` | one `security` or `image` scan |
| `npm run ci:local` | every job above in sequence. It continues after a failure, then prints a PASS/FAIL summary. |

**Allow-lists.** Accepted vulnerabilities go into `.trivyignore`, with an expiry (`exp:`) and a link to a finding or ADR. It is empty today. A `.gitleaks.toml` is added only when a secret-like pattern must be accepted.

## 3. Success Criteria

- [x] **AC-017.1** `npm run ci:local` passes with Docker running, with every job green. The same jobs run on GitHub once the remote exists *(pending the push)*.
- [x] **AC-017.2** The integration run cannot skip MySQL:
  - global setup always starts both databases;
  - `R5 / AC-017.2` asserts MySQL 8.4 and PostgreSQL 16 by `SELECT VERSION()`;
  - the Compose smoke test asserts that the stack runs on MySQL (`E2E_DIALECT`). *(Originally a `[mysql, postgres]` matrix; the PostgreSQL leg was removed with the Compose `postgres` service, ADR-0007 amendment.)*
- [x] **AC-017.3** *(Proven by command.)* Shown in a throwaway clone:
  - a commit adding a fake AWS key makes gitleaks exit 1;
  - adding `lodash@4.17.20` (high: GHSA-r5fr-rjxr-66jc) makes `npm audit --omit=dev --audit-level=high` exit 1.
- [x] **AC-017.4** `test/unit/tooling/ci.test.ts` checks that:
  - every `uses:` references a full commit SHA;
  - permissions are `contents: read` with no `write`;
  - every checkout drops the token;
  - every job above exists;
  - every scanner, base and Compose image is pinned by digest.

  An unpinned `actions/setup-node@v7` was shown to fail it.

## 4. Next Immediate Step

After the public push, confirm the first GitHub run matches `ci:local`, and require the `check`, `integration` and `e2e-compose` jobs in branch protection.
