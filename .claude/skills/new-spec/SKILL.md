---
name: new-spec
description: Create the next atomic spec (docs/specs/SPEC-NNN-*.md) from the template and register it in the specs index. Use when a change has no covering spec, or a spec must be split because it exceeds 150 lines.
argument-hint: "<short title>"
---

Create a new atomic spec titled: **$ARGUMENTS**

1. Read `docs/specs/README.md` (rules, index, shared contracts) and `docs/specs/_template.md`.
2. Pick the next free number `NNN` from the index. Never reuse or renumber existing IDs. The file name is `docs/specs/SPEC-NNN-<kebab-title>.md`.
3. Fill the template:
   - **Header:**
     - `Status: Draft`;
     - the milestone from `docs/plan.md` §7;
     - `Covers:` with the BR, D, S/C/P, E and ADR IDs it addresses;
     - `Depends on:` with other specs.
   - **1. Context & Objective:** 3–5 sentences. Link findings and rules; do not restate them.
   - **2. Contracts / Interface:**
     - TypeScript types and interfaces, endpoints (method, path, auth, request and response, error codes from the shared catalogue), schema changes, CLI signatures, config keys;
     - reuse the shared types from the index; do not redefine them;
     - **no implementation code.**
   - **3. Success Criteria:** 3–5 items, `AC-NNN.n`, each checkable by one named test. Include negative and boundary cases, plus the dialect note ("on both dialects") where data is involved.
   - **4. Next Immediate Step:** one sentence, usually "write the failing test for AC-NNN.1".
4. Keep the file at **150 lines or fewer**. If it does not fit, stop and propose a split into two specs instead.
5. Add a row to the index table in `docs/specs/README.md`.
6. Show the spec to the user for review. Code for it is written only after it is `Approved`.
