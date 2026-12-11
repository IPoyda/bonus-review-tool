# Deploying, running and monitoring on Kubernetes and AWS (E6)

This is a design, not a deployment: the repository has no Helm chart or Terraform yet. It names what the app already provides, and what is still missing before go-live.

## Before go-live

- **Real login (E2).** Production refuses the dev-login stub (config rule V2). `AUTH_MODE=oidc` refuses to start until OIDC is built (V3, [ADR-0003](../adr/0003-auth-stub-and-oidc.md)).
- **TLS to MySQL.** The app sets no `ssl` option on its MySQL connections (`src/db/connection.ts`), and config accepts no TLS parameter (V10). Add TLS with the RDS CA bundle and make it mandatory in production. Production already refuses the insecure workaround, `allowPublicKeyRetrieval` (V9).
- **Shared rate limits.** The login and export limits live in each pod's memory. With more than one replica they become per-pod limits. Move them to a shared store, or to AWS WAF at the load balancer.
- **An image publish job.** CI builds and scans the image, then discards it. Add a job that pushes the scanned image to ECR by digest, so the image that runs is the one that was scanned.

## Topology

| Concern | Choice | Why |
|---|---|---|
| Compute | The company's EKS cluster, a `Deployment` with 2 replicas spread across zones; no autoscaler for an internal tool | The image runs as a non-root user and holds only `node`, so the pod can use `runAsNonRoot` and a read-only root filesystem. |
| Ingress | AWS Load Balancer Controller → ALB in IP mode, TLS from ACM | Set `TRUST_PROXY=1` (one proxy: the ALB). The rate limits then use the address the ALB appended. Config refuses `true`, which would let a client pick its own address through `X-Forwarded-For`. |
| Database | RDS for MySQL 8.4, a small Multi-AZ instance, encrypted with KMS, in private subnets | It is the database the code is tested against. |
| Secrets | Secrets Manager → External Secrets Operator → env vars `SESSION_SECRET`, `MYSQL_URL` | Config fails fast on a missing secret or one shorter than 32 characters (V1). The app needs no AWS access. The operator gets it through EKS Pod Identity. Env vars change only on restart, so rotating a secret rolls the pods. Enable KMS envelope encryption for Kubernetes secrets. |
| Network | Security groups for pods: only the app pods reach RDS on 3306. A `NetworkPolicy` denies other ingress. | The database is reachable from nothing else. |
| Images | ECR with immutable tags; deploy by digest | See the publish job above. |

Sessions need no sticky routing: the cookie is signed, and revocation is a version number in the `users` table, so any replica can check it.

## Deploying

1. CI (`.github/workflows/ci.yml`) passes on the merge commit, and the publish job pushes the scanned image.
2. **Migrations run as a Kubernetes `Job`** from the same image: `node dist/cli/migrate.js --dialect mysql`, without `--seed`. It runs before the rollout (a Helm pre-upgrade hook or an Argo CD sync wave). The rollout waits for the job and stops if it fails. The migrator takes a MySQL `GET_LOCK`, so two runs cannot apply migrations at once.
3. **Migrations must be backward compatible** (expand, then contract), because old pods keep serving during a rolling update. A column is added in one release and read in the next. Dropping it waits until no running version uses it.
4. Take an RDS snapshot before any migration that changes or removes data. MySQL DDL is not transactional; [the runbook](../runbooks/db-migration.md) covers recovering an interrupted migration.
5. The rolling update uses `maxUnavailable: 0`. Label the namespace `elbv2.k8s.aws/pod-readiness-gate-inject=enabled`, so a new pod gets traffic only after the ALB sees it healthy. Point the ALB health check at `/readyz`.

Deploy through GitOps (Argo CD) or Helm from CI. Either way, CI reaches AWS through GitHub's OIDC federation, not stored access keys.

## Running

- **Probes.** Liveness `GET /healthz` checks the process only, so a database outage does not restart every pod. Readiness `GET /readyz` pings the database and returns 503 while it is down.
- **Shutdown.** On SIGTERM the app stops accepting connections and drains for up to 10 s. Add a short `preStop` sleep so the ALB deregisters the pod first. Set `terminationGracePeriodSeconds` above the two combined.
- **Resources.** Set requests and limits from a load test. Add a `PodDisruptionBudget` with `minAvailable: 1`.
- **Backups.** RDS automated backups with point-in-time recovery. Restore into a scratch instance once per cycle to prove it works.
- **Access.** Production database access is restricted to a small break-glass group, and every session is logged.

## Monitoring

- **Logs.** The app writes JSON to stdout (pino). Salary values, justifications, cookies and secrets are redacted, and database errors drop their SQL and row values (S9). Fluent Bit ships the logs to CloudWatch Logs, with restricted read access and a set retention.
- **Metrics.** The app has no `/metrics` endpoint yet. Start with what AWS measures:
  - ALB request count, 5xx rate and p95 latency;
  - pod restarts and readiness failures (Container Insights);
  - RDS CPU, connections and free storage.

  Request-level metrics from the app are listed in the README under "What remains". Their labels must never hold IDs or amounts.
- **Alerts** go to the owning team's on-call:
  - 5xx rate above baseline for 5 minutes;
  - `readyz` failing on all pods;
  - a failed migration job;
  - RDS storage running low;
  - a failed backup.

  A spike in 401s or 403s can mean someone is probing the app, so it goes to security.
- **Audit.** Every bonus change writes an `allocation_history` row in the same transaction as the change, and every payroll export writes an `export_log` row (E1). These rows are the audit trail; logs are for operations.
