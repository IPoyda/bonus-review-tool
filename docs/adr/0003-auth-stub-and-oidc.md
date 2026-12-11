# ADR-0003: Stubbed authentication with server-side identity; OIDC in production

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

The prototype trusts the `X-Role` and `X-User-Email` request headers (S1), so anyone can act as the People team. The approval and export endpoints additionally accept a static shared key passed in the URL (S5).

Single sign-on is not available for this assignment. Authentication may be stubbed, but the production approach must be explained.

## Decision

**Identity and roles are always resolved on the server.** The client never states who it is or which role it has. Only the way a user *logs in* is stubbed.

- **Users.** The `auth` module owns a `users` table (id, email, display name, role). Seeds create the three managers and one People team user from the prototype.
- **Dev login (stub).** `POST /api/auth/dev-login` takes `{ userId }` and issues a session. It exists only when `AUTH_MODE=dev-stub`. Configuration refuses to start with `AUTH_MODE=dev-stub` when `NODE_ENV=production`. The frontend's "View as" dropdown becomes a login picker that calls this endpoint.
- **Session.** A signed, HttpOnly cookie with `SameSite=Strict` and `Secure` (outside local development), and a short lifetime. The signing secret comes from config and has no default.
- **Authorization.** The `authenticate` middleware resolves the `Principal` from the session. Services decide what that principal may do (ADR-0001).
- **CSRF.** State changes use `POST` with JSON bodies only. `SameSite=Strict` cookies plus an `Origin` check close the remaining gaps. The shared `PEOPLE_TEAM_KEY` and the GET-based approval are **removed**.

### Production: OIDC

- **Flow.** OIDC Authorization Code flow with PKCE against the company IdP (Okta, Entra ID or Google Workspace), using a certified library (`openid-client`).
- **Roles.** Roles come from **IdP group claims**, for example `bonus-tool-people`. The manager relationship comes from the organization data, not from the token. This keeps BR4 tied to the directory, which is the source of truth.
- **Users.** A user is provisioned just in time on first login, keyed by the IdP subject (`sub`), never by email alone.
- **Sessions.** The same signed cookie, revocable through a per-user session version (see the addendum). IdP tokens stay on the server and are never exposed to browser JavaScript.
- **Swapping the stub.** Replacing the stub means adding `AUTH_MODE=oidc` with its login and callback routes. Services and authorization rules do not change, because they depend only on `Principal`.

## Consequences

- The stub cannot be used to impersonate anyone in production: the configuration check fails closed.
- Tests log in through the same endpoint the UI uses, so authorization is exercised end to end.
- Reminder emails can no longer approve with one click. They link to the app instead, where the reviewer logs in and approves. This is deliberate (S5).

## Alternatives considered

- **Keep identity in headers, add a shared secret.** Still spoofable by anyone who has the secret, and the secret leaks through logs and URLs.
- **Basic auth with per-user passwords.** Introduces password storage and rotation that SSO will replace anyway.
- **Bearer JWTs stored in `localStorage`.** Any XSS can read them (S4 shows the risk is real).

## Addendum: revocable sessions and a single role (review, 2026-12-10)

The review found that "sessions stay server-side" contradicted the stateless HMAC cookie in SPEC-006. A copied cookie would stay valid after logout until it expired. This addendum clarifies the mechanism:

- **The cookie carries a session version.** Its payload is `{ sub, sv, iat, exp }`. Each user row holds `session_version`. On every request, `authenticate` loads the user **from the primary database** and rejects the cookie unless `sv` equals the stored version.
- **Logout revokes every session of that user** by incrementing `session_version`. An operator can do the same to lock a user out immediately. With OIDC, the same column revokes sessions after an IdP-initiated logout.
- **Each user has exactly one role** (`manager` or `people`), which is what the rules need. If someone ever needs both, that is a new ADR.
