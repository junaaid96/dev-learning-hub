# 4. Databases: replication, partitioning, sharding

The database is usually the hardest part to scale because it holds **state**. The order of operations that works for most teams:

1. Fix queries and add indexes ([SQL track, chapter 5](../../backend/sql-databases/05-indexing-explain.md)): often a 10–1000× win for free.
2. Scale up the machine.
3. Add a cache for hot reads (chapter 3).
4. Add read replicas.
5. Partition big tables (still one database).
6. Split by service/domain (orders DB, users DB).
7. **Shard** only when a single primary can't handle the writes or the data size.

## SQL or NoSQL?

| Need | Good fit |
|---|---|
| relations, transactions, ad-hoc queries, constraints | PostgreSQL, MySQL (default choice) |
| flexible documents, per-entity reads | MongoDB, PostgreSQL `jsonb` |
| huge write throughput, known access patterns, multi-region | Cassandra / ScyllaDB, DynamoDB |
| cache, counters, leaderboards | Redis / Valkey |
| full-text search, facets | OpenSearch / Elasticsearch, PostgreSQL FTS for smaller needs |
| analytics over billions of rows | ClickHouse, BigQuery, Snowflake, DuckDB (local) |
| relationships many hops deep | Neo4j, or recursive CTEs in SQL for moderate needs |
| embeddings / semantic search | pgvector, dedicated vector DBs |
| globally distributed SQL | CockroachDB, Spanner, YugabyteDB, Aurora DSQL |

Start with PostgreSQL unless a specific requirement rules it out. "Polyglot persistence" (several databases) is normal at scale but every extra store adds operations work.

## Replication

```mermaid
flowchart LR
  W[Writes] --> P[(Primary)]
  P -- "WAL stream (async)" --> R1[(Replica 1)]
  P -- "WAL stream (sync)" --> R2[(Replica 2, other AZ)]
  RD[Reads] --> R1
  RD --> R2
```

| Mode | Behaviour | Trade-off |
|---|---|---|
| **Asynchronous** | primary commits, replicas catch up later | fast writes; replica lag; possible data loss on failover |
| **Synchronous** | commit waits for ≥1 replica | no loss of acknowledged writes; higher write latency |
| **Semi-sync / quorum** | wait for k of n | balance |

Topologies: **single-leader** (PostgreSQL, MySQL: simple, one write node), **multi-leader** (writes in several regions; needs conflict resolution), **leaderless** (Cassandra, DynamoDB: quorum reads/writes, `W + R > N` for overlap).

### Replication lag problems and fixes

| Problem | Example | Fix |
|---|---|---|
| **Read-your-writes** | user edits profile, refresh shows old data from a replica | read own data from primary for a few seconds after a write; or track LSN and wait for replica |
| **Monotonic reads** | comment appears, then disappears on next refresh (different replica) | pin a user to one replica (hash user id) |
| **Consistent prefix** | answer visible before the question | keep causally related writes in one partition |

### Failover

When the primary dies: detect (heartbeats), promote the most up-to-date replica, repoint clients (DNS/proxy/Patroni + HAProxy, managed services do this in ~30–60 s), and **fence** the old primary so it can't accept writes (split brain). With async replication, the last few transactions may be lost: decide whether that is acceptable (RPO).

## Partitioning inside one database

PostgreSQL declarative partitioning splits a big table into smaller ones that share a schema:

```sql
CREATE TABLE events (
  id bigint GENERATED ALWAYS AS IDENTITY,
  occurred_at timestamptz NOT NULL,
  user_id bigint NOT NULL,
  payload jsonb
) PARTITION BY RANGE (occurred_at);

CREATE TABLE events_2026_12 PARTITION OF events
  FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');

-- dropping a month of old data is instant, no huge DELETE
DROP TABLE events_2024_12;
```

Queries filtering on `occurred_at` touch only relevant partitions (partition pruning).

## Sharding

Sharding splits data across **multiple database servers**, each holding a subset of rows.

### Choosing a shard key

| Strategy | How | Pros | Cons |
|---|---|---|---|
| **Range** | `user_id 1–10M → shard 1` | range scans, simple | hotspots (new users all on the last shard) |
| **Hash** | `hash(user_id) % N` | even spread | resharding moves most keys; no range scans |
| **Consistent hashing** | hash ring with virtual nodes | adding a node moves ~1/N of keys | more complex |
| **Directory / lookup** | table maps key → shard | flexible, can move tenants individually | lookup service is critical path |
| **Geo / tenant** | shard per region or big customer | data residency, isolation | uneven sizes |

A good shard key: high cardinality, even distribution, and present in most queries (so a query hits **one** shard). For a SaaS app, `tenant_id`; for social apps, `user_id`; for chat, `conversation_id`.

### Consistent hashing in numbers

```text
$ python3 tools/consistent_hash.py
Keys per node (4 nodes, 200 vnodes): {'cache-0': 23995, 'cache-1': 25939, 'cache-2': 25473, 'cache-3': 24593}
Adding a 5th node, modulo sharding moves 79.9% of keys
Adding a 5th node, consistent hashing moves 22.2% of keys (ideal: 20%)
```

```mermaid
flowchart LR
  subgraph Ring["Hash ring 0 to 2^64, clockwise"]
    direction LR
    A1((A-1)) --> B1((B-1)) --> C1((C-1)) --> A2((A-2)) --> B2((B-2)) --> C2((C-2)) --> A1
  end
  K1["key user:42"] -. "hash lands between C-1 and A-2" .-> A2
```

Each key goes to the first node point clockwise (A-1, A-2 are two virtual nodes of server A). **Virtual nodes** (many points per server) even out the load and spread a failed server's keys across all others. Used by DynamoDB, Cassandra, Riak, many cache clients and load balancers.

### What sharding costs you

- **Cross-shard queries** (`JOIN` users on shard 1 with orders on shard 7) become application-level scatter-gather.
- **Cross-shard transactions** need sagas or two-phase commit (chapter 5).
- **Global unique IDs**: no single sequence. Use UUIDv7 (time-ordered, PostgreSQL 18 has `uuidv7()`) or Snowflake-style IDs (timestamp + machine + sequence, 64 bits).
- **Resharding** when shards fill up: double-writes and backfill, or many small logical shards (e.g. 4 096) mapped to fewer physical servers so you move logical shards, not rows.
- Tools that hide some of this: Vitess (MySQL), Citus (PostgreSQL), and distributed SQL databases.

## Exercises

1. A social app stores posts in one PostgreSQL primary (2 TB, 3 000 writes/s, 40 000 reads/s). Reads are slowing down. What steps do you take, in order?
2. Pick a shard key for (a) a multi-tenant invoicing SaaS, (b) a chat app's messages, (c) an IoT time series. Justify.
3. After a user updates their display name, they still see the old one for a few seconds. Explain and fix.

::: details Solutions
1. Check slow queries and indexes; add a Redis cache for hot posts/profiles; add read replicas and route reads there (with read-your-writes for authors); partition posts by time to keep indexes small; only then consider sharding by `user_id` (author) when writes or storage exceed one primary.
2. (a) `tenant_id`: all queries are per tenant, gives isolation; large tenants can get dedicated shards via a directory. (b) `conversation_id`: messages of a conversation are read together, ordered by time within the shard. (c) `(device_id, time bucket)`: spreads writes; time-based partitioning for retention; or a time-series DB.
3. Replication lag: the write went to the primary, the read came from a lagging replica. Read the user's own profile from the primary for a short window after writes (or wait until the replica's replay LSN passes the write's LSN).
:::

## Interview questions

::: details What is database sharding?
Horizontally partitioning data across multiple database servers by a shard key so each holds a subset, scaling writes and storage beyond one machine.
:::

::: details Replication vs sharding?
Replication copies the same data to multiple nodes (availability, read scaling); sharding splits different data across nodes (write and storage scaling). Large systems use both.
:::

::: details What is consistent hashing?
Mapping keys and nodes onto a hash ring so each key belongs to the next node clockwise; adding or removing a node only moves about 1/N of keys. Virtual nodes balance load.
:::

::: details How do you generate unique IDs in a distributed system?
UUIDv4/v7 or Snowflake-style 64-bit IDs (timestamp, worker id, sequence); avoid a central auto-increment bottleneck.
:::
