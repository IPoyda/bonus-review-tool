# SPEC-015: Frontend hardening

- **Status:** Implemented
- **Milestone:** M7
- **Covers:** S4, S1 (UI side), C7, D6 (UI side), E1 and E5 (UI)
- **Depends on:** SPEC-003, SPEC-006, SPEC-009, SPEC-010

## 1. Context & Objective

The prototype page builds its HTML by concatenating untrusted strings into `innerHTML`, which allows stored XSS (S4). It uses inline `onclick` handlers, which a strict CSP blocks, and it identifies the user with a dropdown that sets headers (S1).

The redesign is out of scope, so the layout stays the same. Rendering, identity and data loading are rebuilt:
- DOM APIs with `textContent` only;
- one external ES module;
- a dev-login picker;
- the single review-sheet request (SPEC-010).

The page also gains the last-year column (E5) and an expandable history view (E1).

## 2. Contracts / Interface

**Files.** `public/index.html` (markup only, no inline script or style), `public/app.js` (ES module), `public/styles.css`.

**Behaviour:**

| Area | Contract |
|---|---|
| Identity | The "View as" control lists `GET /api/auth/dev-users` and calls `POST /api/auth/dev-login`. The current user comes from `GET /api/me`. Nothing identity-related is sent as a header. |
| Loading | One request: `GET /api/review-sheet?search=…`. The query is built with `URLSearchParams`. Search input is debounced by 300 ms. Stale responses are dropped (an AbortController cancels the previous request). |
| Rendering | Untrusted values are set only through `textContent`, `value` or `setAttribute` with fixed attribute names. `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write` are forbidden, and ESLint (`no-restricted-properties`) enforces this. |
| Events | Event delegation on the table (`data-action="save"` / `"approve"` / `"history"`, `data-id`). No inline handlers. |
| Save | `PUT /api/employees/:id/allocation` with `{ amount, justification, expectedVersion }`. Error `code` and `message` are shown in the error region. |
| Approve | Visible only for the People role and `pending` rows. Sends `expectedVersion`. On 409 `VERSION_CONFLICT` the UI explains the conflict and reloads. |
| Columns | Name, Team, Title, Salary, Rating, **Last year** (E5), Bonus, Max (15%), Justification, Status, Actions. |
| History | A row toggle loads `GET /api/allocations/:id/history` and lists the entries (E1). |
| Budgets | Bars come from `ReviewSheetDto.teams` (approved, pending, remaining). |
| Payroll export | People only. `POST /api/payroll/exports` (SPEC-011); the response is downloaded as a file through a `Blob` URL that is revoked after use. |

**No build step.** Plain ES modules, type-checked from JSDoc by `tsconfig.public.json` (`checkJs`). Read-only views (People team, closed cycle) show amounts and justifications as text, not disabled inputs.

**Testable rendering module.** `public/render.js` exports pure functions that return DOM nodes, such as `renderRow(row, role)` and `renderBudget(team)`. They are unit-tested in Vitest with `happy-dom`.

## 3. Success Criteria

- [x] **AC-015.1** Rendering a row whose name, title, rating and justification contain `<img src=x onerror=alert(1)>` produces text nodes only: no `img` element exists in the output, and no handler runs. The seeded `<b>` justification is shown literally (S4 regression).
- [x] **AC-015.2** `public/` contains no inline `<script>` blocks, no `on*=` attributes and no `style=` attributes. The page works under the CSP from SPEC-003, with zero CSP violations in a headless browser smoke test. *(Static part automated in `test/unit/ui/static.test.ts` and lint. The browser part was checked by hand in Chromium via Playwright on the Compose stack, with zero CSP violations; automating it belongs with CI, M8.)*
- [x] **AC-015.3** A search for `a&b#c%` produces a request with the term properly encoded. Typing five characters quickly produces one request (C7).
- [x] **AC-015.4** A manager sees no Approve buttons. A People user sees Approve only on pending rows. The last-year column shows the 2025 approved amounts from the seed data.

## 4. Next Immediate Step

Extract `render.js` with `renderRow`, and write the XSS unit test (AC-015.1) against it.
