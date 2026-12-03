# 8. Interview framework & questions

## A 45-minute plan

| Minutes | Step | What to produce |
|---|---|---|
| 0–5 | **Clarify requirements** | functional list (3–5 core features), non-functional (scale, latency, availability, consistency), what's out of scope |
| 5–10 | **Estimate** | DAU, read/write QPS and peak, storage, bandwidth (chapter 1) |
| 10–15 | **API & data model** | 3–5 endpoints, main entities and keys, access patterns |
| 15–25 | **High-level design** | boxes and arrows: clients, LB, services, caches, databases, queues, CDN |
| 25–40 | **Deep dives** | the 2–3 hardest parts (fan-out, ID generation, hot keys, consistency, failure handling) |
| 40–45 | **Wrap up** | bottlenecks, trade-offs, what you'd monitor, how it evolves at 10× |

```mermaid
flowchart LR
  A[Requirements] --> B[Estimates] --> C[API + data model] --> D[High-level design] --> E[Deep dives] --> F[Trade-offs + evolution]
```

### What interviewers look for

- You **ask questions** before designing and state assumptions explicitly.
- You **justify** choices with numbers and trade-offs ("Redis because the hot set is 33 GB and we need sub-ms reads"), not buzzwords.
- You start simple and scale where the estimates demand it.
- You discuss failure: what happens when the cache, a replica or a region dies.
- You drive the conversation and adapt when the interviewer pushes in a direction.

### Common mistakes

- Jumping into microservices, Kafka and Kubernetes for 50 QPS.
- No numbers, or numbers that never influence the design.
- Ignoring the data model and access patterns.
- Single points of failure left unmentioned.
- Spending 20 minutes on one box nobody asked about.

## Questions with answers

::: details 1. How would you scale a web application from 1 000 to 1 000 000 users?
Measure first; separate DB from app; make app servers stateless behind a load balancer; add CDN for static assets; cache hot reads in Redis; add read replicas; move slow work to queues; then partition/shard data and split services where needed; add monitoring throughout.
:::

::: details 2. What is a load balancer and what algorithms do you know?
A component distributing requests over healthy instances; round robin, weighted, least connections, power of two choices, consistent hashing.
:::

::: details 3. What is a CDN and when would you use it?
A geographically distributed cache that serves content close to users; for static assets, media, cacheable pages/APIs, TLS termination and DDoS protection.
:::

::: details 4. Explain caching strategies.
Cache-aside, read-through, write-through, write-behind, refresh-ahead; plus TTLs, eviction (LRU/LFU) and invalidation.
:::

::: details 5. How do you handle a cache stampede?
Locking/single-flight, stale-while-revalidate, early probabilistic refresh, TTL jitter.
:::

::: details 6. SQL vs NoSQL: how do you choose?
By data shape, access patterns, consistency and scale: relational with transactions and ad-hoc queries → SQL; known key-based access at massive scale or flexible documents → NoSQL. Default to PostgreSQL.
:::

::: details 7. What is database replication and what is replication lag?
Copying data from a primary to replicas; lag is the delay before replicas reflect a write, causing stale reads.
:::

::: details 8. How do you choose a shard key?
High cardinality, even distribution, used by most queries so they hit one shard, and stable over time.
:::

::: details 9. What problems does sharding introduce?
Cross-shard queries and transactions, global IDs, rebalancing/resharding, hotspots, operational complexity.
:::

::: details 10. What is consistent hashing?
A hash ring where keys map to the next node clockwise; adding/removing nodes moves only ~1/N of keys; virtual nodes balance load.
:::

::: details 11. CAP theorem?
During a network partition choose consistency or availability; PACELC adds latency vs consistency in normal operation.
:::

::: details 12. Strong vs eventual consistency, with examples?
Strong: balances, inventory reservations, unique usernames. Eventual: like counts, feeds, search indexes.
:::

::: details 13. Why use message queues?
Async work, decoupling, load levelling, retries, independent scaling.
:::

::: details 14. How do you guarantee a message is processed exactly once?
You can't end to end; use at-least-once delivery with idempotent consumers (dedup table, idempotency keys), and the outbox pattern on the producer side.
:::

::: details 15. What is the outbox pattern?
Persist events in the same transaction as state changes and publish them asynchronously.
:::

::: details 16. What is a saga?
Local transactions per service with compensating actions, coordinated by choreography or an orchestrator.
:::

::: details 17. How do you design a rate limiter?
Token bucket or sliding window counters in Redis via atomic Lua scripts, keyed by client/endpoint, at the gateway; 429 with Retry-After; decide fail-open vs fail-closed.
:::

::: details 18. How do you generate unique IDs at scale?
Snowflake-style IDs (timestamp + worker + sequence), UUIDv7, or ID ranges allocated to servers.
:::

::: details 19. What are microservices and when are they a bad idea?
Independently deployable services owning their data. Bad for small teams/early products: distributed complexity, network failures, data consistency issues. Start with a modular monolith.
:::

::: details 20. How do you design for high availability?
Redundancy at every tier across availability zones, health checks and failover, no single points of failure, timeouts/retries/circuit breakers, backups tested with restores, and multi-region for the highest tiers.
:::

::: details 21. What is a circuit breaker?
Stops calls to a failing dependency, failing fast for a cool-down, then probing recovery.
:::

::: details 22. How would you store and serve user-uploaded images?
Upload directly to object storage with pre-signed URLs, process thumbnails asynchronously, store metadata in the DB, serve via CDN with immutable URLs.
:::

::: details 23. How does a search autocomplete system work?
A trie or prefix index of popular queries with top-k suggestions per prefix, precomputed offline from query logs, cached heavily, updated periodically; client debouncing.
:::

::: details 24. How do you handle hot partitions/keys?
Key salting/splitting, local caches, replication of hot items, adaptive capacity, rate limiting.
:::

::: details 25. What is back-pressure?
Signalling producers to slow down when consumers are saturated, via bounded queues, 429s or flow control.
:::

::: details 26. What are SLIs, SLOs and error budgets?
Measured indicators, targets for them, and the allowed failure (100% − SLO) used to balance reliability and release speed.
:::

::: details 27. How do you make a system observable?
Metrics (RED/USE), structured logs with correlation IDs, distributed tracing (OpenTelemetry), dashboards and SLO-based alerts.
:::

::: details 28. Monolith vs microservices for a new startup?
A well-structured modular monolith on a managed database; extract services when team size, deploy cadence or scaling needs justify it.
:::

::: details 29. How do WebSockets scale?
Stateful gateway servers holding connections, a routing registry (user → gateway), pub/sub between backend and gateways, connection draining on deploy, and many connections per server (100k+ with async I/O).
:::

::: details 30. How would you design for multiple regions?
Route users to the nearest region (GeoDNS/anycast), replicate data (async with conflict handling, or a globally consistent DB for critical data), keep user data homed in one region where possible, and plan failover with clear RPO/RTO.
:::

## Practice prompts

Design each in 45 minutes using the framework, then compare with the case studies:

1. Pastebin
2. Instagram (photo upload + feed)
3. YouTube (upload, transcoding, streaming with adaptive bitrate)
4. Uber/Pathao ride matching (geo-indexing drivers, matching, surge)
5. Ticketmaster (high-contention seat booking, queues for on-sale spikes)
6. Notification service (email/SMS/push with templates, preferences, retries)
7. Web crawler (politeness, deduplication, frontier queue)
8. Google Docs (real-time collaborative editing with OT/CRDTs)
9. Payment system (idempotency, ledger, reconciliation)
10. Leaderboard for a mobile game with 10 M players (Redis sorted sets)
