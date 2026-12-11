# Module `auth`

Authentication and sessions (SPEC-006, ADR-0003).

- **Owns tables:** `users`
- **Public API (`index.ts`):** `createAuthModule(deps)` → `{ api: AuthApi, router, authenticate, requireRole }`; `AuthApi.getPrincipal`, `AuthApi.getUsers`.
- **Ports it consumes:** —
- **Specs:** SPEC-006, ADR-0003

## Invariants

- Identity comes only from the signed `brt_session` cookie (`{sub, sv, iat, exp}`); never from headers, query strings or bodies (S1, S5).
- The role is loaded from the database on every request; a cookie is valid only while its `sv` equals `users.session_version`.
- Logout increments `session_version` in a `UnitOfWork.run` transaction, which revokes every session of that user.
- Dev login and dev users exist only in `AUTH_MODE=dev-stub`; config refuses that mode in production (V2).
- Unknown or malformed user ids are 401 without saying which.

Keep this file in step with `index.ts` and the owned tables (see `.claude/rules/module-boundaries.md`).
