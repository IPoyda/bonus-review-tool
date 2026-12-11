---
paths:
  - "test/**"
  - "src/**/*.test.ts"
  - "vitest*.ts"
---

# Testing rules

- **Test first.** Write the failing test for an acceptance criterion before the code that satisfies it.
- **Names carry IDs.** Example: `it('AC-008.2 / BR2: rejects a save that exceeds the team budget')`. `docs/domain/business-rules.md` traces each rule to its tests by these IDs.
- **Reasons go in test names.** Put the reason for a case in the test name or the `it.each` label. A comment is fine for a value whose purpose is not obvious, such as an inexact float (`AGENTS.md`, Code style).
- **Three layers:**

  | Layer | Location | What it covers |
  |---|---|---|
  | Unit | `src/**/*.test.ts`, `test/unit/**` | Pure `model/` functions and mappers, plus in-process HTTP tests of `createApp` with fakes (supertest). No database, no Docker. |
  | Integration | `test/integration/**` | Repositories and services against **real** MySQL and PostgreSQL (`describeOnBothDialects`, Testcontainers). Never mock the database here. |
  | e2e | `test/e2e/**` | HTTP through `createApp`, or a running Compose stack, using real sessions from `POST /api/auth/dev-login`. |
- **Boundaries for every rule:** exactly at the limit, one cent over, zero, negative, malformed. For money, test values whose float form is inexact.
- **Regression tests for findings** must fail on the prototype's behaviour. For example: the SQL injection payload in a search, a spoofed `X-Role`, a stored `<img onerror>`, a concurrent over-budget save.
- **Assert on codes, not messages:** `error.code === 'TEAM_BUDGET_EXCEEDED'`. Also assert the absence of side effects (no allocation or history rows) on rejected writes.
- **Fixtures** use the fixed seed UUIDs exported from `test/helpers/seed-ids.ts`. Never hard-code IDs inline.
- **Report test results as they are.** Never weaken an assertion to make a test pass. If a test is flaky, fix the cause or quarantine it with a linked issue.
