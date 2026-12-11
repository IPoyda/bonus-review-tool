# Requirements

This is the source of truth for **what** the Bonus Review Tool must do. **How** it is built is in [`architecture.md`](architecture.md) and the [ADRs](adr/); the order of work is in [`plan.md`](plan.md). Problems found in the original prototype are listed in [`security/findings.md`](security/findings.md).

Sources:
- The Sporty Group home assignment "Bonus Review Tool – Full-Stack Engineer". Its scope, deliverables, evaluation criteria and extensions are summarised below.
- `README.txt`, written by the prototype author (People Operations). It holds the business rules, and the assignment says to treat it as the requirements.

## 1. Context

The People team built the bonus review tool with an AI coding assistant on Replit. They want to use it for the bonus cycle that opens on **1 December**.

The prototype works, but no engineer has ever reviewed it. It handles **salaries and bonuses**, which is confidential data.

The engineering goal is to make the tool something other people can depend on. In priority order:
1. security,
2. correctness,
3. how easily someone else can run and change it.

New features are explicitly *not* the focus.

### Users and roles

| Role | Who | What they do |
|---|---|---|
| `manager` | A team's manager | Enters a bonus and a short justification for each person on their own team. Sees how much of the team budget is used. |
| `people` | People team | Sees everyone. Approves bonuses. Exports the payroll CSV. |

## 2. Business rules

IDs are stable. Tests, specs and commit messages refer to them (`BR2`, `D4`, …). Each rule below has two parts: the People team's wording, quoted verbatim, and its precise, testable interpretation.

| ID | Rule (verbatim) | Precise interpretation |
|---|---|---|
| **BR1** | "A bonus can't be more than 15% of the person's base salary." | `amount ≤ 15% × base_salary`, inclusive. It is evaluated in integer cents without rounding, as `amount_cents × 100 ≤ base_salary_cents × 15`. |
| **BR2** | "A team's total bonuses (pending + approved) can't go over the team's budget." | For team *T* in cycle *C*: the sum of `amount` over allocations with status `pending` or `approved`, for employees of *T* in *C*, **after** the change, must be `≤ budget(T, C)` (inclusive). The check is serialised per team, so concurrent saves cannot exceed the budget. |
| **BR3** | "Bonuses can't be negative." | `amount ≥ 0`. Zero is allowed. The amount must be a finite number with at most 2 decimal places. Anything else is a validation error (400). |
| **BR4** | "Managers should only see and change bonuses for their own team." | A manager can list, read, create and update allocations only for employees of teams they manage. Any other employee or allocation is reported as not found (404), so the response does not reveal that it exists. |
| **BR5** | "Only the People team can approve a bonus." | Only principals with the `people` role can approve. A manager cannot approve, even for their own team. |
| **BR6** | "Salaries and bonuses are confidential. Nobody outside the People team and the person's own manager should be able to see them." | Salary, bonus amount and justification can be read only by the People team and the employee's manager. They never appear in unauthenticated responses, logs, error messages or metrics. |

### Resolved decisions

The prototype's `README.txt` does not cover these points. The decisions below were agreed during planning.

| ID | Question | Decision | Rationale |
|---|---|---|---|
| **D1** | What happens when an approved bonus is edited? | The edit is allowed. If the amount or the justification changes, the status goes back to `pending` and the bonus needs re-approval. Saving identical values changes nothing, so an approved bonus stays approved. | Keeps the manager workflow simple. The People team always approves the final value, and an accidental re-save does not undo an approval. |
| **D2** | Can the People team create or edit bonuses? | No. They only approve and export. | Separation of duties: whoever approves a bonus does not set it. |
| **D3** | Does approval re-check the rules? | Yes. BR1 and BR2 are re-evaluated when the bonus is approved. | Salary or budget may have changed since the bonus was submitted. |
| **D4** | What goes into the payroll CSV? | **Approved** allocations only. | Payroll must never pay out a bonus that has not been approved. |
| **D5** | Are values exactly at a limit allowed? | Yes. Exactly 15% of salary, and a team total exactly equal to the budget, are both valid. | "Can't be more than" / "can't go over" means the limit itself is allowed. |
| **D6** | Can a reviewer approve a value they did not see? | No. Approval carries the version the reviewer saw (`expectedVersion`). If the allocation changed since then, approval is rejected (409). | Without this, a manager could raise the bonus between the moment the reviewer looks at it and the moment they click Approve. |
| **D7** | Can a bonus be edited after it was exported to payroll? | **Open: needs the People team's decision.** Today an approved bonus can still be edited after an export. Per D1 it goes back to `pending` and drops out of the next export, while the earlier file may already be with payroll. Options: refuse edits to exported bonuses, or close the cycle on export and route corrections through the People team. | The export is the hand-off to payroll; a silent change after it means paying the wrong amount or not at all. |

## 3. Scope (mandatory)

| ID | Requirement | Acceptance criteria |
|---|---|---|
| R1 | **Repository layout** | A repo you would hand to another engineer: clear structure, configuration through env, no secrets committed, lockfile, pinned dependencies. |
| R2 | **PostgreSQL → MySQL** (hard requirement) | The application runs on MySQL ([ADR-0007](adr/0007-direct-mysql-cutover.md)). The code stays able to run on PostgreSQL, and every integration suite runs on both. |
| R3 | **Docker Compose** | A single `docker compose up` starts the application and a **seeded MySQL** database. It works the first time on a clean machine. |
| R4 | **Automated tests** | Cover the behaviour that matters, including every rule in §2. |
| R5 | **Tests against real MySQL** | At least one test runs against MySQL, not a mock. In practice the integration suite runs against both MySQL and PostgreSQL. |
| R6 | **Security** | The issues that matter most for salary data are fixed. Every issue we found is documented as fixed or remaining, with the reason. |
| R7 | **Business rules hold** | Every rule in §2 is enforced on the server and proven by tests. |

## 4. Extensions (all in scope)

| ID | Extension | Delivery |
|---|---|---|
| E1 | **Audit trail**: who changed a bonus, from what, and when (must-have) | Implemented |
| E2 | Replace the auth stub with single sign-on (OIDC) | The stub is implemented; the OIDC design is documented |
| E3 | CI pipeline: tests against MySQL, dependency and image scanning | Implemented |
| E4 | Structured logging and a health/metrics endpoint, **without salary data** | Implemented |
| E5 | Managers see **last year's bonus** next to this year's | Implemented |
| E6 | How to deploy, run and monitor on Kubernetes and AWS | Documented ([operations/kubernetes-aws.md](operations/kubernetes-aws.md)) |
| E7 | How to make this repeatable for the next ten prototypes (Lead) | Documented ([playbook/prototype-hardening.md](playbook/prototype-hardening.md)) |

## 5. Assumptions (given by the assignment)

- Single sign-on is not available. Authentication may be stubbed, but the production approach must be explained.
- The existing frontend may stay as it is; a redesign is not required.
- JavaScript may be kept or converted to TypeScript. **We convert to TypeScript.**
- There is **no existing production data** to migrate.

## 6. Deliverables

- A public GitHub repository containing:
  - the restructured application;
  - a `docker-compose.yml`, where `docker compose up` starts the application and a seeded MySQL database;
  - at least one test running against MySQL;
  - a `README.md` with:
    - setup and run instructions;
    - instructions for running tests;
    - the issues found, which were fixed and which remain;
    - assumptions and decisions;
    - details on AI-generated code.

## 7. How the work is evaluated

| Area | What reviewers look for |
|---|---|
| Security | What was found, what was fixed first, and why |
| Correctness | The business rules hold, and the tests prove it |
| Portability | A clean move to MySQL, and a local setup that works first time |
| Maintainability | Structure, configuration, and a README another engineer can pick up |
| Judgement with AI | How AI was used, and how its output was checked |

## 8. Constraints

- Suggested effort for the core scope is about 60 minutes. The extensions are scoped at about 15 minutes each. This project deliberately goes further (see [`plan.md`](plan.md)).
- Prioritise what you would fix first if this went live next month. Unfixed issues are acceptable when they are documented with a reason.
- AI tools are expected. Everything generated must be verified; how it was verified is logged in [`ai/ai-usage.md`](ai/ai-usage.md).
