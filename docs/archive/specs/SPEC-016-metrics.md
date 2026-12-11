# SPEC-016: Metrics

- **Status:** Withdrawn by [ADR-0007](../../adr/0007-direct-mysql-cutover.md): the dual-write migration was cut. Archived as a design record: nothing described here exists in the code.
- **Milestone:** M8
- **Covers:** E4 (metrics part), ADR-0002 (observability required before phase 1)
- **Depends on:** SPEC-003, SPEC-012, SPEC-013

## 1. Context & Objective

Moving between migration phases is gated on numbers: outbox lag, mirror failures and shadow mismatches. Normal operation also needs request rates and latency.

This increment exposes Prometheus metrics. Labels have **low cardinality and contain no PII**: no user IDs, employee IDs, names or amounts. The endpoint is off by default. Where it is enabled, it is meant to be reachable only from inside the cluster, which the operations doc covers.

## 2. Contracts / Interface

**Endpoint.** `GET /metrics` (Prometheus text format), mounted only when `METRICS_ENABLED=true`. It requires no session. Network policy restricts access to it; see `docs/operations/kubernetes-aws.md`.

**Metrics** (prefix `brt_`, plus `prom-client` default process metrics):

| Name | Type | Labels | Meaning |
|---|---|---|---|
| `brt_http_request_duration_seconds` | histogram | `method`, `route` (template), `status_class` (`2xx`…) | Request latency |
| `brt_business_rule_rejections_total` | counter | `rule` (`BR1`, `BR2`, `D6`, …) | How often rules block a write |
| `brt_allocations_approved_total` | counter | — | Approvals |
| `brt_payroll_exports_total` | counter | — | Payroll exports |
| `brt_db_query_duration_seconds` | histogram | `dialect`, `role` (`primary`/`mirror`/`read`/`shadow`) | Per-database latency |
| `brt_outbox_pending` | gauge | — | Unapplied, not dead-lettered events |
| `brt_outbox_oldest_pending_age_seconds` | gauge | — | Replication lag |
| `brt_outbox_dead_letter_total` | counter | `table` | Dead-lettered events |
| `brt_mirror_apply_failures_total` | counter | `table`, `reason` (`timeout`/`error`/`circuit_open`) | Mirror write failures |
| `brt_shadow_read_mismatch_total` | counter | `query` | Parity failures (SPEC-013) |
| `brt_shadow_read_error_total` | counter | `query` | Shadow query errors |
| `brt_migration_phase_info` | gauge (= 1) | `primary`, `mirror`, `read_from`, `shadow`, `writes_paused` | Current flags |

```ts
// src/shared/metrics.ts: one registry, typed accessors; modules never create metrics ad hoc
interface Metrics {
  observeHttp(method: string, route: string, status: number, seconds: number): void;
  ruleRejected(rule: 'BR1' | 'BR2' | 'D6' | 'D3'): void;
  // …one method per metric above
  render(): Promise<string>;
}
```

**Alert thresholds** (documented in the runbook; not configured in this repo):
- `brt_outbox_oldest_pending_age_seconds > 60` for 5 minutes;
- any increase of `brt_outbox_dead_letter_total`;
- `brt_shadow_read_mismatch_total` increasing during phase 2 or 3.

## 3. Success Criteria

- [ ] **AC-016.1** With `METRICS_ENABLED=false`, `/metrics` returns 404. With `true`, it returns valid Prometheus text that a parser test accepts.
- [ ] **AC-016.2** After a rejected save (BR2) and a successful approve, `brt_business_rule_rejections_total{rule="BR2"}` and `brt_allocations_approved_total` have each increased by 1.
- [ ] **AC-016.3** A label-safety test scrapes `/metrics` after a full end-to-end run and asserts that no seeded email, name, UUID or amount string appears anywhere in the output.
- [ ] **AC-016.4** With the mirror paused (SPEC-012, AC-012.2), `brt_outbox_pending` > 0 and `brt_mirror_apply_failures_total` increases. After the drain completes, the gauge returns to 0.

## 4. Next Immediate Step

Create the `Metrics` registry with the HTTP histogram and the label-safety test (AC-016.3), then add the migration metrics.
