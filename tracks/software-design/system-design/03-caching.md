# 3. Caching

> There are only two hard things in Computer Science: cache invalidation and naming things. — Phil Karlton

A cache stores the results of expensive work (database queries, API calls, rendered pages) in fast storage. A Redis GET takes ~0.3 ms; the query it replaces might take 20 ms and use database CPU that every other request needs.

## Where caches live

```mermaid
flowchart LR
  B[Browser cache<br/>Cache-Control] --> CDN[CDN edge] --> LB[LB / reverse proxy cache] --> APP[App: in-process L1] --> R[(Distributed cache: Redis)] --> DB[(Database buffer cache)]
```

## Caching patterns

### Cache-aside (lazy loading): the default

```python
def get_product(product_id: int) -> dict:
    key = f"product:{product_id}:v3"
    if (cached := redis.get(key)) is not None:
        return json.loads(cached)                       # hit
    product = db.fetch_product(product_id)              # miss → load from DB
    redis.set(key, json.dumps(product), ex=300 + random.randint(0, 60))   # TTL with jitter
    return product

def update_product(product_id: int, data: dict) -> None:
    db.update_product(product_id, data)
    redis.delete(f"product:{product_id}:v3")            # invalidate after the write
```

### Comparison

| Pattern | Write path | Read path | Pros | Cons |
|---|---|---|---|---|
| **Cache-aside** | app writes DB, deletes key | app checks cache, loads on miss | simple, cache holds only what's used | first read slow; stale window |
| **Read-through** | | cache library loads from DB on miss | app code simpler | needs cache provider support |
| **Write-through** | write cache and DB synchronously | always hits | cache never stale | slower writes; caches unread data |
| **Write-behind (write-back)** | write cache, flush to DB async | always hits | very fast writes, batching | data loss risk if cache dies |
| **Refresh-ahead** | | refresh popular keys before TTL expiry | no miss latency for hot keys | wasted work if predictions wrong |

## Expiry and eviction

- **TTL**: bounds staleness. Add random **jitter** so thousands of keys don't expire in the same second.
- **Eviction** when memory is full: LRU (least recently used), LFU (least frequently used, good for skewed popularity), FIFO. Redis: `maxmemory-policy allkeys-lru` or `allkeys-lfu`.
- Size the cache with the hit ratio in mind: with Zipf-like popularity, caching the top 10–20% of items often gives 80–95% hit ratio.

**Why hit ratio matters:** DB load = total reads × (1 − hit ratio). At 20 000 reads/s, a 90% hit ratio sends 2 000 queries/s to the DB; 99% sends 200. Going from 90% to 99% cuts DB load **10×**.

## Invalidation strategies

| Strategy | How | Staleness |
|---|---|---|
| TTL only | let entries expire | up to TTL |
| Delete on write | `DEL key` after DB commit | small race window |
| Versioned keys | `product:42:v7`, bump version on change | none for readers of the new version |
| Event-driven | DB change events (CDC/Debezium, outbox) → invalidate | near real-time, decoupled |

**The classic race** in cache-aside: reader A misses and reads the old value from the DB; writer B updates the DB and deletes the key; A then writes the old value into the cache. Mitigations: short TTLs, delete again after a small delay ("delayed double delete"), versioned keys, or set-if-not-newer using a version column.

## Failure modes

### Cache stampede (thundering herd)

A hot key expires and 5 000 concurrent requests all miss and hit the database at once.

```python
def get_with_lock(key, loader, ttl=300):
    if (v := redis.get(key)) is not None:
        return v
    if redis.set(f"lock:{key}", "1", nx=True, ex=10):    # only one request recomputes
        try:
            v = loader()
            redis.set(key, v, ex=ttl)
            return v
        finally:
            redis.delete(f"lock:{key}")
    time.sleep(0.05)                                     # others wait briefly and retry
    return redis.get(key) or loader()
```

Other fixes: serve stale while revalidating in the background, probabilistic early refresh, request coalescing (single-flight).

### Hot keys

One key (a celebrity's profile, a flash-sale product) gets 100 000 reads/s, more than one Redis shard can serve. Fixes: local in-process L1 cache with a short TTL (1–5 s), replicate the key (`product:42#1..#10`, pick randomly), CDN caching.

### Cache penetration

Requests for keys that don't exist (random IDs, attacks) always miss and hit the DB. Fixes: cache negative results briefly (`product:999 → NULL`, 60 s), Bloom filter of valid IDs, input validation and rate limiting.

### Cache down

Your system must survive the cache disappearing: can the database take the full load? If not, use replicas for the cache, circuit breakers, and load shedding.

## Redis beyond key-value

| Structure | Use |
|---|---|
| String + `INCR`/`EXPIRE` | counters, rate limiting |
| Hash | object fields (user profile) |
| Sorted set (`ZADD`, `ZREVRANGE`) | leaderboards, timelines, delayed jobs |
| List / Stream | simple queues, event streams with consumer groups |
| Set / HyperLogLog | unique visitors (HLL: ~12 KB for billions, ~0.81% error) |
| Pub/Sub | fan-out notifications (fire-and-forget) |
| Geo | nearby drivers/restaurants |

Valkey (the Linux Foundation fork created after Redis's 2024 licence change) is protocol-compatible and widely offered by cloud providers; Redis 8 is again available under the open-source AGPLv3 option. Either works for everything in this chapter.

## Exercises

1. The product page does 6 DB queries (20 ms total) and gets 8 000 views/s. Design the caching and estimate DB load at a 95% hit ratio.
2. Prices must never be stale by more than 1 s, product descriptions can be stale for 10 minutes. How do you cache each?
3. After a deploy that flushed Redis, the database CPU hits 100% and the site goes down. What would have prevented it?

::: details Solutions
1. Cache the assembled product view (cache-aside, key `product:{id}:v{n}`, TTL 10 min + jitter, invalidate on update). DB load: 8 000 × 0.05 = 400 page loads/s × 6 queries = 2 400 queries/s instead of 48 000.
2. Descriptions: cache-aside with 10-minute TTL. Prices: either don't cache (an indexed lookup is cheap), or cache with 1 s TTL / in-process L1 with event-driven invalidation on price changes.
3. Never flush caches on deploy (use versioned keys so old and new coexist), warm critical keys before switching traffic, stampede protection (locks/single-flight), and capacity planning so the DB survives a cold cache, or load shedding when it can't.
:::

## Interview questions

::: details Cache-aside vs write-through?
Cache-aside: the app reads from cache, loads from DB on a miss and invalidates on writes (simple, lazy). Write-through: every write goes to cache and DB synchronously so the cache is always fresh, at the cost of slower writes.
:::

::: details What is a cache stampede and how do you prevent it?
Many requests missing the same expired hot key simultaneously and overloading the backend. Prevent with locks/single-flight, stale-while-revalidate, early refresh and TTL jitter.
:::

::: details How do you choose a TTL?
From the business tolerance for staleness, balanced against hit ratio; add jitter, and use explicit invalidation where staleness is unacceptable.
:::
