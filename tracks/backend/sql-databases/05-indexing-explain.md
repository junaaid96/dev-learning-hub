# 5. Indexing & EXPLAIN

An index is a separate, sorted data structure that lets the database find rows without reading the whole table. It is the single most effective performance tool you have, and also the easiest to misuse.

All plans below are **real output** from PostgreSQL 18 after `./sql/run.sh --bulk` (20 006 customers, 200 008 orders, ~400 000 order items), on a laptop with a warm cache.

## How a B-tree index works

```mermaid
flowchart TD
  R["root: [5000 | 12000]"] --> A["[1200 | 3100]"]
  R --> B["[7000 | 9500]"]
  R --> C["[15000 | 18000]"]
  B --> L1["leaf: 7000..7012 → row pointers (ctid)"]
  B --> L2["leaf: 9500..9518 → row pointers"]
  L1 -. "leaves are linked: range scans walk sideways" .-> L2
```

- Balanced tree, typically 3–4 levels even for hundreds of millions of rows: a lookup touches only a handful of 8 KB pages.
- Leaves store the key **in sorted order** plus a pointer (ctid) to the row in the table (the "heap").
- Supports `=`, `<`, `<=`, `>`, `>=`, `BETWEEN`, `IN`, `IS NULL`, `ORDER BY`, and prefix `LIKE 'abc%'` (with `text_pattern_ops` or the C collation).

**Cost model in one line:** an index lookup is a few random page reads per row found; a sequential scan is one cheap sequential read per table page. When a query needs a large fraction of the table (roughly more than 5–10%), a sequential scan wins, and the planner will (correctly) ignore your index.

## Index types in PostgreSQL

| Type | Good for | ShopWise example |
|---|---|---|
| **B-tree** (default) | equality, ranges, sorting | `orders (customer_id, ordered_at DESC)` |
| **Hash** | equality only (rarely better than B-tree) | |
| **GIN** | "contains" queries on composite values: `jsonb`, arrays, full-text `tsvector`, trigrams | `product USING gin (attributes)` |
| **GiST** | geometric data, ranges, nearest-neighbour, exclusion constraints | room bookings `tstzrange` |
| **BRIN** | huge, naturally ordered tables (append-only logs, time series): tiny index storing min/max per block range | `events (created_at)` with billions of rows |
| **pgvector HNSW / IVFFlat** (extension) | similarity search on embeddings | semantic product search |

## Reading EXPLAIN

```sql
EXPLAIN (ANALYZE, BUFFERS) <query>;   -- ANALYZE actually runs the query (careful with writes: wrap in BEGIN … ROLLBACK)
```

| Field | Meaning |
|---|---|
| `Seq Scan` | reads the whole table |
| `Index Scan` | walks the index, then fetches each row from the table |
| `Index Only Scan` | answers from the index alone (needs all columns in the index and an up-to-date visibility map) |
| `Bitmap Index Scan` + `Bitmap Heap Scan` | collects matching row locations first, then reads table pages in physical order; used for medium selectivity and to combine indexes (`BitmapAnd`/`BitmapOr`) |
| `rows=` (estimated vs actual) | a big mismatch means stale statistics → run `ANALYZE` |
| `Buffers: shared hit / read` | pages found in cache / read from disk: the best proxy for I/O cost |
| `Rows Removed by Filter` | work wasted reading rows that did not match: a hint that an index could help |
| `Nested Loop` / `Hash Join` / `Merge Join` | join algorithms (see below) |

### Example 1: a composite index used for filtering

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT order_id, status, ordered_at FROM orders
WHERE customer_id = 1234 ORDER BY ordered_at DESC LIMIT 10;
```

```text
Limit (actual time=0.360..0.361 rows=10.00 loops=1)
  Buffers: shared hit=27
  ->  Sort (actual time=0.360..0.360 rows=10.00 loops=1)
        Sort Key: ordered_at DESC
        Sort Method: quicksort  Memory: 26kB
        ->  Bitmap Heap Scan on orders (actual time=0.110..0.183 rows=18.00 loops=1)
              Recheck Cond: (customer_id = 1234)
              Heap Blocks: exact=18
              ->  Bitmap Index Scan on orders_customer_idx (actual time=0.091..0.091 rows=18.00 loops=1)
                    Index Cond: (customer_id = 1234)
Execution Time: 0.533 ms
```

27 buffers and half a millisecond out of 200 000 orders. The index is `(customer_id, ordered_at DESC)`, so it could also deliver rows already sorted; with only 18 matching rows the planner chose a bitmap scan plus a tiny in-memory sort, which is just as fast.

### Example 2: a partial index turns 10 ms into 0.7 ms

"Pending orders in the last month" is a hot query for the operations dashboard.

```sql
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) FROM orders WHERE status = 'pending' AND ordered_at >= timestamptz '2026-11-01';
```

Before (no suitable index):

```text
Finalize Aggregate (actual time=9.294..10.345 rows=1.00 loops=1)
  Buffers: shared hit=1471
  ->  Gather  Workers Launched: 1
        ->  Parallel Seq Scan on orders (actual time=0.011..6.694 rows=354.00 loops=2)
              Filter: ((ordered_at >= '2026-11-01 00:00:00+06') AND (status = 'pending'))
              Rows Removed by Filter: 99650
Execution Time: 10.383 ms
```

Every one of the 1 471 table pages is read and 199 300 rows are thrown away to find 708. Add an index that only contains pending orders:

```sql
CREATE INDEX orders_pending_idx ON orders (ordered_at) WHERE status = 'pending';
```

```text
Aggregate (actual time=0.650..0.651 rows=1.00 loops=1)
  ->  Bitmap Heap Scan on orders (actual time=0.157..0.630 rows=708.00 loops=1)
        ->  Bitmap Index Scan on orders_pending_idx (actual time=0.081..0.081 rows=708.00 loops=1)
              Index Cond: (ordered_at >= '2026-11-01 00:00:00+06')
              Buffers: shared read=4
Execution Time: 0.664 ms
```

| | Seq scan | Partial index |
|---|---|---|
| Time | 10.4 ms | 0.66 ms (**~16× faster**) |
| Index size | n/a | **384 kB** (vs 8.3 MB for the full `orders_customer_idx`) |
| Write cost | n/a | only pending orders maintain it |

Partial indexes shine when queries always target a small, well-defined subset: unprocessed jobs, active users, non-deleted rows.

### Example 3: expression indexes must match the expression

```sql
EXPLAIN (ANALYZE, COSTS OFF) SELECT * FROM customer WHERE lower(email) = 'user42@example.com';
-- Index Scan using customer_email_lower_uq on customer   Execution Time: 0.041 ms

EXPLAIN (ANALYZE, COSTS OFF) SELECT * FROM customer WHERE email ILIKE 'user42@example.com';
-- Seq Scan on customer  Rows Removed by Filter: 20005   Execution Time: 6.074 ms
```

Same intent, **150× difference**. The unique index is on `lower(email)`, so only queries written as `lower(email) = …` can use it. The same rule bites with `WHERE date(created_at) = …` (index `created_at` → rewrite as a range: `created_at >= '2026-04-01' AND created_at < '2026-04-02'`) and implicit casts.

### Example 4: low selectivity, the planner skips the index (correctly)

```sql
EXPLAIN (ANALYZE, COSTS OFF) SELECT count(*) FROM customer WHERE city = 'Sylhet';
-- Seq Scan on customer  rows=3335  Rows Removed by Filter: 16671   Execution Time: 1.703 ms
```

One in six customers lives in Sylhet. Even with an index on `city`, fetching 3 335 scattered rows costs more than reading 225 pages sequentially. Indexing low-cardinality columns (status, gender, booleans) alone rarely helps; combine them with a selective column or use a partial index.

### Example 5: covering index → Index Only Scan

```sql
CREATE INDEX order_item_product_cover ON order_item (product_id) INCLUDE (quantity);
VACUUM ANALYZE order_item;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT sum(quantity) FROM order_item WHERE product_id = 5;
```

```text
Aggregate (actual time=5.998..5.999 rows=1.00 loops=1)
  ->  Index Only Scan using order_item_product_cover on order_item (actual time=0.036..4.504 rows=56998.00 loops=1)
        Index Cond: (product_id = 5)
        Heap Fetches: 0
        Buffers: shared hit=1 read=221
Execution Time: 6.011 ms
```

`Heap Fetches: 0`: 57 000 rows summed without touching the table. `INCLUDE` columns are stored in the leaves but are not part of the search key.

## Composite indexes: column order matters

An index on `(a, b, c)` is sorted by `a`, then `b` within each `a`, then `c`. Think of a phone book sorted by (last name, first name).

| Query | Can `(customer_id, ordered_at)` help? |
|---|---|
| `WHERE customer_id = 7` | ✅ leftmost prefix |
| `WHERE customer_id = 7 AND ordered_at > '2026-01-01'` | ✅ equality then range: ideal |
| `WHERE customer_id = 7 ORDER BY ordered_at DESC` | ✅ also avoids the sort |
| `WHERE ordered_at > '2026-01-01'` | ⚠️ not efficiently (no leading column). PostgreSQL 18's **skip scan** can use it when `customer_id` has few distinct values, but don't design for that |
| `WHERE customer_id IN (1,2,3)` | ✅ |
| `WHERE customer_id > 100 AND ordered_at = '…'` | partially: range on the first column stops the second from narrowing the search |

**Rule of thumb:** equality columns first, then the range or sort column. Put the most commonly filtered column first so the index serves several queries.

## Join algorithms

| Algorithm | How | Best when |
|---|---|---|
| **Nested loop** | for each outer row, look up matches (ideally via an index) | outer side small, inner side indexed |
| **Hash join** | build a hash table on the smaller input, probe with the other | large unsorted inputs, equality joins |
| **Merge join** | walk two sorted inputs in step | both inputs already sorted (indexes) or very large |

## The cost of indexes

Every index:

- slows down `INSERT`, `UPDATE` of indexed columns, and `DELETE` (each index must be updated, and WAL is written);
- takes disk and, more importantly, cache memory;
- must be maintained by VACUUM.

Find unused ones:

```sql
SELECT relname AS table, indexrelname AS index, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
WHERE idx_scan = 0 AND schemaname = 'shop'
ORDER BY pg_relation_size(indexrelid) DESC;
```

## A practical tuning workflow

```mermaid
flowchart LR
  A[Find slow queries<br/>pg_stat_statements] --> B[EXPLAIN ANALYZE, BUFFERS]
  B --> C{Where is the time?}
  C -->|Seq Scan + many rows removed| D[Add / fix an index]
  C -->|estimates far from actual| E[ANALYZE, extended statistics]
  C -->|huge sort / hash spills to disk| F[work_mem, LIMIT earlier, pre-aggregate]
  C -->|N+1 queries from the app| G[batch with JOIN / IN / dataloader]
  D & E & F & G --> B
```

```sql
-- top queries by total time (enable shared_preload_libraries = 'pg_stat_statements')
SELECT calls, round(total_exec_time) AS total_ms, round(mean_exec_time, 2) AS mean_ms, query
FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;
```

## Common pitfalls

- Functions or casts on the indexed column (`lower(email)`, `date(created_at)`, `id::text`) without a matching expression index.
- Leading wildcard `LIKE '%phone'`: a B-tree cannot help; use a trigram GIN index (`pg_trgm`) or full-text search.
- Indexing every column "just in case": slower writes, no gain.
- Wrong composite order (range column first).
- Forgetting FK indexes (chapter 1).
- `CREATE INDEX` on a busy production table: it blocks writes. Use `CREATE INDEX CONCURRENTLY` (chapter 7).
- Trusting `EXPLAIN` without `ANALYZE`: estimates are not measurements.

## Exercises

1. The search page runs `SELECT * FROM product WHERE name ILIKE '%book%'`. Make it indexable.
2. A dashboard runs `SELECT * FROM orders WHERE status = 'paid' ORDER BY ordered_at DESC LIMIT 50`. Design the index.
3. Why might `SELECT count(*) FROM orders` still do a sequential scan even with several indexes?

::: details Solutions
```sql
-- 1: trigram index supports ILIKE with leading wildcards
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX product_name_trgm ON shop.product USING gin (name gin_trgm_ops);

-- 2: equality then sort column; partial if 'paid' is the only status queried this way
CREATE INDEX orders_status_ordered_idx ON shop.orders (status, ordered_at DESC);
-- or: CREATE INDEX ON shop.orders (ordered_at DESC) WHERE status = 'paid';
```
3. Counting every row means visiting every row (or every index entry plus visibility checks). PostgreSQL may use an index-only scan on the smallest index if the visibility map is current, but often a parallel sequential scan is cheapest. For approximate counts on huge tables, read `reltuples` from `pg_class`.
:::

## Interview questions

::: details How does a B-tree index speed up a query?
It keeps keys sorted in a balanced tree, so finding a key takes O(log n) page reads instead of scanning all pages, and range scans walk linked leaves in order. It also returns rows in index order, which can remove a sort.
:::

::: details When will the database not use an index?
When the predicate matches a large fraction of rows, when the query wraps the column in a function or cast that the index does not cover, with leading-wildcard LIKE, when the leading column of a composite index is not constrained, when statistics are stale, or when the table is tiny.
:::

::: details What is a covering index / index-only scan?
An index that contains every column the query needs (key columns plus `INCLUDE` columns), so the database answers from the index without reading the table. In PostgreSQL it also needs the visibility map to mark pages all-visible (VACUUM keeps it current).
:::

::: details Clustered vs non-clustered index?
In SQL Server/MySQL InnoDB the clustered index *is* the table, stored in primary-key order; secondary indexes point to the PK. PostgreSQL tables are unordered heaps and every index is secondary (the one-off `CLUSTER` command reorders a table but is not maintained).
:::

::: details How do you find and fix a slow query in production?
Identify it with pg_stat_statements or slow query logs, reproduce with `EXPLAIN (ANALYZE, BUFFERS)` on realistic data, look for sequential scans with many filtered rows, bad estimates, sorts spilling to disk or N+1 patterns, then fix (index, rewrite, statistics, batching) and measure again.
:::
