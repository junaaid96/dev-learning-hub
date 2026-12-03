# Docker, CI/CD & Deployment

"It works on my machine" stops being an excuse once your app ships as a container image and every change goes through an automated pipeline. This track covers containers from first principles, production-grade Dockerfiles, multi-service development with Compose, CI/CD with GitHub Actions, deployment strategies (rolling, blue-green, canary) and a production readiness checklist.

The [`example-app/`](example-app) is a small **FastAPI + Valkey (Redis-compatible)** notes service with everything wired up:

- a **multi-stage Dockerfile** (uv builder → slim runtime, non-root user, healthcheck, dependency layer caching): **269 MB** final image of which only 52 MB is the app and its dependencies;
- a **compose.yml** with a health-gated dependency and a named volume;
- **4 pytest tests** plus a **smoke_test.sh** that builds the stack, calls the API, restarts the container to prove data persists, and checks the process runs as non-root;
- an example GitHub Actions pipeline ([`ci-example.yml`](example-app/ci-example.yml)): test → build → scan → push to GHCR → deploy.

```mermaid
flowchart LR
  Dev[git push] --> CI[CI: lint + tests]
  CI --> B[Build image<br/>tag = git SHA]
  B --> S[Scan: Trivy<br/>SBOM + provenance]
  S --> R[(Registry: GHCR)]
  R --> ST[Deploy staging]
  ST --> SM[Smoke tests]
  SM --> A{Approve}
  A --> P[Production<br/>rolling / canary]
  P --> M[Monitor + auto-rollback]
```

## Chapters

| # | Chapter | You will learn |
|---|---|---|
| 1 | [Containers & images](01-containers-images.md) | what a container really is (namespaces, cgroups), images and layers, registries, the essential CLI |
| 2 | [Dockerfile best practices](02-dockerfile-best-practices.md) | layer caching, multi-stage builds, small and secure images, non-root, signals, Java/Node/Python examples |
| 3 | [Docker Compose](03-docker-compose.md) | multi-container dev environments, networks, volumes, healthchecks, profiles, env files |
| 4 | [CI with GitHub Actions](04-github-actions-ci.md) | workflows, jobs, matrices, caching, path filters, services, secrets and OIDC, reusable workflows, security |
| 5 | [CD & deployment strategies](05-deployment-strategies.md) | environments, rolling, blue-green, canary, feature flags, database migrations, rollbacks, Kubernetes basics |
| 6 | [Production checklist](06-production-checklist.md) | config and secrets, health checks, logging/metrics/tracing, resource limits, backups, security scanning |
| 7 | [Interview questions](07-interview-qa.md) | 30 questions with answers + scenarios |

## Run the example

```bash
cd tracks/devops/docker-cicd/example-app
uv sync && uv run pytest                    # 4 tests, no Docker needed (in-memory store)
docker compose up --build                   # http://localhost:8000/docs (API_PORT=8080 to change)
./smoke_test.sh                             # full container smoke test on port 18080
```

```bash
curl -s -X POST localhost:8000/api/notes -H 'Content-Type: application/json' -d '{"text":"hello"}'
curl -s localhost:8000/api/notes
curl -s localhost:8000/healthz/ready
```
