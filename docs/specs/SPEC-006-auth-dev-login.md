# SPEC-006: Auth: users, dev login, session, authenticate

- **Status:** Implemented
- **Milestone:** M5
- **Covers:** S1, S5 (shared key removal), BR5 and BR6 (foundation), ADR-0003
- **Depends on:** SPEC-003, SPEC-005

## 1. Context & Objective

In the prototype the client declares its own role and email through request headers (S1). The People team's actions are also reachable with a shared key passed in the URL (S5).

This increment makes identity server-side:
- the `auth` module owns `users`;
- a **dev-only** login issues a signed session cookie;
- every API request resolves a `Principal` from that cookie, and nothing else.

Production SSO (OIDC) replaces only the login step later (ADR-0003, E2).

## 2. Contracts / Interface

**Endpoints:**

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/auth/dev-users` | none, only when `AUTH_MODE=dev-stub` | — | `200 DevUserDto[]` (`{ id, displayName, role }`; no email) |
| `POST /api/auth/dev-login` | none, only when `AUTH_MODE=dev-stub`; rate-limited per IP (`AUTH_LOGIN_RATE_LIMIT`, default 10/min) | `{ userId: UserId }` | `204` + `Set-Cookie`; `401 UNAUTHENTICATED` for an unknown user |
| `POST /api/auth/logout` | session | — | `204`, cookie cleared, and the user's `session_version` is incremented, which revokes every session of that user |
| `GET /api/me` | session | — | `200 { id, email, displayName, role }` |

When `AUTH_MODE` is not `dev-stub`, the dev routes are **not mounted**, so they return 404.

**Session cookie** `brt_session`:
- Value: `base64url(payload).base64url(HMAC-SHA256(SESSION_SECRET, payload))`, with payload `{ sub: UserId, sv: number, iat: number, exp: number }`. `sv` is the user's `session_version` at login (ADR-0003 addendum).
- Attributes: `HttpOnly; SameSite=Strict; Path=/; Max-Age=SESSION_TTL_MINUTES*60`, plus `Secure` when `env=production`.
- The signature is compared in constant time.
- The role is **not** stored in the cookie. On every request the user is loaded from the database. The cookie is rejected unless `sv` matches, so role changes and revocations take effect immediately.

**Module API** (`src/modules/auth/index.ts`):

```ts
interface AuthApi {
  getPrincipal(userId: UserId): Promise<Principal | null>;
  getUsers(ids: readonly UserId[]): Promise<ReadonlyMap<UserId, { displayName: string }>>;  // for history actor names
}
function authenticate(auth: AuthApi, cfg: AppConfig['auth']): RequestHandler;   // sets req.principal, or 401
function requireRole(...roles: Role[]): RequestHandler;                            // 403 FORBIDDEN otherwise
declare module 'express-serve-static-core' { interface Request { principal?: Principal } }
```

**Removed behaviour.** `X-Role` and `X-User-Email` are ignored. `PEOPLE_TEAM_KEY` and every `?key=` parameter are gone.

## 3. Success Criteria

- [x] **AC-006.1** A request with `X-Role: people` and `X-User-Email: priya.shah@example.com` but no session gets `401` on every `/api/**` route except the dev-auth routes (S1 regression).
- [x] **AC-006.2** These cookies are all rejected with `401`:
  - a tampered payload;
  - a wrong signature;
  - an expired `exp`;
  - a cookie for a user deleted after login;
  - a cookie captured **before** that user logged out (revoked through `session_version`).
- [x] **AC-006.3** With `AUTH_MODE=dev-stub`, logging in as each seeded user makes `/api/me` return that user's role. When the auth module is constructed with any other mode, `POST /api/auth/dev-login` returns 404. That case is a module-level test that does not go through `loadConfig`, because V3 rejects `oidc`.
- [x] **AC-006.4** The `Set-Cookie` header has `HttpOnly`, `SameSite=Strict` and `Path=/`, plus `Secure` when `NODE_ENV=production`. The cookie value contains no email or role.
- [x] **AC-006.5** `requireRole('people')` returns `403 FORBIDDEN` to a manager session, and calls `next()` for a People session.

## 4. Next Immediate Step

Write the cookie signing and verification functions with unit tests (AC-006.2), then the `users` repository contract test on both dialects.
