# 1. Back-of-the-envelope estimation

Before drawing boxes, estimate the size of the problem. The numbers decide the design: 50 requests per second fit on one small server; 500 000 need caching, sharding and a CDN.

## Numbers every engineer should know

Approximate latencies on modern hardware (orders of magnitude matter, not exact values):

| Operation | Time | Relative |
|---|---|---|
| L1 cache reference | ~1 ns | |
| Main memory reference | ~100 ns | 100× L1 |
| Compress 1 KB (Snappy/zstd) | ~2 µs | |
| Read 1 MB sequentially from memory | ~10 µs | |
| Redis GET over the same-datacenter network | ~0.2–0.5 ms | |
| Random read from NVMe SSD | ~20–100 µs | |
| Read 1 MB sequentially from NVMe SSD | ~100–200 µs | |
| Round trip inside a datacenter | ~0.5 ms | |
| Simple indexed PostgreSQL query (in memory) | ~0.1–1 ms | see the [SQL track](../../backend/sql-databases/05-indexing-explain.md) |
| HDD seek | ~5–10 ms | |
| Round trip Dhaka ↔ Singapore | ~40–60 ms | |
| Round trip US East ↔ Europe | ~80 ms | |
| Round trip US ↔ Asia | ~150–250 ms | |
| TLS 1.3 handshake | 1 RTT | |

Lessons: memory ≫ SSD ≫ network across regions. Avoid sequential cross-region calls; cache hot data in memory; batch small requests.

## Powers of ten and handy conversions

| Value | Approximation |
|---|---|
| seconds per day | 86 400 ≈ **10⁵** |
| seconds per month | 2.6 M ≈ 2.5 × 10⁶ |
| seconds per year | 31.5 M ≈ 3 × 10⁷ |
| 1 million requests/day | ≈ **12 QPS** |
| 100 million requests/day | ≈ 1 200 QPS |
| 1 billion requests/day | ≈ 12 000 QPS |
| KB → MB → GB → TB → PB | × 1000 each |

Throughput rough guides (one well-tuned instance, simple operations; real numbers vary a lot):

| Component | Rough capacity |
|---|---|
| Stateless app server (Go/Java/Node, simple JSON) | 1 000–10 000 req/s |
| PostgreSQL primary, simple indexed queries | 5 000–50 000 queries/s |
| Redis single node | 100 000+ ops/s |
| Kafka broker | hundreds of MB/s, ~1M small msgs/s per cluster easily |
| 1 Gbit/s network link | ~125 MB/s |

## The method

1. **Users:** DAU (daily active users), and actions per user per day.
2. **QPS:** `requests per day / 86 400`. Separate reads and writes.
3. **Peak:** multiply by 2–5 (daily peaks, events, Eid sales, match days).
4. **Storage:** `writes per day × bytes per record × retention`, then × replication factor (often 3).
5. **Bandwidth:** `QPS × response size`.
6. **Memory for cache:** the hot subset (often 20% of daily read volume, the Pareto rule).
7. **Servers:** `peak QPS / capacity per server`, plus headroom (run at ≤ 50–70% CPU) and redundancy (N+1, multi-AZ).

## Worked example: URL shortener

Assumptions: 100 M new short links per month, read:write ratio 100:1, 500 bytes per record, keep 5 years.

| Quantity | Calculation | Result |
|---|---|---|
| writes/day | 100 M / 30 | ≈ 3.3 M |
| write QPS | 3.3 M / 86 400 | ≈ **38**, peak ≈ 115 |
| read QPS | 38 × 100 | ≈ **3 800**, peak ≈ 11 500 |
| storage/day | 3.3 M × 500 B | ≈ 1.65 GB |
| storage 5 years | 1.65 GB × 365 × 5 | ≈ **3 TB** (9 TB with 3 replicas) |
| links in 5 years | 3.3 M × 1 825 | ≈ 6 billion → a 7-character base62 code gives 62⁷ ≈ 3.5 trillion |
| cache | 20% of daily reads × 500 B | ≈ 33 GB → fits in one Redis node with replica |
| app servers | 11 500 / 5 000 | 3 (+1 for redundancy) |

```text
$ python3 tools/capacity.py
## URL shortener
Write QPS (avg / peak)              38 / 115
Read QPS (avg / peak)               3,819 / 11,458
New storage / day                   1.6 GB
Storage over 5 years (x3 replicas)  3.0 TB (9.0 TB)
Cache for hot 20% of daily reads    33.0 GB
App servers at 5k peak QPS each     3
```

**Conclusion:** writes are tiny; this is a read-heavy system. One database (with replicas) holds the data; the cache and CDN do the heavy lifting.

## Worked example: photo sharing storage

10 M DAU, 10% upload 2 photos/day, average 2 MB original + 300 KB of thumbnails.

- uploads/day = 10 M × 0.1 × 2 = 2 M → 23 uploads/s (peak ~70)
- storage/day = 2 M × 2.3 MB = 4.6 TB → **1.7 PB/year** → object storage (S3/R2/GCS), not a database
- egress: if each photo is viewed 50 times as a 300 KB resized image: 2 M × 50 × 300 KB = 30 TB/day ≈ **2.8 Gbit/s average** → a CDN is mandatory.

## Exercises

1. A chat app has 50 M DAU sending 40 messages/day of 200 bytes, kept for 2 years. Estimate write QPS and storage.
2. An API gets 1 billion requests/day with responses of 5 KB. What average outgoing bandwidth is that?
3. How many 7-character base62 codes exist, and how long would they last at 1 000 new links/s?

::: details Solutions
1. 2 B messages/day → ~23 000 writes/s (peak ~70 000). Storage 2 B × 200 B = 400 GB/day → 292 TB in 2 years (876 TB with 3 replicas). Run `python3 tools/capacity.py` to compare.
2. 12 000 req/s × 5 KB = 60 MB/s ≈ 480 Mbit/s average (peaks ~1.5 Gbit/s).
3. 62⁷ ≈ 3.52 × 10¹²; at 1 000/s (8.64 × 10⁷/day) they last ≈ 40 700 days ≈ 111 years.
:::

## Interview questions

::: details Why estimate at all in a design interview?
Numbers decide the architecture: whether one database suffices, whether caching/sharding/CDN is needed, and where bottlenecks will be. It also shows structured thinking.
:::

::: details How do you convert daily requests to QPS quickly?
Divide by ~10⁵ (86 400 s/day): 1 M/day ≈ 12 QPS, then multiply by a peak factor of 2–5.
:::
