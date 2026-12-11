# Architecture Decision Records

An ADR records one decision that is hard to reverse or affects more than one module. It covers what was decided, why, and what it costs. We use a lightweight [Nygard-style](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) format (see [`template.md`](template.md)).

Rules:
- ADRs are **append-only**. Do not rewrite a decision. Write a new ADR and mark the old one `Superseded by ADR-NNNN`.
- To correct an accepted ADR without reversing its decision, append a dated `Amendment` section. Never edit the original text.
- Update the plan, specs or code that depend on an ADR in the same commit as the ADR.
- Statuses: `Proposed` → `Accepted` → (`Deprecated` | `Superseded by ADR-NNNN`).

| ADR | Title | Status |
|---|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith with extractable modules | Accepted |
| [0002](0002-staged-pg-to-mysql-migration.md) | Staged PostgreSQL → MySQL migration (dual-write, flag-controlled reads) | Superseded by 0007 |
| [0003](0003-auth-stub-and-oidc.md) | Stubbed authentication with server-side identity; OIDC in production | Accepted |
| [0004](0004-money-as-integer-cents.md) | Money as integer minor units (cents) in the domain | Accepted |
| [0005](0005-uuidv7-identifiers.md) | Application-generated UUIDv7 identifiers | Accepted |
| [0006](0006-tech-stack.md) | Tech stack | Accepted |
| [0007](0007-direct-mysql-cutover.md) | Direct switch to MySQL; keep the code dual-dialect; no dual-write | Accepted |
| [0008](0008-factories-with-named-interfaces.md) | Factory functions with named interfaces for services and controllers | Accepted |
