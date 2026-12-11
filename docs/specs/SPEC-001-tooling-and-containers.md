# SPEC-001: Tooling, container and Compose skeleton

- **Status:** Implemented
- **Milestone:** M2
- **Covers:** R1, R3, P1, P2, P3, ADR-0006
- **Depends on:** —

## 1. Context & Objective

The prototype cannot be started as delivered: it expects `server.js` but ships `server.txt` (P1). It can only be set up on Replit (P2). It has no tests and no lockfile (P3).

This increment turns the repository into a TypeScript project. It has strict compiler settings, lint rules that enforce module boundaries (ADR-0001), a test runner, a production container image, and a Compose file that later specs fill in.

No application behaviour changes in this step. The prototype files move to `legacy/`, as a reference until M7.

## 2. Contracts / Interface

**npm scripts** (`package.json`, `"type": "module"`, `"engines": { "node": ">=24 <25" }`):

| Script | Does |
|---|---|
| `dev` | Run `src/main.ts` with watch (tsx) |
| `build` | `tsc -p tsconfig.build.json` → `dist/` |
| `start` | `node dist/main.js` |
| `lint` / `lint:fix` | ESLint (typescript-eslint, boundaries plugin) |
| `format` / `format:check` | Prettier |
| `typecheck` | `tsc --noEmit` |
| `test` / `test:unit` / `test:integration` / `test:e2e` | Vitest projects; integration and e2e need Docker |
| `check` | `typecheck && lint && format:check && test:unit` |
| `db:migrate` | Migrator CLI (SPEC-004): `-- --dialect mysql [--seed] [--status]` |

**TypeScript.** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `module`/`moduleResolution: NodeNext`, `target: ES2023`.

**Lint boundary rule.** Files in `src/modules/<a>/**` may import from `src/modules/<b>/**` only through `src/modules/<b>/index.ts`.

**Dockerfile** (multi-stage):
- `deps` runs `npm ci`;
- `build` runs `tsc`;
- `runtime` is `node:24-alpine`, with production deps only, `USER node`, `EXPOSE 3000`, and `HEALTHCHECK` → `GET /healthz`.

**docker-compose.yml** (skeleton; later specs complete it):

```yaml
services:
  mysql:     { image: "mysql:8.4", healthcheck: mysqladmin ping }
  migrate:   { build: ., command: ["node", "dist/cli/migrate.js", "--dialect", "mysql", "--seed"], depends_on: { mysql: healthy } }
  app:       { build: ., environment: { DB_DIALECT: mysql, … }, ports: ["127.0.0.1:${APP_PORT:-3000}:3000"], depends_on: { migrate: completed_successfully } }
```

**Compose rules.** Images are pinned by multi-arch digest. The app is published on `127.0.0.1` only, because the dev-stub login must not be reachable from the network. Databases are not published. The one-shot `migrate` service disables the image healthcheck. Compose runs MySQL only; PostgreSQL runs only in the integration suite (ADR-0007 amendment).

**Env files.** `.env.example` (repository root) lists every variable from SPEC-002, with safe local values and comments. Real `.env` files are git-ignored. Compose sets local, throwaway credentials inline.

**Repository layout.** As in [`architecture.md` §8](../architecture.md#8-source-tree). Empty module folders are not committed.

## 3. Success Criteria

- [x] **AC-001.1** On a clean clone, `npm ci && npm run check` passes. *(Proven by command: the CI `check` job and `npm run ci:local`.)*
- [x] **AC-001.2** A file that imports `src/modules/bonus/services/*` from another module fails `npm run lint`, with a boundaries error. *(`test/unit/tooling/boundaries.test.ts`, using fixtures, plus a layer-direction case.)*
- [x] **AC-001.3** `docker build .` produces an image that runs as a non-root user (`docker run … id -u` ≠ 0) and contains no `src/`, tests or dev dependencies. *(Proven by command: the CI `image` job builds the image; the non-root user and its contents were checked with `docker run`.)*
- [x] **AC-001.4** `docker compose config` validates. `git ls-files` contains no `.env` file other than `.env.example`. The credentials in `docker-compose.yml` are local, throwaway values and are commented as such. *(Proven by command: `docker compose up` in the CI `e2e-compose` job fails on an invalid file; `.gitignore` excludes `.env`, and gitleaks scans the history for secrets.)*
- [x] **AC-001.5** The prototype files exist only under `legacy/` and are excluded from build, lint and Docker context. Tested in `test/unit/tooling/repository-layout.test.ts`.

## 4. Next Immediate Step

Create `package.json`, `tsconfig*.json`, ESLint and Prettier configs, and Vitest projects (`unit`, `integration`, `e2e`), then move the prototype into `legacy/` with `git mv`.
