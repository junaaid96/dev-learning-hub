# 5. CD & deployment strategies

## Continuous delivery vs continuous deployment

| | Continuous delivery | Continuous deployment |
|---|---|---|
| Every change on main is… | built, tested and **deployable** | **deployed to production automatically** |
| Production release | a button / approval | no human step |
| Needs | good tests, staging | excellent tests, monitoring, automatic rollback, feature flags |

The [DORA](https://dora.dev) research measures delivery performance with four key metrics: **deployment frequency**, **lead time for changes**, **change failure rate**, and **time to restore service**. Elite teams deploy on demand (many times per day) with lead times under a day and recover in under an hour; small, frequent deploys are *safer*, not riskier.

## Build once, promote everywhere

```mermaid
flowchart LR
  C[commit abc123] --> B[build image<br/>notes-api:abc123]
  B --> D1[dev] --> D2[staging] --> D3[production]
  CFG1[(dev config)] -.-> D1
  CFG2[(staging config)] -.-> D2
  CFG3[(prod config + secrets)] -.-> D3
```

The **same image** (same digest) moves through environments; only configuration differs (twelve-factor: config in the environment). Never rebuild per environment: you'd be testing one artefact and shipping another.

## Strategies

| Strategy | How | Rollback | Extra cost | Risk |
|---|---|---|---|---|
| **Recreate** | stop v1, start v2 | redeploy v1 | none | downtime |
| **Rolling** | replace instances in batches (e.g. 25% at a time) | roll back in batches | small surge capacity | both versions serve traffic during rollout |
| **Blue-green** | run v2 (green) alongside v1 (blue), switch the router at once | switch back instantly | 2× capacity during switch | all users move at once |
| **Canary** | send 1% → 5% → 25% → 100% of traffic to v2 while watching metrics | shift traffic back | small | lowest: problems hit few users |
| **Shadow / dark launch** | mirror real traffic to v2, discard its responses | n/a | extra capacity | none to users; tests performance |
| **Feature flags** | deploy code dark, enable per user/segment at runtime | flip the flag | flag service | decouples deploy from release |

```mermaid
flowchart LR
  LB[Router / LB] -->|95%| V1[v1 stable × 10]
  LB -->|5%| V2[v2 canary × 1]
  V2 --> M{error rate, p99 latency<br/>vs v1 for 10 min}
  M -->|healthy| P[promote: 25% → 50% → 100%]
  M -->|degraded| R[automatic rollback to 0%]
```

Tools: Kubernetes Deployments (rolling by default), Argo Rollouts / Flagger (canary and blue-green with automated analysis), AWS CodeDeploy, managed platforms with zero-downtime deploys (Render, Fly.io, Cloud Run traffic splitting). Feature flags: OpenFeature SDKs with providers such as LaunchDarkly, Unleash, Flagsmith, or the Flags SDK on Vercel.

## Database migrations without downtime

During a rolling or canary deploy, **old and new code run at the same time against the same database**. Schema changes must be compatible with both: the **expand → migrate → contract** pattern.

Example: rename `users.name` to `users.full_name`.

| Step | Deploy | Schema | Code |
|---|---|---|---|
| 1. Expand | release N | `ADD COLUMN full_name` (nullable) | writes both columns, reads `name` |
| 2. Migrate | job | backfill `full_name` in batches | |
| 3. Switch reads | release N+1 | | reads `full_name`, still writes both |
| 4. Contract | release N+2 | `DROP COLUMN name` | only `full_name` |

Rules: never rename/drop a column in the same release that stops using it; add columns as nullable or with a default (PostgreSQL 11+ adds constant defaults instantly); create indexes `CONCURRENTLY`; run migrations as a separate step or job before the new code rolls out; make migrations idempotent and forward-only. See the [SQL track, chapter 7](../../backend/sql-databases/07-migrations-operations.md).

## Rollbacks

- Keep the previous image tags; a rollback is "deploy the previous digest" (seconds with blue-green/canary, minutes with rolling).
- Database changes make rollbacks hard: that's why expand/contract keeps the schema backward compatible.
- Prefer **roll forward** (a quick fix) only when rollback is impossible; prefer **rollback first, debug later** otherwise.
- Automate it: canary analysis or alerts on SLO burn rate trigger rollback without waiting for a human.

## Kubernetes in five minutes

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: notes-api }
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }    # never fewer than 3 ready pods
  selector: { matchLabels: { app: notes-api } }
  template:
    metadata: { labels: { app: notes-api } }
    spec:
      securityContext: { runAsNonRoot: true }
      containers:
        - name: api
          image: ghcr.io/junaaid96/notes-api@sha256:9f86d08…   # immutable digest
          ports: [{ containerPort: 8000 }]
          env:
            - name: REDIS_URL
              valueFrom: { secretKeyRef: { name: notes-secrets, key: redis-url } }
          resources:
            requests: { cpu: 100m, memory: 128Mi }
            limits: { memory: 256Mi }
          readinessProbe: { httpGet: { path: /healthz/ready, port: 8000 }, periodSeconds: 5 }
          livenessProbe: { httpGet: { path: /healthz/live, port: 8000 }, periodSeconds: 10 }
          securityContext: { readOnlyRootFilesystem: true, allowPrivilegeEscalation: false }
---
apiVersion: v1
kind: Service
metadata: { name: notes-api }
spec:
  selector: { app: notes-api }
  ports: [{ port: 80, targetPort: 8000 }]
```

| Object | Role |
|---|---|
| Pod | one or more containers scheduled together |
| Deployment | desired replicas + rolling updates of pods |
| Service | stable virtual IP / DNS name load-balancing to ready pods |
| Ingress / Gateway API | HTTP routing and TLS from outside the cluster |
| ConfigMap / Secret | configuration and credentials |
| HorizontalPodAutoscaler | scale replicas on CPU/memory/custom metrics |

**GitOps** (Argo CD, Flux): the desired state lives in Git; a controller in the cluster continuously applies it. Deploying = merging a PR that changes the image tag.

**Do you need Kubernetes?** For a handful of services, managed platforms (Render, Fly.io, Railway, Cloud Run, ECS/Fargate, App Service) give you rolling deploys, autoscaling, TLS and logs with far less operations work. Kubernetes pays off with many services, platform teams, or specific portability needs.

## Exercises

1. A deploy renames a column and the new code uses the new name. During the rolling update, half the requests fail. Explain and redesign the rollout.
2. Choose a strategy: (a) an internal admin tool used by 5 people, (b) a payment API, (c) a redesign of the checkout page you want to A/B test.
3. Write the Kubernetes rolling-update settings that guarantee zero reduction in capacity during a deploy of 4 replicas.

::: details Solutions
1. Old pods still query the old column name, which no longer exists. Use expand/contract: add the new column, dual-write, backfill, switch reads in a later release, and drop the old column only after no running code uses it.
2. (a) rolling or even recreate in off-hours; (b) canary with automated analysis on error rate/latency and instant rollback; (c) deploy dark behind a feature flag, then a percentage rollout/A-B experiment by user segment.
3. `strategy.rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }` with readiness probes, so a new pod must be ready before an old one is terminated.
:::

## Interview questions

::: details Blue-green vs canary?
Blue-green runs two full environments and switches all traffic at once (instant rollback, 2× resources); canary gradually shifts a small percentage of traffic to the new version while comparing metrics (limits blast radius).
:::

::: details How do you deploy database schema changes with zero downtime?
Backward-compatible migrations using expand → migrate → contract, run before code rollout, with concurrent index builds and batched backfills.
:::

::: details What are the DORA metrics?
Deployment frequency, lead time for changes, change failure rate and time to restore service.
:::
