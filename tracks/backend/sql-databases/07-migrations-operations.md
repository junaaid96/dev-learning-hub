# 7. Migrations, operations & scaling

Writing correct SQL is half the job. The other half is changing a live schema without downtime, keeping the database healthy, and knowing which scaling lever to pull.

## Schema migrations

A migration is a versioned, ordered script that moves the schema from version N to N+1. Tools: **Flyway** and **Liquibase** (Java), **Alembic** (SQLAlchemy), **Django migrations**, **Prisma Migrate**/**Drizzle Kit** (TypeScript), **golang-migrate**, **sqitch**.

```text
db/migration/
  V1__create_customer.sql
  V2__create_orders.sql
  V3__add_customer_phone.sql
```

Rules that keep teams sane:

1. Migrations are **immutable** once merged; fix mistakes with a new migration.
2. They run automatically in CI against a real database (Testcontainers or a service container).
3. Every migration must be safe to run while the **old** version of the app is still serving traffic.

## Zero-downtime changes: expand → migrate → contract

Renaming `customer.full_name` to `display_name` in one step breaks every running instance that still reads `full_name`. Split it:

```mermaid
flowchart LR
  A["1 Expand<br/>ADD COLUMN display_name<br/>(nullable)"] --> B["2 Dual write<br/>app v2 writes both"]
  B --> C["3 Backfill<br/>copy old → new in batches"]
  C --> D["4 Switch reads<br/>app v3 reads display_name"]
  D --> E["5 Contract<br/>stop writing full_name,<br/>then DROP COLUMN"]
```

### Which DDL is dangerous?

Most `ALTER TABLE` forms take an `ACCESS EXCLUSIVE` lock: even `SELECT`s queue behind it. Fast ones are fine; slow ones (that rewrite or scan the table) cause outages.

| Change | Safe? (PostgreSQL 11+) | Safer way |
|---|---|---|
| `ADD COLUMN` nullable, or with a constant `DEFAULT` | ✅ instant (metadata only) | |
| `ADD COLUMN … DEFAULT now()`/volatile default | ❌ rewrites table | add nullable, backfill, then set default |
| `CREATE INDEX` | ❌ blocks writes for the build | `CREATE INDEX CONCURRENTLY` (outside a transaction) |
| `ADD CONSTRAINT … FOREIGN KEY` / `CHECK` | ❌ scans while locked | `ADD CONSTRAINT … NOT VALID`, then `VALIDATE CONSTRAINT` (weaker lock) |
| `ALTER COLUMN … SET NOT NULL` | ❌ full scan | add `CHECK (col IS NOT NULL) NOT VALID`, validate, then `SET NOT NULL` (PG 12+ uses the check) |
| `ALTER COLUMN TYPE int → bigint` | ❌ rewrite | new column + backfill + swap |
| `DROP COLUMN` | ✅ fast, but the app must stop using it first | contract step |
| `RENAME COLUMN` | fast, but breaks old app versions | expand/contract |

```sql
-- Always protect against lock queues: fail fast instead of blocking everyone
SET lock_timeout = '3s';
SET statement_timeout = '15min';

CREATE INDEX CONCURRENTLY orders_status_ordered_idx ON shop.orders (status, ordered_at DESC);

ALTER TABLE shop.orders ADD CONSTRAINT orders_customer_fk2
  FOREIGN KEY (customer_id) REFERENCES shop.customer (customer_id) NOT VALID;
ALTER TABLE shop.orders VALIDATE CONSTRAINT orders_customer_fk2;
```

### Backfilling in batches

```sql
-- Repeat until 0 rows are updated (a script or a job loop), so each transaction stays short
UPDATE shop.customer SET display_name = full_name
WHERE customer_id IN (
  SELECT customer_id FROM shop.customer
  WHERE display_name IS NULL
  ORDER BY customer_id
  LIMIT 5000
);
```

## Connection management

Each PostgreSQL connection is a separate OS process using several MB of RAM. Hundreds of app instances × 10 connections each will exhaust the server.

| Layer | Tool | Typical setting |
|---|---|---|
| In the app | HikariCP (Java), SQLAlchemy pool, `pg` Pool (Node) | pool size ≈ `(cores × 2) + effective_spindles` per instance, often 10–20 |
| In front of the DB | **PgBouncer** (transaction pooling), RDS Proxy, Supavisor | thousands of client connections → ~100 server connections |

Transaction pooling means a server connection is shared between clients between transactions, so session state (`SET`, temporary tables, session advisory locks, some prepared statements) does not persist. PgBouncer 1.21+ supports protocol-level prepared statements in transaction mode.

## Keeping PostgreSQL healthy

| Task | Why | How |
|---|---|---|
| **VACUUM** | reclaim dead row versions (MVCC), update the visibility map | autovacuum (tune `autovacuum_vacuum_scale_factor` for big tables) |
| **ANALYZE** | fresh statistics for the planner | autovacuum does it; run manually after bulk loads |
| Transaction ID wraparound | 32-bit XIDs must be "frozen" before 2 billion transactions | autovacuum freeze; monitor `age(datfrozenxid)` |
| Bloat | tables/indexes grow after many updates | `REINDEX CONCURRENTLY`, `pg_repack` |
| Monitoring | catch problems early | `pg_stat_statements`, `pg_stat_activity`, lock waits, replication lag, cache hit ratio, disk |

```sql
-- What is running right now, and what is it waiting for?
SELECT pid, state, wait_event_type, wait_event, now() - xact_start AS xact_age, left(query, 60)
FROM pg_stat_activity
WHERE datname = current_database() AND state <> 'idle'
ORDER BY xact_age DESC NULLS LAST;

-- Cache hit ratio (aim > 99% for OLTP)
SELECT round(100 * sum(blks_hit) / nullif(sum(blks_hit) + sum(blks_read), 0), 2) AS cache_hit_pct
FROM pg_stat_database;
```

## Backups and recovery

| Method | What | RPO (data you can lose) | Notes |
|---|---|---|---|
| `pg_dump` | logical dump of one database | since the last dump | portable across versions; slow for big DBs |
| Base backup + WAL archiving (pgBackRest, WAL-G, Barman) | physical copy + continuous WAL | seconds (point-in-time recovery) | the production standard |
| Managed snapshots (RDS, Cloud SQL, Neon, Supabase) | provider-managed PITR | seconds–minutes | still test restores! |

A backup you have never restored is a hope, not a backup. Schedule automated restore tests.

## Scaling levers, in the order you should pull them

```mermaid
flowchart TD
  A[Slow or overloaded] --> B[1 Fix queries & indexes]
  B --> C[2 Connection pooling]
  C --> D[3 Bigger instance: CPU, RAM, faster disk]
  D --> E[4 Cache hot reads: Redis, materialized views]
  E --> F[5 Read replicas for read-heavy traffic]
  F --> G[6 Partition very large tables]
  G --> H[7 Shard / distributed SQL: Citus, CockroachDB, Spanner]
```

### Replication

- **Streaming (physical) replication**: replicas replay the primary's WAL; read-only; used for HA failover (Patroni, managed services) and read scaling.
- **Synchronous vs asynchronous**: synchronous waits for a replica to confirm before commit returns (no data loss on failover, higher latency); asynchronous is faster but replicas lag.
- **Replica lag** means a user may not see their own write if you read from a replica right after writing ("read-your-writes" problem): route those reads to the primary for a few seconds or by session.
- **Logical replication**: per-table change stream, works across versions; used for zero-downtime major upgrades and feeding other systems.

### Partitioning

```sql
CREATE TABLE shop.event (
  event_id   bigint GENERATED ALWAYS AS IDENTITY,
  created_at timestamptz NOT NULL,
  payload    jsonb NOT NULL,
  PRIMARY KEY (event_id, created_at)          -- the partition key must be part of the PK
) PARTITION BY RANGE (created_at);

CREATE TABLE shop.event_2026_12 PARTITION OF shop.event
  FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
```

Benefits: queries filtered by `created_at` scan only relevant partitions (partition pruning), and retention becomes `DROP TABLE event_2025_01` instead of a giant `DELETE`. Automate partition creation with `pg_partman`.

### Sharding

Split data across several databases by a **shard key** (e.g. `tenant_id`). It multiplies write capacity but makes cross-shard joins, transactions and re-sharding hard. Choose a key that matches your access pattern and spreads load evenly; prefer managed solutions (Citus, Vitess for MySQL) over hand-rolled routing. See the [System Design track](../../software-design/system-design/04-databases-replication-sharding.md) for more.

## SQL vs NoSQL: choosing a store

| Need | Good fit |
|---|---|
| Relationships, transactions, ad-hoc queries | PostgreSQL / MySQL |
| Key-value cache, sessions, rate limits, leaderboards | Redis / Valkey |
| Flexible documents, per-document access | MongoDB (or PostgreSQL `jsonb`) |
| Massive write throughput, known query patterns, multi-region | Cassandra, ScyllaDB, DynamoDB |
| Full-text search, relevance ranking | OpenSearch / Elasticsearch, PostgreSQL FTS for smaller needs |
| Analytics over billions of rows | ClickHouse, BigQuery, Snowflake, DuckDB |
| Vector similarity | pgvector, or a dedicated vector DB at large scale |

Default to PostgreSQL until a concrete requirement proves otherwise; it covers JSON, full-text, vectors and geospatial (PostGIS) well.

## Exercises

1. Plan a zero-downtime change of `orders.order_id` from `int` to `bigint` on a 500 GB table.
2. Your API reads a user's profile from a replica right after they update it, and they see old data. Give two fixes.

::: details Solutions
1. Add `order_id_new bigint`; add a trigger that copies `order_id` into it for new/updated rows; backfill in batches; create a unique index concurrently on the new column; in a short maintenance transaction (with `lock_timeout`), swap names, switch the PK using the prebuilt index (`ADD CONSTRAINT … PRIMARY KEY USING INDEX`), move the identity/sequence and update referencing FKs (each with `NOT VALID` + `VALIDATE`); then drop the old column. Test the whole runbook on a restored copy first.
2. (a) Read-your-writes routing: after a write, route that user's reads to the primary for N seconds (store a timestamp in the session/cookie). (b) Wait until the replica has replayed past the write's LSN (`pg_last_wal_replay_lsn()`) before reading, or use synchronous replication for that path.
:::

## Interview questions

::: details How do you add an index to a large production table without downtime?
`CREATE INDEX CONCURRENTLY` (not inside a transaction), with a `lock_timeout`. It takes longer and can leave an INVALID index on failure, which you drop and retry.
:::

::: details What is the expand/contract pattern?
A way to make breaking schema changes safely: expand (add new structures compatible with old code), migrate (dual write + backfill), switch reads, then contract (remove old structures) once no running version uses them.
:::

::: details Why use PgBouncer?
PostgreSQL uses a process per connection, so thousands of client connections waste memory and CPU. PgBouncer multiplexes many client connections onto a small pool of server connections.
:::

::: details What does VACUUM do?
Reclaims space from dead row versions left by MVCC updates/deletes, updates the visibility map (enabling index-only scans) and freezes old transaction IDs to prevent wraparound. Autovacuum runs it automatically.
:::

::: details Replication vs partitioning vs sharding?
Replication copies the same data to more servers (HA, read scaling). Partitioning splits one table into pieces inside one database (pruning, retention). Sharding splits data across separate databases by a key (write scaling), at the cost of cross-shard queries and transactions.
:::
