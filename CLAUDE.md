@AGENTS.md

# Claude Code specifics

Everything in `AGENTS.md` applies. This file only adds what is specific to Claude Code.

## Project configuration (`.claude/`)

| Path | What it does |
|---|---|
| `.claude/rules/*.md` | Rules scoped to paths. Each loads automatically when you read or edit a matching file: security, data and migrations, module boundaries, testing, frontend, docs. |
| `.claude/agents/` | Subagents for focused, independent review. See below. |
| `.claude/skills/` | Repeatable procedures, invoked as `/<name>`. See below. |
| `.claude/settings.json` | Shared permissions and hooks. Put personal overrides in `.claude/settings.local.json`, which is git-ignored. |
| `.claude/hooks/` | Hook scripts, written in Node so they need no extra tools. |

## Subagents: when to use them

| Agent | Use it when |
|---|---|
| `security-reviewer` | Before committing anything that touches routes, services, auth, SQL, logging or `public/`. |
| `migration-reviewer` | When a change touches `migrations/`, `src/db/` or repositories. |
| `business-rules-verifier` | When a change touches `bonus` or `payroll` rules, and before marking a spec `Implemented`. |
| `docs-keeper` | At the end of a milestone, or before a PR, to catch stale specs, findings, the README or ADRs. |

Give a reviewer the diff and the spec ID, **not your conclusion**. Its findings need verification: reproduce a finding, or point to the line, before acting on it.

## Skills

| Skill | Purpose |
|---|---|
| `/new-spec <title>` | Create the next atomic spec from the template and register it in the index. |
| `/new-module <name>` | Scaffold a module with all layers, `index.ts` and `AGENTS.md`, and wire it in. |
| `/add-migration <name>` | Create a paired PostgreSQL and MySQL migration, and update the DB types. |

## Hooks (`.claude/settings.json`)

- **PreToolUse** on `Edit|Write` (`guard-files.mjs`) blocks:
  - editing `.env*` files other than `.env.example`;
  - editing migrations that are already committed;
  - editing the original prototype under `legacy/`.
- **PostToolUse** on `Edit|Write` (`format.mjs`) runs Prettier on the edited file once dependencies are installed. Otherwise it does nothing.
- Path checks are case-insensitive, and `settings.json` also denies `Edit(/legacy/**)`. These are guardrails for the file tools, not a security boundary: shell commands are not intercepted, so do not use the shell to edit protected files.

## Habits that matter here

- Read the spec and the relevant ADR before planning a change. Cite AC IDs in the plan.
- Prefer `npm run …` scripts over ad-hoc commands, so the output matches CI.
- Use the scratchpad for experiments, never the repository. Reproduce suspected bugs there before calling them findings.
