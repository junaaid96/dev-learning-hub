# 6. Consistency, availability & reliability

## CAP and PACELC

**CAP theorem:** when a network **P**artition happens, a distributed data store must choose between **C**onsistency (every read sees the latest write, or errors) and **A**vailability (every request gets a non-error response, possibly stale). Partitions are not optional in real networks, so the choice is really C or A *during a partition*.

**PACELC** adds the everyday case: if Partition → choose A or C; **E**lse (normal operation) → choose **L**atency or **C**onsistency. Synchronous replication across regions is consistent but slow; async is fast but may serve stale data.

| System | During partition | Normal operation |
|---|---|---|
| PostgreSQL primary + sync replica | C (rejects writes without quorum) | C over L |
| Cassandra / DynamoDB (default) | A | L (tunable per request) |
| Spanner / CockroachDB | C | C (pays latency, uses clock bounds/consensus) |
| DNS, CDNs | A | L (eventually consistent) |

## Consistency models (strongest to weakest)

| Model | Guarantee | Example |
|---|---|---|
| **Linearizable** | acts like a single copy; reads see the latest completed write | leader election, bank balance, unique usernames |
| **Sequential / serializable** | some total order consistent with each client's order | SQL `SERIALIZABLE` transactions |
| **Causal** | cause before effect for everyone | reply never shown before the message it answers |
| **Read-your-writes** | you see your own updates | profile edit |
| **Eventual** | replicas converge if writes stop | like counts, view counts, DNS |

Pick per feature, not per system: payments need strong consistency; the like counter can be eventually consistent.

### Quorums

In a leaderless store with **N** replicas, write to **W** and read from **R**. If `W + R > N`, every read overlaps at least one replica that has the latest write. Typical: N=3, W=2, R=2. W=1, R=1 is fast but may read stale data.

### Consensus

Raft and Paxos let a group of nodes agree on a value/log even if a minority fails: a cluster of **3 tolerates 1 failure, 5 tolerates 2**. Used by etcd (Kubernetes), Consul, ZooKeeper-style systems, Kafka's KRaft mode, CockroachDB. You rarely implement it; you use systems built on it for leader election, locks and configuration.

## Reliability vocabulary

| Term | Meaning |
|---|---|
| **SLI** | a measured indicator: % of requests successful, p99 latency |
| **SLO** | a target for the SLI: 99.9% of requests succeed over 30 days |
| **SLA** | a contract with consequences (credits) if SLOs are missed |
| **Error budget** | 100% − SLO: the amount of failure you may "spend" on releases and experiments |
| **RPO** | how much data you can lose (time) |
| **RTO** | how long recovery may take |
| **MTTR / MTBF** | mean time to recover / between failures |

### What the nines mean

| Availability | Downtime per year | per 30 days |
|---|---|---|
| 99% | 3.65 days | 7.2 h |
| 99.9% | 8.76 h | 43.2 min |
| 99.95% | 4.38 h | 21.6 min |
| 99.99% | 52.6 min | 4.3 min |
| 99.999% | 5.26 min | 26 s |

Serial dependencies multiply: an API at 99.9% calling three services each at 99.9% is at most 0.999⁴ ≈ **99.6%**. Redundancy helps: two independent instances each at 99% → 1 − 0.01² = 99.99%.

## Resilience patterns

### Timeouts everywhere

A call without a timeout can hang forever and exhaust threads/connections. Set connect and read timeouts below the caller's own timeout (e.g. user-facing request 2 s → downstream calls 300–800 ms).

### Retries, done safely

```python
import random, time

def call_with_retry(fn, attempts=4, base=0.2, cap=5.0):
    for attempt in range(attempts):
        try:
            return fn()
        except (TimeoutError, ConnectionError):
            if attempt == attempts - 1:
                raise
            time.sleep(random.uniform(0, min(cap, base * 2 ** attempt)))   # full jitter
```

- Retry only **idempotent** operations (or use idempotency keys).
- Retry only transient errors (timeouts, 503, 429 with Retry-After), never 400/422.
- Retry at **one** layer: if 3 layers each retry 3 times, one failure becomes 27 calls (retry storm). Use retry budgets.

### Circuit breaker

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: failure rate > 50% over 20 calls
  Open --> HalfOpen: after 30 s
  HalfOpen --> Closed: trial calls succeed
  HalfOpen --> Open: trial call fails
```

When a dependency is failing, stop calling it for a while and fail fast (or serve a fallback: cached data, default recommendations). Libraries: Resilience4j (Java), Polly (.NET), `pybreaker`, Envoy/Istio outlier detection.

### Bulkheads, load shedding, graceful degradation

- **Bulkheads**: separate connection pools/thread pools per dependency so one slow service can't consume everything.
- **Load shedding**: when overloaded, reject some requests early (503/429) to keep the rest fast; prioritize checkout over recommendations.
- **Graceful degradation**: if recommendations are down, show bestsellers; if search is down, show categories.

### Rate limiting algorithms

| Algorithm | How | Notes |
|---|---|---|
| Fixed window | counter per minute | simple; bursts at window edges (2× limit) |
| Sliding window log | timestamps of each request | exact; memory heavy |
| Sliding window counter | weighted current + previous window | good approximation, cheap |
| **Token bucket** | tokens refill at rate r up to capacity b; each request takes one | allows bursts up to b; used by AWS, Stripe; implemented in the [HTTP track example](../../foundations/http-rest-web-security/README.md) |
| Leaky bucket | queue drained at a constant rate | smooths output |

See the distributed rate limiter case study in chapter 7.

## Observability

- **Metrics** (Prometheus, OpenTelemetry): RED for services (Rate, Errors, Duration), USE for resources (Utilization, Saturation, Errors).
- **Logs**: structured JSON with request/trace IDs.
- **Traces**: distributed tracing (OpenTelemetry → Jaeger/Tempo/vendor) shows where the 800 ms went across 6 services.
- **Alerts** on symptoms users feel (SLO burn rate), not on every CPU spike.

## Exercises

1. Your checkout calls payment (p99 300 ms), fraud (p99 200 ms) and inventory (p99 100 ms) sequentially. The SLO is p99 < 1 s. What risks do you see, and how do you improve it?
2. Compute the maximum availability of a request path through LB (99.99%), app (99.95%), DB (99.95%).
3. Which consistency would you choose for: (a) seat booking in a cinema, (b) number of views on a video, (c) a user's own settings?

::: details Solutions
1. Latencies add up (and p99s of sequential calls combine worse than their sum suggests under load); any slow dependency without timeouts can blow the SLO. Call fraud and inventory **in parallel** where possible, set per-call timeouts and a total deadline, circuit breakers with fallbacks (e.g. fraud: allow low-value orders, review later), and retries only with idempotency keys for payment.
2. 0.9999 × 0.9995 × 0.9995 ≈ 0.9989 → **99.89%** (~9.6 hours/year).
3. (a) strong consistency (a transaction with row lock/unique constraint on seat+show), (b) eventual (approximate counters, batched), (c) read-your-writes.
:::

## Interview questions

::: details Explain the CAP theorem.
In the presence of a network partition, a distributed system must choose between consistency (all nodes see the same latest data or return errors) and availability (every request gets a response, possibly stale).
:::

::: details What is eventual consistency?
If no new updates are made, all replicas eventually converge to the same value; reads in between may be stale.
:::

::: details What is a circuit breaker?
A pattern that stops calling a failing dependency after a threshold, failing fast for a cool-down period, then testing recovery with trial requests.
:::

::: details SLI vs SLO vs SLA?
SLI is the measurement, SLO the internal target, SLA the external contract with penalties.
:::
