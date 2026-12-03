# 7. Case studies

Each case study follows the interview framework from chapter 8: **requirements → estimates → API → data model → high-level design → deep dives → trade-offs**. Numbers come from `tools/capacity.py`.

---

## A. URL shortener (bit.ly)

### Requirements

- Functional: create a short link for a long URL (optional custom alias, expiry); redirect short → long; basic click analytics.
- Non-functional: redirects fast (p99 < 50 ms at the edge), highly available (99.99%), links never collide, not guessable in sequence.

### Estimates

| | Value |
|---|---|
| new links | 100 M/month → 38 writes/s (peak 115) |
| redirects | 100:1 → 3 800 reads/s (peak 11 500) |
| storage | 500 B × 6 B links over 5 years ≈ 3 TB (9 TB replicated) |
| cache | ~33 GB hot set |

### API

```http
POST /api/v1/links            {"url": "https://example.com/very/long", "alias": null, "expires_at": null}
→ 201 {"code": "aZ3kP9q", "short_url": "https://sho.rt/aZ3kP9q"}

GET /aZ3kP9q                  → 301/302 Location: https://example.com/very/long
GET /api/v1/links/aZ3kP9q/stats → {"clicks": 1823, "by_country": {...}}
```

301 (permanent) is cached by browsers, which reduces load but hides repeat clicks from analytics; 302 keeps every click visible. Most shorteners use 302 (or 301 with analytics via the CDN logs).

### Generating codes

| Option | How | Pros | Cons |
|---|---|---|---|
| Hash (MD5/SHA of URL) → first 7 base62 chars | deterministic | same URL → same code | collisions must be checked and resolved |
| **Counter + base62** | unique ID (sequence, Snowflake, or ranges handed out to each server) encoded in base62 | no collisions, short | sequential codes are guessable → shuffle with a bijective scramble (e.g. multiply by a large odd number mod 62⁷, or Feistel) |
| Random 7 chars + uniqueness check | `secrets.choice` | unguessable | collision check on insert (rare at 6 B / 3.5 T) |

**Ranges:** a coordinator (DB row or etcd) hands each app server a block of 1 000 000 IDs; servers allocate locally with no coordination per request.

### Design

```mermaid
flowchart LR
  U[User] --> CDN[CDN / edge<br/>caches popular redirects]
  CDN --> LB[Load balancer]
  LB --> R[Redirect service]
  LB --> W[Link API]
  R --> C[(Redis: code → url)]
  R -->|miss| DB[(Links DB<br/>PostgreSQL or DynamoDB)]
  W --> IDS[ID range allocator]
  W --> DB
  R -. click event .-> K[[Kafka]] --> A[Analytics consumer] --> CH[(ClickHouse)]
```

Data model: `links(code PK, long_url, user_id, created_at, expires_at)`. Key-value access by `code` → any store works; a single PostgreSQL primary with replicas handles 115 writes/s trivially. Analytics are written asynchronously so redirects never wait for them.

### Deep dives and trade-offs

- **Hot links** (a viral tweet): CDN + Redis absorb them; a 99% cache hit ratio leaves ~115 DB reads/s at peak.
- **Abuse**: phishing/malware checks (Safe Browsing API) on creation, rate limits per user/IP.
- **Expiry**: TTL in the cache, a nightly job removes expired rows (or DynamoDB TTL).

---

## B. News feed (Facebook / X timeline)

### Requirements

- Users follow others; the home feed shows recent posts from followed accounts, newest or ranked first; post with text/images.
- Feed load p99 < 300 ms; posting can take a moment to propagate (eventual consistency is fine).

### Estimates

| | Value |
|---|---|
| DAU | 200 M; 10% post daily → 20 M posts/day → 231 writes/s (peak ~700) |
| feed reads | ~23 000/s average, ~70 000/s peak |
| post storage | 1 KB × 20 M = 20 GB/day → 36.5 TB over 5 years (media in object storage + CDN) |
| fan-out | average 200 followers → 20 M × 200 = **4 B feed inserts/day** (~46 000/s) |

### Fan-out on write vs read

| | Fan-out on write (push) | Fan-out on read (pull) |
|---|---|---|
| How | on post, insert post ID into every follower's feed cache | on feed load, fetch recent posts of everyone you follow and merge |
| Read cost | O(1): read one precomputed list | O(followees) queries + merge |
| Write cost | O(followers): a celebrity with 50 M followers = 50 M inserts | O(1) |
| Good for | normal users | celebrities, inactive users |

**Hybrid (what large networks do):** push for normal accounts; for accounts with > ~10 000 followers, don't fan out: merge their recent posts in at read time. Skip fan-out to users inactive for 30+ days and build their feed on demand.

### Design

```mermaid
flowchart LR
  P[Post API] --> PDB[(Posts DB<br/>sharded by author_id)]
  P --> K[[Kafka: post-created]]
  K --> F[Fan-out workers]
  F --> G[(Social graph:<br/>followers)]
  F --> FC[(Feed cache: Redis<br/>sorted set per user,<br/>last 800 post IDs)]
  U[User] --> FS[Feed service]
  FS --> FC
  FS -->|celebrity posts| PDB
  FS --> PC[(Post cache: id → post)]
  FS --> RK[Ranking service]
  M[Media upload] --> S3[(Object storage)] --> CDN[CDN]
```

Feed cache per user: `ZADD feed:{user_id} {timestamp} {post_id}`, trimmed to 800 entries → 800 × ~16 B ≈ 13 KB per user; for 200 M users ≈ **2.6 TB of Redis** (sharded), or only keep feeds for active users. Hydrate post IDs into full posts with a multi-get from the post cache.

### Trade-offs

- Pagination with a cursor (`max_id`), never offset.
- Ranking: candidate generation (recent posts from the feed cache) → scoring model → re-ranking for diversity.
- Deletes and privacy changes must propagate: store IDs only in feeds and filter on hydration.

---

## C. Chat system (WhatsApp / Messenger)

### Requirements

- 1:1 and group chats (up to 1 000 members), online presence, delivery/read receipts, history synced across devices, push notifications when offline.
- Message delivery p99 < 500 ms when both online; no message loss; per-conversation ordering.

### Estimates

| | Value |
|---|---|
| DAU | 50 M, 40 messages/day each → 2 B messages/day → **23 000 msgs/s** (peak ~70 000) |
| concurrent connections | ~20% of DAU online at peak = 10 M WebSockets → at ~100 000 per gateway server ≈ 100 servers (+ headroom) |
| storage | 200 B × 2 B = 400 GB/day → 292 TB over 2 years (876 TB replicated) |

### Design

```mermaid
sequenceDiagram
  participant A as Alice (WebSocket)
  participant G1 as Gateway 1
  participant CS as Chat service
  participant DB as Message store (Cassandra/Scylla)
  participant PS as Presence/routing (Redis)
  participant G2 as Gateway 2
  participant B as Bob
  A->>G1: send (conv 77, client_msg_id c-91, text)
  G1->>CS: forward
  CS->>DB: append (conv 77, seq 1042)
  CS-->>A: ack seq 1042 (single tick)
  CS->>PS: which gateway holds Bob?
  PS-->>CS: gateway 2
  CS->>G2: deliver
  G2->>B: message seq 1042
  B-->>CS: delivered receipt (double tick)
  Note over CS: if Bob offline → push notification (APNs/FCM)<br/>Bob syncs messages after seq N on reconnect
```

Key decisions:

- **WebSocket gateways** hold connections; they are stateful, so a routing table (user → gateway) lives in Redis with heartbeats; gateways talk to chat services via pub/sub or direct RPC.
- **Message store** partitioned by `conversation_id`, clustered by a per-conversation sequence number: `messages(conversation_id, seq, sender_id, body, created_at)`. Wide-column stores (Cassandra/ScyllaDB) fit this append-heavy, read-recent pattern; Discord moved trillions of messages from Cassandra to ScyllaDB for exactly this workload.
- **Ordering**: per-conversation sequence numbers assigned by the conversation's owner shard; clients deduplicate by `client_msg_id` (idempotent retries).
- **Multi-device sync**: each device remembers the last seq per conversation and fetches the gap.
- **Groups**: fan-out to members' gateways; for very large groups, fan out lazily (members pull).
- **End-to-end encryption** (Signal protocol): the server stores ciphertext only, so server-side search is impossible; history sync uses encrypted backups.
- **Presence**: heartbeats every ~30 s, last-seen written lazily; broadcast presence changes only to contacts currently viewing.

---

## D. Distributed rate limiter

### Requirements

- Limit API clients (e.g. 100 requests/minute per API key, 10/s burst) across 50 API servers.
- Add < 2 ms latency; fail open or closed by policy; return `429` with `Retry-After` and `RateLimit` headers.

### Estimates

1 B requests/day → ~11 600 checks/s (peak ~35 000). State per key: a token bucket = 2 numbers (~100 B with key overhead). 10 M active keys ≈ **1 GB** in Redis.

### Algorithm and implementation

Token bucket in Redis, atomic with a Lua script (one round trip, no race between read and write):

```lua
-- KEYS[1] = bucket key; ARGV = capacity, refill_per_sec, now_ms
local cap, rate, now = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local b = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(b[1]) or cap
local ts = tonumber(b[2]) or now
tokens = math.min(cap, tokens + (now - ts) / 1000 * rate)
local allowed = tokens >= 1
if allowed then tokens = tokens - 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(cap / rate * 1000) * 2)
return { allowed and 1 or 0, tokens }
```

```mermaid
flowchart LR
  C[Client] --> GW[API gateway / middleware]
  GW -->|EVALSHA token bucket| R[(Redis cluster<br/>sharded by key)]
  GW -->|allowed| API[API servers]
  GW -->|denied| X[429 + Retry-After]
  CFG[(Limits config<br/>per plan/endpoint)] --> GW
```

### Trade-offs

- **Central Redis**: accurate, +~0.5 ms per request, Redis is now a critical dependency → decide fail-open (availability) vs fail-closed (protection) and add a local fallback limiter.
- **Local in-memory buckets** per server with limit/N each: zero latency, inaccurate when traffic is uneven across servers.
- **Hybrid**: local buckets that sync with Redis every ~100 ms.
- Put coarse limits (per IP, DDoS) at the edge/CDN/WAF; fine-grained per-customer limits in the gateway.
- Respond with `429`, `Retry-After`, and the IETF `RateLimit-Policy` / `RateLimit` headers so clients can back off.

---

## Exercises

1. Adapt the URL shortener for 10× the traffic (115 000 peak redirects/s). What changes?
2. In the news feed, a user with 30 M followers posts. Walk through what happens with the hybrid approach.
3. Design "typing…" indicators for the chat system. Do they need to be stored?

::: details Solutions
1. Mostly more of the same: higher CDN hit ratio (longer edge TTLs for immutable links), Redis cluster with replicas (hot set still ~330 GB → sharded), more stateless redirect servers (~25), analytics pipeline scaled (Kafka partitions). The DB still sees only cache misses; writes (380/s) remain easy.
2. The post is stored and published to Kafka; fan-out workers see the author is a celebrity and skip pushing to 30 M feeds. When followers load their feed, the feed service merges their precomputed feed with the recent posts of the celebrities they follow (cached heavily, since millions read the same posts), then ranks.
3. Ephemeral events over the existing WebSocket, rate-limited (e.g. at most once per 3 s), routed only to online conversation members, never persisted; they expire client-side after a few seconds.
:::
