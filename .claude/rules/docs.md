---
paths:
  - "docs/**"
  - "README.md"
  - "AGENTS.md"
  - "CLAUDE.md"
  - "src/modules/**/AGENTS.md"
---

# Documentation rules

- **Each document answers one question; do not duplicate.**

  | Document | Answers |
  |---|---|
  | `requirements.md` | What |
  | `specs/` | This increment's contract |
  | `adr/` | Why |
  | `architecture.md` | The map |
  | `security/findings.md` | Issues and their status |

  Link between them instead of copying content.
- **IDs are stable** (`BR`, `D`, `R`, `E`, `S`, `C`, `P`, `ADR-NNNN`, `SPEC-NNN`, `AC-NNN.n`). Never renumber. Add new IDs at the end.
- **Specs:** at most 150 lines, exactly four sections (see `docs/specs/_template.md`), and contracts only, no implementation code. Update the spec's status and the index in the same commit as the code.
- **ADRs are append-only.** To change a decision, write a new ADR that supersedes the old one.
- **Findings:** when you change a status, name the fixing commit or spec and the regression test. `accepted` needs a reason.
- **Never write real credentials, salary figures from real people, or personal data in docs.** Seed data is fictional, so it may be quoted.
- **Writing style:**
  - English, active voice, short sentences.
  - Put commands in code blocks that can be copied as they are.
  - State facts that can be verified. Avoid marketing words and vague claims ("robust", "seamless").
- **AI usage:** when AI produced a significant part of a change, add an entry to `docs/ai/ai-usage.md`: what was generated, how it was verified, what was corrected.
