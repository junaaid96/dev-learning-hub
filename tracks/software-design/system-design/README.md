# System Design Fundamentals

How do you go from "one server and a database" to a system that serves millions of users reliably? This track teaches the building blocks (load balancers, caches, replicas, shards, queues), the trade-offs between them (consistency vs availability, latency vs cost), and a repeatable method for design interviews, with **real numbers** at every step.

The [`tools/`](tools) folder has two small, tested Python scripts (standard library only):

- `capacity.py`: a back-of-the-envelope calculator (QPS, peak, storage, bandwidth, cache size, server count) used for every case study.
- `consistent_hash.py`: a hash ring with virtual nodes that shows why adding a 5th cache node moves **~20% of keys** with consistent hashing but **~80%** with `hash % N`.

```mermaid
flowchart LR
  U[Users] --> DNS[DNS / GeoDNS]
  U --> CDN[CDN<br/>static + cached pages]
  DNS --> LB[Load balancer]
  LB --> A1[App server]
  LB --> A2[App server]
  LB --> A3[App server]
  A1 & A2 & A3 --> C[(Redis cache)]
  A1 & A2 & A3 --> P[(Primary DB)]
  P --> R1[(Read replica)]
  P --> R2[(Read replica)]
  A1 & A2 & A3 --> Q[[Message queue]]
  Q --> W[Workers<br/>email, thumbnails, feeds]
  W --> S3[(Object storage)]
```

## Chapters

| # | Chapter | You will learn |
|---|---|---|
| 1 | [Back-of-the-envelope estimation](01-estimation.md) | latency numbers, powers of ten, QPS/storage/bandwidth maths, worked examples |
| 2 | [Scaling & load balancing](02-scaling-load-balancing.md) | vertical vs horizontal, stateless services, L4 vs L7 load balancers, algorithms, health checks, CDN, autoscaling |
| 3 | [Caching](03-caching.md) | cache-aside, write-through, write-behind, TTLs and eviction, invalidation, stampedes, hot keys, Redis numbers |
| 4 | [Databases: replication, partitioning, sharding](04-databases-replication-sharding.md) | SQL vs NoSQL, replication lag, read-your-writes, sharding strategies, consistent hashing, resharding |
| 5 | [Messaging & async processing](05-messaging-async.md) | queues vs logs (RabbitMQ/SQS vs Kafka), delivery guarantees, idempotency, outbox, sagas, back-pressure |
| 6 | [Consistency, availability & reliability](06-consistency-reliability.md) | CAP and PACELC, consistency models, quorums, SLIs/SLOs, timeouts, retries, circuit breakers, rate limiting |
| 7 | [Case studies](07-case-studies.md) | URL shortener, news feed, chat system, distributed rate limiter, each with requirements, numbers, design and trade-offs |
| 8 | [Interview framework & questions](08-interview-framework-qa.md) | a 45-minute plan, what interviewers look for, 30 questions with answers |

## Run the tools

```bash
cd tracks/software-design/system-design/tools
python3 capacity.py                         # the 4 case-study estimates
python3 capacity.py --dau 50e6 --writes-per-user 2 --reads-per-write 50 --object-bytes 1000
python3 consistent_hash.py                  # modulo vs consistent hashing
python3 -m unittest -v                      # 9 tests
```

## Recommended reading

- Martin Kleppmann, *Designing Data-Intensive Applications* (2nd edition, 2025/2026)
- Alex Xu, *System Design Interview* vol. 1 & 2
- The [Google SRE books](https://sre.google/books/) (free online)
- Engineering blogs: Discord, Uber, Netflix, Cloudflare, Stripe
