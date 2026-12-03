# 8. Interview questions & SQL drills

Answer out loud first, then open the answer. The drills run on the ShopWise seed; expected results are given so you can check yourself.

## Concepts

::: details 1. What is a primary key vs a unique key?
Both enforce uniqueness. A table has one primary key, which is also NOT NULL and is the row's identity (FKs usually point to it). It can have many UNIQUE constraints; in PostgreSQL unique columns may contain multiple NULLs unless declared `NULLS NOT DISTINCT` (PG 15+).
:::

::: details 2. What does a foreign key guarantee and what does it cost?
That every referencing value exists in the parent (no orphans). Cost: a lookup on the parent for every insert/update of the child, and a check on the child for every delete/update of the parent key, which is slow unless the child FK column is indexed.
:::

::: details 3. DELETE vs TRUNCATE vs DROP?
DELETE removes selected rows, fires triggers, is fully transactional and leaves dead tuples for VACUUM. TRUNCATE quickly removes all rows by replacing the files (transactional in PostgreSQL, takes an exclusive lock, does not fire row triggers). DROP removes the table itself.
:::

::: details 4. What is a view vs a materialized view?
A view is a stored query, executed every time it is read. A materialized view stores the result physically and must be refreshed; it is fast to read and can be indexed, but stale between refreshes.
:::

::: details 5. What are the normal forms you actually use?
3NF for transactional schemas (each fact once, no partial or transitive dependencies), BCNF in rare overlapping-key cases, and deliberate denormalization (counters, materialized views, star schemas) for measured read performance.
:::

::: details 6. Explain the order of evaluation of a SELECT statement.
FROM/JOIN → WHERE → GROUP BY → HAVING → SELECT (including window functions) → DISTINCT → ORDER BY → LIMIT/OFFSET.
:::

::: details 7. What is the difference between UNION and UNION ALL?
UNION removes duplicates (extra sort/hash), UNION ALL keeps them and is faster. Use UNION ALL unless you need de-duplication.
:::

::: details 8. COUNT(*) vs COUNT(column) vs COUNT(DISTINCT column)?
COUNT(*) counts rows; COUNT(col) counts non-NULL values; COUNT(DISTINCT col) counts unique non-NULL values.
:::

::: details 9. What is a correlated subquery?
A subquery that references columns from the outer query, so it is logically evaluated once per outer row. The planner often converts EXISTS/IN forms into semi/anti joins; otherwise rewrite as a join or LATERAL.
:::

::: details 10. How does NULL behave in comparisons, aggregates and NOT IN?
Comparisons with NULL yield NULL (unknown), which WHERE treats as false. Aggregates ignore NULLs (except COUNT(*)). `x NOT IN (subquery containing NULL)` is never true. Use IS [NOT] NULL, IS [NOT] DISTINCT FROM, COALESCE and NOT EXISTS.
:::

::: details 11. What is an index and what are its costs?
A separate sorted structure (usually a B-tree) mapping keys to row locations, turning scans into logarithmic lookups and providing order. Costs: storage, cache memory, and slower writes because every index must be updated.
:::

::: details 12. Composite index column order: how do you choose?
Equality-filtered columns first, then the range or ORDER BY column. The index serves queries that constrain a leftmost prefix of its columns.
:::

::: details 13. What is a partial index? An expression index?
Partial: indexes only rows matching a WHERE predicate (e.g. `WHERE status = 'pending'`), smaller and cheaper. Expression: indexes the result of an expression (e.g. `lower(email)`); queries must use the same expression.
:::

::: details 14. When is a sequential scan better than an index scan?
When a large fraction of the table matches, on small tables, or when the needed rows are spread across most pages: sequential I/O beats many random reads.
:::

::: details 15. What do the numbers in EXPLAIN ANALYZE mean?
Estimated cost and rows from the planner, plus actual time (startup..total per loop), actual rows, loops, and with BUFFERS the pages hit in cache or read. Compare estimated vs actual rows to detect bad statistics.
:::

::: details 16. Hash join vs nested loop vs merge join?
Nested loop: for each outer row probe the inner (good with small outer + indexed inner). Hash join: hash the smaller input and probe (good for large equality joins). Merge join: merge two sorted inputs (good when both are sorted/large).
:::

::: details 17. ACID?
Atomicity, Consistency, Isolation, Durability; see chapter 6.
:::

::: details 18. Name the isolation levels and the anomalies each prevents.
Read Uncommitted (dirty reads possible in the standard; not in PostgreSQL), Read Committed (no dirty reads), Repeatable Read (no non-repeatable reads; in PostgreSQL also no phantoms), Serializable (no anomalies, including write skew).
:::

::: details 19. What is write skew?
Two transactions read an overlapping set, each decides based on it, and they write different rows, together violating an invariant. Only Serializable (or explicit locking of the read set) prevents it.
:::

::: details 20. How do you prevent overselling stock?
An atomic conditional update (`UPDATE … SET stock = stock - n WHERE id = ? AND stock >= n`) plus a CHECK constraint, or `SELECT … FOR UPDATE`, or optimistic version checks, or Serializable with retries.
:::

::: details 21. What causes deadlocks and how do you handle them?
Transactions acquiring locks in different orders and waiting on each other. Lock in a consistent order, keep transactions short, retry the aborted transaction.
:::

::: details 22. What is MVCC and what is VACUUM's role?
Writes create new row versions; each transaction sees a snapshot. VACUUM removes versions no transaction can see anymore and maintains the visibility map and XID freezing.
:::

::: details 23. What is the N+1 query problem?
Fetching a list (1 query) and then related data for each item (N queries). Fix with joins, `IN (…)` batching, ORM eager loading (`select_related`/`prefetch_related`, `JOIN FETCH`, `@EntityGraph`) or a dataloader.
:::

::: details 24. How do you do safe schema migrations on a live system?
Versioned migrations in CI, expand/contract for breaking changes, `CREATE INDEX CONCURRENTLY`, `NOT VALID` + `VALIDATE` constraints, batched backfills, and `lock_timeout` so DDL fails fast rather than queueing traffic.
:::

::: details 25. What is connection pooling and why is it needed?
Reusing a limited set of database connections across requests. PostgreSQL connections are expensive processes; app-level pools (HikariCP) and proxies (PgBouncer) prevent exhaustion and reduce latency.
:::

::: details 26. Replication: sync vs async?
Synchronous waits for replica acknowledgement before commit returns (no data loss on failover, higher latency). Asynchronous returns immediately (faster, but replicas lag and recent commits can be lost on failover).
:::

::: details 27. Vertical vs horizontal scaling of a database?
Vertical: bigger machine (simple, has a ceiling). Horizontal: read replicas for reads, sharding for writes (more capacity, more complexity).
:::

::: details 28. How do you choose a shard key?
High cardinality, even distribution, and present in most queries so they hit one shard (tenant_id, user_id). Avoid monotonically increasing keys with range sharding (hot last shard).
:::

::: details 29. OLTP vs OLAP?
OLTP: many small, concurrent reads/writes on current data, normalized schemas, row stores. OLAP: few large analytical scans over history, denormalized star schemas, columnar stores.
:::

::: details 30. What is SQL injection and how do you prevent it?
Building SQL by concatenating user input lets attackers change the query (`' OR 1=1 --`). Always use parameterized queries/prepared statements; validate identifiers against allow-lists; least-privilege DB users.
:::

::: details 31. What are window frames (ROWS vs RANGE)?
The subset of partition rows a window aggregate uses. ROWS counts physical rows; RANGE groups peers with equal ORDER BY values (the default frame is RANGE UNBOUNDED PRECEDING to CURRENT ROW).
:::

::: details 32. JSONB in PostgreSQL: when is it a good idea?
For truly variable attributes, payloads you store and return as a whole, or rarely queried extras. Index with GIN for containment queries. Keep columns you join, constrain or frequently filter on as real columns.
:::

::: details 33. What is a covering index?
An index that includes every column a query needs (via key columns or INCLUDE), enabling an index-only scan without reading the table.
:::

::: details 34. Soft delete vs hard delete?
Soft delete (`deleted_at`) keeps history and allows undo but every query and unique constraint must account for it (partial indexes `WHERE deleted_at IS NULL`). Hard delete is simpler; keep history in an audit table if needed. Legal requirements (GDPR erasure) may force hard deletes.
:::

::: details 35. UUID vs bigint primary keys?
bigint: compact, ordered, fast. UUID: globally unique, client-generated, non-guessable; random v4 hurts index locality, time-ordered v7 (`uuidv7()` in PostgreSQL 18) mostly fixes that.
:::

## SQL coding drills

Run on the ShopWise seed (`SET search_path = shop;`).

**Drill 1.** Names of customers from Dhaka who placed at least one order. *Expected:* Nusrat Jahan, Rahim Uddin.

::: details Answer
```sql
SELECT c.full_name FROM customer c
WHERE c.city = 'Dhaka' AND EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)
ORDER BY 1;
```
:::

**Drill 2.** The most expensive product in each top-level category (Electronics, Books, Home). *Expected:* ThinkPad X1 Carbon, Designing Data-Intensive Applications, Office Chair.

::: details Answer
```sql
SELECT DISTINCT ON (root) root, name, price
FROM (
  SELECT coalesce(parent.name, c.name) AS root, p.name, p.price
  FROM product p JOIN category c USING (category_id)
  LEFT JOIN category parent ON parent.category_id = c.parent_id
) x
ORDER BY root, price DESC;
```
`DISTINCT ON` is a PostgreSQL shortcut for "first row per group by the ORDER BY".
:::

**Drill 3.** Total units sold per product, excluding cancelled orders, highest first. *Expected first row:* Desk Lamp, 5.

::: details Answer
```sql
SELECT p.name, sum(oi.quantity) AS units
FROM order_item oi JOIN orders o USING (order_id) JOIN product p USING (product_id)
WHERE o.status <> 'cancelled'
GROUP BY p.name ORDER BY units DESC, p.name;
```
:::

**Drill 4.** Customers whose average order value (non-cancelled) is above the overall average order value. *Expected:* Nusrat Jahan (149 200), Arjun Mehta (83 998).

::: details Answer
```sql
SELECT c.full_name, round(avg(t.total), 2) AS aov
FROM order_total t JOIN customer c USING (customer_id)
WHERE t.status <> 'cancelled'
GROUP BY c.full_name
HAVING avg(t.total) > (SELECT avg(total) FROM order_total WHERE status <> 'cancelled')
ORDER BY aov DESC;
```
The overall average is 55 756.57; Rahim's 35 099.67 is below it.
:::

**Drill 5.** For each order, the share (%) each line contributes to the order total.

::: details Answer
```sql
SELECT order_id, product_id, quantity * unit_price AS line_total,
       round(100 * quantity * unit_price / sum(quantity * unit_price) OVER (PARTITION BY order_id), 1) AS pct
FROM order_item ORDER BY order_id, pct DESC;
```
:::

**Drill 6.** Second-highest priced product. *Expected:* MacBook Air 13 M4.

::: details Answer
```sql
SELECT name FROM (
  SELECT name, dense_rank() OVER (ORDER BY price DESC) AS r FROM product
) x WHERE r = 2;
```
:::

**Drill 7.** Products that were reviewed by someone who never bought them. *Expected:* none on the seed (empty result).

::: details Answer
```sql
SELECT r.review_id, r.product_id, r.customer_id FROM review r
WHERE NOT EXISTS (
  SELECT 1 FROM orders o JOIN order_item oi USING (order_id)
  WHERE o.customer_id = r.customer_id AND oi.product_id = r.product_id);
```
Turn this into a constraint-like rule in the application ("verified purchase" badge).
:::

**Drill 8.** Number of orders per weekday name. *Hint:* `to_char(ordered_at AT TIME ZONE 'Asia/Dhaka', 'Dy')`.

::: details Answer
```sql
SELECT to_char(ordered_at AT TIME ZONE 'Asia/Dhaka', 'Dy') AS weekday, count(*)
FROM orders GROUP BY 1 ORDER BY count(*) DESC, 1;
```
:::

**Drill 9.** Write a JSON payload of each order with its items, ready for an API.

::: details Answer
```sql
SELECT o.order_id,
       jsonb_build_object(
         'id', o.order_id, 'status', o.status,
         'items', jsonb_agg(jsonb_build_object('sku', p.sku, 'qty', oi.quantity, 'price', oi.unit_price) ORDER BY p.sku)
       ) AS payload
FROM orders o JOIN order_item oi USING (order_id) JOIN product p USING (product_id)
GROUP BY o.order_id ORDER BY o.order_id;
```
:::

**Drill 10.** Find "repeat buyers": customers with orders in two different months. *Expected:* Rahim Uddin.

::: details Answer
```sql
SELECT c.full_name FROM orders o JOIN customer c USING (customer_id)
GROUP BY c.full_name
HAVING count(DISTINCT date_trunc('month', o.ordered_at)) >= 2;
```
Rahim ordered in February, March and May; Nusrat's two orders were both in April.
:::
