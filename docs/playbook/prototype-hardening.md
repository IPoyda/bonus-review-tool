# Making this repeatable for the next ten prototypes (E7)

Most of what was wrong with this prototype is typical of AI-built apps: identity taken from headers, SQL built from strings, `innerHTML`, secrets with fallbacks. If ten more prototypes arrive the same way, engineering review becomes the bottleneck, and every review finds the same problems again. The work therefore splits in two:
- give builders safe defaults before they start;
- make engineering's part a triaged, time-boxed review against a known checklist.

This is a proposal. Nothing here has been extracted from this repository into a template yet; the first step is a pilot.

## 1. Intake: decide before hardening

For each new prototype, answer these questions with its owner in a short meeting:
- **Should it exist as code at all?** An existing system (the HR platform, a spreadsheet with access control) may already cover it.
- **What data does it touch?** Salaries, personal data, money movement, or nothing sensitive?
- **Who owns it after go-live, and by when must it be live?** The Bonus Review Tool had a date (1 December) and no engineering owner.

| Tier | When | What it gets |
|---|---|---|
| Retire or buy | Another system already covers the need | Help moving to that system; no hardening |
| Internal, low risk | No confidential data, small audience | The checklist below, the CI template and SSO |
| Confidential | Salaries, personal data, payments (like this tool) | Everything in tier 2, plus tests that prove the business rules, an audit trail, a security sign-off and an owner on call |

## 2. A checklist of what AI-built prototypes get wrong

Each row is a finding from this prototype that is common in AI-generated Express apps. A fix counts only when a regression test fails on the old behaviour; the last column names the tests that do that here.

| Check | Look for | In the prototype (`legacy/`) | Proven fixed by |
|---|---|---|---|
| Identity comes from the server | Role or user read from headers, query or body | `server.txt:23-28` (`X-Role`, `X-User-Email`) | `AC-006.1` |
| Every use case checks scope | Endpoints without auth; managers acting on other teams | `server.txt:34-56, 82-85, 87-134` | `AC-008.4`, `AC-010.1` |
| SQL is parameterised | Values interpolated into query strings | `server.txt:62-70, 143` | `AC-007.2`, `AC-010.5` |
| Untrusted data never reaches an HTML parser | `innerHTML`, inline handlers | `index.html:68, 78-93` | `AC-015.1` |
| No side effects on GET, no shared keys | `?key=letmein`, approval by `GET` | `server.txt:20, 137-150` | `AC-009.1` |
| Secrets have no fallbacks | `process.env.X \|\| 'value'` | `server.txt:15, 20` | `AC-002.1` |
| Only public files are served | `express.static(__dirname)` | `server.txt:11` | `AC-003.1` |
| Errors are generic, and one bad request cannot crash the server | `err.stack` or SQL in responses; async handlers without error handling | `server.txt:54, 78, 132` | `AC-003.2` |
| Confidential values stay out of logs | Logging whole rows or driver errors | `server.txt:75` | `AC-003.3` |
| Money is exact and checked atomically | Floats, `NUMERIC` read as strings, check-then-write without a lock | `server.txt:102-129` | `AC-008.1`, `AC-008.2`, `AC-008.3` |
| Exports are safe and approved-only | Unquoted CSV, formula injection, pending rows exported | `server.txt:149-161` | `AC-011.1`, the `S12` test in `payroll.test.ts` |
| Changes leave a trace | Rows overwritten in place | `server.txt:119-129` | `AC-010.4` |
| It runs anywhere | Unpinned dependencies, no lockfile, setup that only works in the builder's tool | `package.json`, `README.txt` | `AC-017.1`, `AC-017.4` |

The full reasoning for each row is in [findings.md](../security/findings.md). As more prototypes are reviewed, a new kind of finding becomes a row, then a lint rule or CI check where a machine can catch it.

## 3. Safe defaults for builders

The cheapest fix is one that is never needed. Builders get:
- **a starter template:**
  - MySQL from the first day (the [port map](../migration/port-map.md) lists what breaks when a PostgreSQL app is moved later);
  - config only from the environment;
  - a public-only static folder;
  - a session-based login stub that refuses to run in production;
  - rendering with `textContent`;
- **one page of rules for their AI tool:** the seven security rules from [`AGENTS.md`](../../AGENTS.md#security-rules-non-negotiable), in plain language;
- **weekly office hours** with an engineer, so questions come before the code.

Builders are partners. The People team's prototype worked and was liked; it lacked guardrails, not effort.

## 4. Shared pieces, built once

- **Login.** One OIDC integration for all internal tools ([ADR-0003](../adr/0003-auth-stub-and-oidc.md)). If login happens at the edge (ALB OIDC or a proxy), each app must still verify the signed identity token. An app that trusts a forwarded header recreates this prototype's worst finding (S1).
- **CI.** This repository's workflow and scanners (`.github/workflows/ci.yml`, `scripts/ci/`, `.github/dependabot.yml`) become a reusable workflow. So far it has run only through `npm run ci:local`.
- **Logging.** The redacting logger and its error serializer, as a small shared package.
- **Deployment.** The [E6 design](../operations/kubernetes-aws.md) becomes one chart shared by every hardened tool.

## 5. AI as a team practice

What carries over from this repository:
- **one rulebook for humans and agents** ([`AGENTS.md`](../../AGENTS.md)), with lint and tests enforcing the rules a machine can check;
- **tests first, and seen failing,** before a fix is believed;
- **independent reviewers** that get the diff and the spec, never the author's conclusion;
- **a verification log** ([ai-usage.md](../ai/ai-usage.md)) that records what was checked, not only what was generated.

Code written by AI here passed its own tests and was still wrong in ways that reviews and targeted audits caught. The README lists [examples](../../README.md#how-ai-was-used-and-how-its-output-was-checked).

## 6. Ownership after go-live

A confidential-tier tool goes live only with:
- a named business owner and engineering owner;
- an on-call route;
- SSO and authorization tests;
- CI passing;
- no confidential data in logs;
- a review or retirement date.

A tool without an owner is retired on that date.

## 7. What not to repeat for every prototype

This repository is the upper bound, chosen because it handles salaries. Lower tiers skip a second database in the test suite ([ADR-0007](../adr/0007-direct-mysql-cutover.md)), a spec for every change, and the specialised review agents. The dual-write migration that was designed and then dropped ([ADR-0002](../adr/0002-staged-pg-to-mysql-migration.md)) carries one lesson: check whether there is data to migrate before designing a migration.

## 8. Rollout

1. **Pilot on the next two prototypes,** with one engineer on rotation alongside me. Use the checklist, and time each review.
2. **Extract the template** (starter repository, CI workflow, logger, chart) from what the pilot needed twice, not from everything this repository has.
3. **Measure:**
   - time from intake to live;
   - findings per prototype at review, by checklist row;
   - issues found after go-live.

   If the same rows keep appearing, move them earlier: into the builders' template or their AI tool's rules.
