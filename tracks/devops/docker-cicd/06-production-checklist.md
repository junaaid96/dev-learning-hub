# 6. Production checklist

Use this before a service takes real traffic. Each item links back to where the example app implements it.

## Configuration & secrets

- [ ] All config comes from environment variables or mounted files; the same image runs in every environment (`REDIS_URL`, `LOG_LEVEL`, `APP_VERSION` in `app/main.py`).
- [ ] Secrets live in a secrets manager (AWS Secrets Manager, GCP Secret Manager, Vault, Doppler, platform env vars), never in Git or images; rotated regularly.
- [ ] Safe defaults: debug off, verbose errors off, CORS restricted.
- [ ] Git history scanned for leaked secrets (gitleaks, GitHub secret scanning + push protection).

## Health & lifecycle

- [ ] **Liveness** endpoint (process alive) and **readiness** endpoint (can serve: dependencies reachable) (`/healthz/live`, `/healthz/ready` returns 503 when Valkey is down).
- [ ] Graceful shutdown on SIGTERM: stop accepting, finish in-flight requests, close connections (exec-form `CMD`, uvicorn handles SIGTERM).
- [ ] Startup doesn't crash if a dependency is briefly unavailable: retry with backoff.
- [ ] Database migrations run as a separate step, backward compatible (chapter 5).

## Observability

- [ ] Structured JSON logs to stdout with request IDs, no secrets or personal data (`JsonFormatter`).
- [ ] Metrics: RED (rate, errors, duration) per endpoint + saturation (CPU, memory, connection pools); Prometheus/OpenTelemetry.
- [ ] Distributed tracing (OpenTelemetry) across services.
- [ ] Dashboards and **SLO-based alerts** routed to an on-call rotation; runbooks for each alert.
- [ ] The running version is visible (`APP_VERSION` in readiness response and logs).

## Resources & scaling

- [ ] CPU/memory requests and memory limits set from load tests; the JVM/Node heap sized relative to the container (`-XX:MaxRAMPercentage=75`, `--max-old-space-size`).
- [ ] Horizontal autoscaling on a meaningful signal; at least 2 instances across zones for availability.
- [ ] Connection pools sized so `instances × pool size` doesn't exceed the database's `max_connections` (use PgBouncer if needed).
- [ ] Timeouts on every outbound call; retries with backoff and jitter only for idempotent operations; circuit breakers for flaky dependencies.

## Data

- [ ] Automated backups with point-in-time recovery; **restores tested** regularly (a backup you haven't restored is a hope, not a backup).
- [ ] RPO/RTO defined and achievable.
- [ ] Data encrypted at rest and in transit (TLS everywhere, including to the database where possible).

## Security

- [ ] Container runs as non-root, read-only root filesystem where possible, capabilities dropped (`USER app`, verified by `smoke_test.sh`).
- [ ] Minimal base image, rebuilt regularly; image scanning in CI (Trivy) fails on fixable HIGH/CRITICAL vulnerabilities.
- [ ] Dependencies pinned via lockfiles (`uv.lock`) and updated automatically (Dependabot/Renovate).
- [ ] SBOM and provenance attestation produced for each image (`sbom: true`, `provenance: mode=max` in `ci-example.yml`).
- [ ] CI uses least-privilege tokens, OIDC to the cloud, SHA-pinned third-party actions.
- [ ] HTTPS only, security headers, rate limiting, authentication on every non-public endpoint (see the [HTTP & security track](../../foundations/http-rest-web-security/README.md)).

## Delivery

- [ ] Every change goes through PR review and CI; main is protected.
- [ ] Deploys are automated, use immutable image tags/digests, and are zero-downtime (rolling/canary).
- [ ] One-command (or automatic) rollback to the previous version.
- [ ] Staging mirrors production closely enough to catch config and migration problems.

## Quick self-audit for the example app

```text
$ ./smoke_test.sh
 Container notes-smoke-cache-1  Healthy
 Container notes-smoke-api-1    Started
 Container notes-smoke-api-1    Restarting
 Container notes-smoke-api-1    Started
smoke test passed (runs as non-root user: app)

$ docker images notes-smoke-api --format '{{.Size}}'
269MB

$ docker run --rm -i hadolint/hadolint < Dockerfile     # Dockerfile lint
$ trivy image --severity HIGH,CRITICAL --ignore-unfixed notes-smoke-api
```

## Exercise

Audit one of your own services (or the [FastAPI CRUD track](../../backend/fastapi-crud/README.md)) against this list. Which three missing items carry the most risk, and what would it take to fix each?

::: details Typical answer
For most learning projects: no readiness/liveness endpoints and graceful shutdown (deploys drop requests), secrets in `.env` files committed or baked into images, and no tested backups. Fixes: add health endpoints and exec-form CMD; move secrets to platform env vars and scan history with gitleaks; enable managed database backups with PITR and run a restore drill.
:::
