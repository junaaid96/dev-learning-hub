# 3. Querying & joins

All examples run on the ShopWise seed (`./sql/run.sh`, then `SET search_path = shop;`). The outputs shown are the real results.

## The logical order of a SELECT

You *write* `SELECT … FROM … WHERE …`, but the database *evaluates* it in this order. Knowing it explains most "why can't I use that alias here?" errors.

```mermaid
flowchart LR
  A[FROM / JOIN] --> B[WHERE] --> C[GROUP BY] --> D[HAVING] --> E[SELECT<br/>window functions] --> F[DISTINCT] --> G[ORDER BY] --> H[LIMIT / OFFSET]
```

- `WHERE` runs before `SELECT`, so it cannot use a column alias (`WHERE total_with_tax > 100` fails). `ORDER BY` runs after, so it can.
- `WHERE` filters **rows**, `HAVING` filters **groups**.
- Window functions are computed in the `SELECT` step, so you cannot filter on them in `WHERE`; wrap them in a CTE or subquery.

## Filtering essentials

```sql
SELECT name, price
FROM product
WHERE price BETWEEN 2000 AND 50000          -- inclusive on both ends
  AND category_id IN (2, 5, 6)
  AND name ILIKE '%a%'                       -- case-insensitive pattern
ORDER BY price DESC
LIMIT 3;
```

| name | price |
|---|---|
| Galaxy A57 | 42999.00 |
| Office Chair | 18500.00 |
| Designing Data-Intensive Applications | 4200.00 |

Clean Code (2800, also matches) is cut off by `LIMIT 3`.

## NULL: the three-valued logic trap

`NULL` means *unknown*. Any comparison with NULL is unknown, and `WHERE` keeps only rows that are **true**.

| Expression | Result |
|---|---|
| `NULL = NULL` | `NULL` (not true!) |
| `NULL <> 5` | `NULL` |
| `NULL IS NULL` | `true` |
| `NULL IS DISTINCT FROM 5` | `true` (NULL-safe comparison) |
| `count(*)` vs `count(col)` | `count(col)` skips NULLs |
| `x NOT IN (1, NULL)` | never true: returns no rows |

```sql
-- Orders not yet shipped
SELECT order_id FROM orders WHERE shipped_at = NULL;   -- 0 rows, always (bug)
SELECT order_id FROM orders WHERE shipped_at IS NULL;  -- 4, 5, 7, 8
```

::: danger NOT IN with a subquery that can return NULL
`WHERE id NOT IN (SELECT customer_id FROM …)` returns **nothing** if the subquery yields a single NULL. Use `NOT EXISTS` instead; it is NULL-safe and the planner turns it into an efficient anti-join.
:::

## Join types

| Join | Keeps | Typical use |
|---|---|---|
| `INNER JOIN` | rows with a match on both sides | order lines with their product |
| `LEFT [OUTER] JOIN` | all rows from the left, NULLs for missing right | customers with their orders, *including customers with none* |
| `RIGHT JOIN` | mirror of LEFT (rarely used; swap the tables instead) | |
| `FULL [OUTER] JOIN` | all rows from both | reconciling two lists (payments vs orders) |
| `CROSS JOIN` | cartesian product | generating combinations (sizes × colours), calendars |
| `LATERAL` | right side can reference the left row | "top 3 items per order" |
| Self join | the same table twice with aliases | category → parent category |

### Inner join chain

```sql
SELECT o.order_id, c.full_name, p.name AS product, oi.quantity, oi.unit_price
FROM orders o
JOIN customer c    ON c.customer_id = o.customer_id
JOIN order_item oi ON oi.order_id = o.order_id
JOIN product p     ON p.product_id = oi.product_id
WHERE o.order_id IN (1, 2)
ORDER BY o.order_id, p.name;
```

| order_id | full_name | product | quantity | unit_price |
|---|---|---|---|---|
| 1 | Rahim Uddin | Designing Data-Intensive Applications | 1 | 4200.00 |
| 1 | Rahim Uddin | Pixel 10 | 1 | 89999.00 |
| 2 | Rahim Uddin | Clean Code | 2 | 2800.00 |
| 2 | Rahim Uddin | Desk Lamp | 1 | 1500.00 |

### LEFT JOIN and the WHERE-clause trap

```sql
-- Every customer and how many orders they placed, including zero
SELECT c.full_name, count(o.order_id) AS orders
FROM customer c
LEFT JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.full_name
ORDER BY orders DESC, c.full_name;
```

| full_name | orders |
|---|---|
| Rahim Uddin | 3 |
| Nusrat Jahan | 2 |
| Anika Rahman | 1 |
| Arjun Mehta | 1 |
| Karim Ahmed | 1 |
| Sara Khan | 0 |

Now count only *delivered* orders. The intuitive version is wrong:

```sql
-- WRONG: the WHERE removes Sara (her o.status is NULL), turning the LEFT JOIN into an INNER JOIN
SELECT c.full_name, count(o.order_id) FROM customer c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'delivered' GROUP BY c.full_name;

-- RIGHT: put conditions on the optional side into the ON clause
SELECT c.full_name, count(o.order_id) FROM customer c
LEFT JOIN orders o ON o.customer_id = c.customer_id AND o.status = 'delivered'
GROUP BY c.full_name;
```

### Semi-join and anti-join

```sql
-- Semi-join: customers who bought at least one book (EXISTS stops at the first match, no duplicates)
SELECT c.full_name FROM customer c
WHERE EXISTS (
  SELECT 1 FROM orders o
  JOIN order_item oi USING (order_id)
  JOIN product p USING (product_id)
  WHERE o.customer_id = c.customer_id AND p.category_id = 5);
-- Rahim Uddin, Nusrat Jahan, Anika Rahman

-- Anti-join: customers who never ordered
SELECT c.full_name FROM customer c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);
-- Sara Khan
```

A plain `JOIN` for the semi-join would return Rahim twice (he bought books in three orders); `EXISTS` returns each customer once without needing `DISTINCT`.

### Self join

```sql
SELECT child.name AS category, parent.name AS parent
FROM category child
LEFT JOIN category parent ON parent.category_id = child.parent_id;
```

| category | parent |
|---|---|
| Electronics | |
| Phones | Electronics |
| Laptops | Electronics |
| Books | |
| Programming | Books |
| Home | |

### LATERAL: "for each row, run this subquery"

```sql
-- The most expensive line of each order
SELECT o.order_id, top.name, top.line_total
FROM orders o
CROSS JOIN LATERAL (
  SELECT p.name, oi.quantity * oi.unit_price AS line_total
  FROM order_item oi JOIN product p USING (product_id)
  WHERE oi.order_id = o.order_id
  ORDER BY line_total DESC
  LIMIT 1
) top
ORDER BY o.order_id;
```

## Set operations

| Operator | Result | Duplicates |
|---|---|---|
| `UNION` | rows in either query | removed (costs a sort/hash) |
| `UNION ALL` | rows in either query | kept: faster, use it when duplicates are impossible or wanted |
| `INTERSECT` | rows in both | removed |
| `EXCEPT` | rows in the first but not the second | removed |

```sql
-- Cities where we have customers but no delivered order yet
SELECT city FROM customer
EXCEPT
SELECT c.city FROM customer c JOIN orders o USING (customer_id) WHERE o.status = 'delivered';
-- Chattogram, Kolkata  (Dhaka and Sylhet have deliveries)
```

## Subqueries: scalar, IN, correlated

```sql
-- Scalar subquery: products priced above the average
SELECT name, price FROM product WHERE price > (SELECT avg(price) FROM product);

-- Correlated subquery: each product's share of its category's units (re-evaluated per row)
SELECT p.name,
       (SELECT coalesce(sum(quantity), 0) FROM order_item oi WHERE oi.product_id = p.product_id) AS units
FROM product p
ORDER BY units DESC;
```

Modern planners often rewrite correlated subqueries into joins, but when they cannot, a correlated subquery runs once per outer row. If it is slow, rewrite it as a `JOIN … GROUP BY` or a `LATERAL` join and compare plans.

## Pagination: OFFSET vs keyset

```sql
-- OFFSET: simple, but page 10 000 reads and throws away 200 000 rows
SELECT order_id, ordered_at FROM orders ORDER BY ordered_at DESC, order_id DESC LIMIT 20 OFFSET 200000;

-- Keyset ("seek") pagination: remember the last row of the previous page
SELECT order_id, ordered_at FROM orders
WHERE (ordered_at, order_id) < ('2026-04-02 19:40+06', 4)   -- values from the last row you showed
ORDER BY ordered_at DESC, order_id DESC
LIMIT 20;
```

Keyset pagination costs the same for every page when an index on `(ordered_at DESC, order_id DESC)` exists, and it does not skip or repeat rows when new orders arrive. The trade-off: no "jump to page 57".

## Upserts and RETURNING

```sql
-- Insert a review or update the existing one (relies on UNIQUE (product_id, customer_id))
INSERT INTO review (product_id, customer_id, rating, body)
VALUES (1, 1, 4, 'Battery could be better')
ON CONFLICT (product_id, customer_id)
DO UPDATE SET rating = EXCLUDED.rating, body = EXCLUDED.body, created_at = now()
RETURNING review_id, rating;

-- MERGE (SQL standard; PostgreSQL 17+ also supports RETURNING on MERGE)
MERGE INTO wallet w
USING (VALUES (4::bigint, 250.00)) AS t(customer_id, topup)
ON w.customer_id = t.customer_id
WHEN MATCHED THEN UPDATE SET balance = w.balance + t.topup
WHEN NOT MATCHED THEN INSERT (customer_id, balance) VALUES (t.customer_id, t.topup);
```

## Common pitfalls

- `SELECT *` in application code: breaks when columns are added and fetches data you do not need (and defeats index-only scans).
- Conditions on the optional side of a LEFT JOIN in `WHERE` instead of `ON`.
- `NOT IN` with NULL-able subqueries.
- Joining two one-to-many tables at once (orders → items **and** orders → payments) and then summing: rows multiply ("fan-out") and totals are inflated. Aggregate each side in a subquery first.
- `DISTINCT` used to hide a wrong join: find the missing join condition instead.
- `OFFSET` pagination on large tables.

## Exercises

1. List each product with the number of distinct customers who bought it (include products nobody bought).
2. Find customers who bought *both* a phone and a book.
3. Show orders whose payment amount does not equal the order total (should be empty) and orders with no payment.

::: details Solutions
```sql
-- 1
SELECT p.name, count(DISTINCT o.customer_id) AS buyers
FROM product p
LEFT JOIN order_item oi USING (product_id)
LEFT JOIN orders o USING (order_id)
GROUP BY p.product_id, p.name ORDER BY buyers DESC, p.name;

-- 2 (Rahim: Pixel 10 + books)
SELECT c.full_name FROM customer c
WHERE EXISTS (SELECT 1 FROM orders o JOIN order_item oi USING (order_id) JOIN product p USING (product_id)
              WHERE o.customer_id = c.customer_id AND p.category_id = 2)
  AND EXISTS (SELECT 1 FROM orders o JOIN order_item oi USING (order_id) JOIN product p USING (product_id)
              WHERE o.customer_id = c.customer_id AND p.category_id = 5);

-- 3: orders 5 (cancelled) and 7 (pending) have no payment
SELECT t.order_id, t.status, t.total, pay.amount
FROM order_total t
LEFT JOIN payment pay USING (order_id)
WHERE pay.amount IS DISTINCT FROM t.total;
```
:::

## Interview questions

::: details What is the difference between WHERE and HAVING?
WHERE filters individual rows before grouping; HAVING filters groups after aggregation and can use aggregate functions. Put non-aggregate conditions in WHERE so fewer rows are grouped.
:::

::: details INNER vs LEFT JOIN?
INNER returns only rows that match on both sides. LEFT returns every row from the left table, with NULLs for right-side columns when there is no match.
:::

::: details Why prefer NOT EXISTS over NOT IN?
NOT IN returns no rows if the subquery contains a NULL, because `x <> NULL` is unknown. NOT EXISTS is NULL-safe and is planned as an anti-join.
:::

::: details How do you paginate a large table efficiently?
Keyset pagination: `WHERE (sort_col, id) < (:last_sort, :last_id) ORDER BY sort_col DESC, id DESC LIMIT n` with a matching index. Its cost does not grow with the page number, unlike OFFSET.
:::

::: details What is a fan-out problem in joins?
Joining a parent to two independent child tables multiplies rows (items × payments), so sums are inflated. Aggregate each child separately (subquery or CTE) and then join the aggregates.
:::
