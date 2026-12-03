# 2. Scaling & load balancing

## From one server to many

```mermaid
flowchart LR
  subgraph S1["Stage 1: single box"]
    a1[App + DB on one VM]
  end
  subgraph S2["Stage 2: split DB"]
    b1[App] --> b2[(DB)]
  end
  subgraph S3["Stage 3: horizontal app tier"]
    c0[LB] --> c1[App] & c2[App]
    c1 & c2 --> c3[(DB primary)] --> c4[(replica)]
  end
  subgraph S4["Stage 4: cache, CDN, queue"]
    d0[CDN] --> d1[LB] --> d2[Apps] --> d3[(Cache)]
    d2 --> d4[(Sharded DB)]
    d2 --> d5[[Queue]] --> d6[Workers]
  end
  S1 --> S2 --> S3 --> S4
```

Most products never need stage 4. A single PostgreSQL primary on a large machine with a couple of replicas serves surprisingly large businesses. **Scale when measurements say so**, not on day one.

## Vertical vs horizontal scaling

| | Vertical (scale up) | Horizontal (scale out) |
|---|---|---|
| How | bigger machine (more CPU/RAM/IOPS) | more machines behind a load balancer |
| Limits | biggest instance available (hundreds of vCPUs, TBs of RAM) | practically unlimited for stateless tiers |
| Complexity | none in code | needs stateless services, LB, distributed data |
| Failure | single point of failure | survives instance loss |
| Good for | databases (first), quick wins | web/API tiers, workers |

## Stateless services

To add and remove app servers freely, no request may depend on memory of a specific server:

| State | ❌ Stored in the app server | ✅ Moved to |
|---|---|---|
| user session | in-process memory | signed cookie / JWT, or Redis session store |
| uploaded files | local disk | object storage (S3, R2, GCS) |
| caches | per-process map (OK only as an L1 cache) | Redis / Memcached |
| scheduled jobs | `cron` on one box | a scheduler with leader election or a managed queue |
| WebSocket connections | inherently sticky | connection gateway + pub/sub so any server can deliver |

This is factor VI of the [Twelve-Factor App](https://12factor.net/processes): processes are stateless and share nothing.

## Load balancers

A load balancer spreads requests across healthy instances and is the entry point for TLS, routing and protection.

| | L4 (transport) | L7 (application) |
|---|---|---|
| Sees | IPs, ports, TCP/UDP | HTTP: host, path, headers, cookies |
| Can | forward connections very fast | route `/api` vs `/static`, rewrite, terminate TLS, retry, rate limit, add headers |
| Examples | AWS NLB, HAProxy (TCP mode), Linux IPVS | AWS ALB, NGINX, Envoy, HAProxy (HTTP), Traefik, Cloudflare |

### Algorithms

| Algorithm | How | When |
|---|---|---|
| Round robin | next server in turn | identical servers, similar requests |
| Weighted round robin | bigger servers get more | mixed instance sizes, canary 5% |
| Least connections / least outstanding requests | the least busy | long or uneven requests |
| Power of two choices | pick 2 at random, use the less loaded | large fleets; near-optimal and cheap |
| IP / consistent hash | same client or key → same server | caches, sticky sessions (use sparingly) |

### Health checks and graceful shutdown

```text
GET /healthz/live    → 200 if the process is running            (restart if failing)
GET /healthz/ready   → 200 if it can serve (DB reachable, warm)  (remove from LB if failing)
```

On deploy: stop accepting new connections, mark not-ready, let the LB drain in-flight requests (e.g. 30 s), then exit. Kubernetes uses readiness/liveness probes and `terminationGracePeriodSeconds` for exactly this.

### Avoiding the LB as a single point of failure

Run LBs in pairs (active-passive with a floating IP, or managed LBs that are redundant across availability zones), and use DNS with multiple records / anycast for global entry.

## CDN and edge

A CDN (Cloudflare, CloudFront, Fastly, Akamai) caches responses in hundreds of locations close to users:

- static assets (JS, CSS, images, video) with long `Cache-Control: max-age=31536000, immutable` and hashed file names;
- whole pages or API responses that are the same for many users (`s-maxage`, `stale-while-revalidate`);
- TLS termination near the user (saving round trips), DDoS absorption, WAF, image resizing, edge functions.

Example: a Dhaka user fetching from a US-East origin pays ~250 ms per round trip; from a Dhaka or Singapore edge, 5–50 ms.

## Autoscaling

| Signal | Example |
|---|---|
| CPU utilization | keep average at 60% |
| Requests per target / latency | ALB request count, p95 latency |
| Queue depth | workers scale with messages waiting (KEDA, SQS metrics) |
| Schedule | scale up before a known 9 pm cricket-match spike |

Scale out fast, scale in slowly (cool-down) to avoid flapping. Remember that the database usually doesn't autoscale as easily as stateless tiers: protect it with connection pooling (PgBouncer) and caches.

## Exercises

1. Your API servers keep user sessions in memory. After adding a second server behind a round-robin LB, users get randomly logged out. Why, and what are two fixes?
2. Which load-balancing algorithm suits a service where some requests take 10 ms and others 5 s?
3. A deploy causes 1–2% of requests to fail with 502 for a few seconds. What's missing?

::: details Solutions
1. Requests alternate between servers and only one holds the session. Fix: shared session store (Redis) or stateless signed sessions/JWT; sticky sessions are a band-aid that breaks on scale-in or failure.
2. Least outstanding requests (or power of two choices), not round robin.
3. Graceful shutdown and connection draining: readiness should go false first, the LB should drain in-flight requests, and the process should finish them before exiting; also check that new instances pass readiness before receiving traffic.
:::

## Interview questions

::: details Horizontal vs vertical scaling?
Vertical adds resources to one machine (simple, limited, single point of failure); horizontal adds machines behind a load balancer (needs stateless design, scales further, more resilient).
:::

::: details L4 vs L7 load balancer?
L4 routes TCP/UDP connections by IP/port; L7 understands HTTP and can route by path/host/header, terminate TLS, retry and apply policies.
:::

::: details Why should services be stateless?
So any instance can serve any request, enabling horizontal scaling, rolling deploys, and surviving instance failure; state goes to shared stores.
:::
