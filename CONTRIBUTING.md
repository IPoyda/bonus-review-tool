# Contributing

The working rules for humans and AI agents are in [`AGENTS.md`](AGENTS.md). This page covers only the mechanics.

## Before you start

1. Read [`docs/requirements.md`](docs/requirements.md) and [`docs/architecture.md`](docs/architecture.md).
2. Find or write the spec for your change in [`docs/specs/`](docs/specs/). Code starts once the spec is `Approved`.
3. A decision that is hard to reverse, or that affects several modules, needs an ADR ([`docs/adr/template.md`](docs/adr/template.md)).

## Branches and commits

- Work on a short-lived branch from `main`, named `<type>/<spec>-<topic>`, for example `feat/spec-008-save-allocation`.
- Write commit messages in [Conventional Commits](https://www.conventionalcommits.org/) style. The scope is the module or area; the subject names the spec:
  - `feat(bonus): lock team budget row during save (SPEC-008)`
  - `fix(security): render justification as text (S4, SPEC-015)`
  - `docs(adr): supersede ADR-0005 storage type`
- Keep commits small, with one logical change each. Code, tests and docs for one change go in the same commit.
- Explain why in the commit message, the spec or an ADR. In code, comment only a non-obvious variable or decision ([`AGENTS.md`](AGENTS.md), Code style).
- AI-assisted commits carry a `Co-Authored-By:` trailer naming the assistant.

## Pull requests

- Use the template (`.github/pull_request_template.md`). One spec per PR. A spec that needs more than one PR is too big; split it.
- CI must pass: lint, types, unit tests, integration tests on **both** databases, a Compose smoke test on MySQL, and security scans.
- Reviewers check the spec's acceptance criteria against the tests, not only the diff.

## Local setup

The full setup is in the [README](README.md). In short:

```bash
npm ci
npm run check
docker compose up          # app + seeded MySQL
npm run ci:local           # every CI job, locally (Docker required)
```
