---
paths:
  - "public/**"
---

# Frontend rules (SPEC-015)

The page runs under a strict CSP (`script-src 'self'`, no inline code). It shows confidential data, so treat every value from the API as untrusted, including values typed by managers.

- **Render untrusted values** with `textContent`, `value`, or `setAttribute` with a fixed attribute name. **Forbidden:** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, and string handlers in `setTimeout`.
- **No inline code:** no `<script>` blocks, `on*=` attributes or `style=` attributes. Handle events through delegation, with `data-action` and `data-id` attributes.
- **Build query strings** with `URLSearchParams`. Never concatenate user input into URLs.
- **Identity:** use `/api/me` and the session cookie. Never send identity headers.
- **Writes:** send `expectedVersion` where the API accepts it, and explain `409 VERSION_CONFLICT` to the user before reloading.
- **JSDoc is for types only.** `tsconfig.public.json` type-checks `public/*.js` from JSDoc (`checkJs`). Use `@type`, `@typedef`, `@property`, `@param`, `@returns`, `@template` and `@callback` with types and names, and no description text. Other comments follow `AGENTS.md` (Code style): only for a non-obvious variable or decision.
- **Testing:** keep the rendering functions pure, in `public/render.js`, and unit-test them with happy-dom. Every new field that is rendered gets an XSS test case.
