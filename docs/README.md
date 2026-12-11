# Documentation

| Document | What it answers |
|---|---|
| [`requirements.md`](requirements.md) | **What** the tool must do: business rules BR1–BR6, resolved decisions D1–D6, scope, deliverables. |
| [`architecture.md`](architecture.md) | **The map:** modules, boundaries, layers, request flow, data model, source tree. |
| [`adr/`](adr/) | **Why** we chose each lasting design decision, and what it costs. |
| [`specs/`](specs/) | One atomic spec per increment: contracts and acceptance criteria, written before the code. |
| [`security/findings.md`](security/findings.md) | Every issue found in the original prototype, and its status (open, fixed or accepted). |
| [`domain/business-rules.md`](domain/business-rules.md) | Each business rule and decision → where it is enforced → which tests prove it. |
| [`migration/port-map.md`](migration/port-map.md) | PostgreSQL → MySQL construct mapping, and the behavioural differences we test for. |
| [`runbooks/db-migration.md`](runbooks/db-migration.md) | Applying migrations; recovering an interrupted MySQL migration. |
| [`plan.md`](plan.md) | **The order of work:** agreed scope, milestones and their status, how the plan changed. |
| [`ai/ai-usage.md`](ai/ai-usage.md) | How AI was used in each milestone, and how its output was verified. |
| [`archive/`](archive/specs/) | Withdrawn specs, kept as design records. Nothing in them exists in the code. |

The written extensions:

| Document | What it answers |
|---|---|
| [`operations/kubernetes-aws.md`](operations/kubernetes-aws.md) | **E6:** how to deploy, run and monitor the tool on Kubernetes and AWS. |
| [`playbook/prototype-hardening.md`](playbook/prototype-hardening.md) | **E7:** how to make this repeatable for the next ten prototypes. |

## ID conventions

These IDs are stable: they are never renumbered, and new ones go at the end. Specs, test names and commit messages use them, for example `it('AC-008.2 / BR2: …')`. Run `grep -rn "BR2" src test` to find every test for a rule.

| Prefix | Meaning | Defined in |
|---|---|---|
| `BR` | Business rule, from the prototype's README | `requirements.md` §2 |
| `D` | Business decision the prototype's README left open | `requirements.md` §2 |
| `R` | Mandatory scope item, from the brief | `requirements.md` §3 |
| `E` | Extension, from the brief | `requirements.md` §4 |
| `S` / `C` / `P` | Security / correctness / portability finding in the prototype | `security/findings.md` |
| `SPEC-NNN` | Spec (one increment) | `specs/` |
| `AC-NNN.n` | Acceptance criterion `n` of `SPEC-NNN`. Tests that prove it carry the ID in their names. A few build, lint and CI criteria are proven by a command instead, which the criterion names | `specs/` |
| `ADR-NNNN` | Architecture decision | `adr/` |
| `V` | Configuration validation rule | `specs/SPEC-002-configuration-and-flags.md` |
| `M` | Milestone | `plan.md` §7 |
