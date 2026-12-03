# 4. Aggregation, CTEs & window functions

Reporting questions ("revenue by month", "top product per category", "running balance") are where SQL beats application code by a mile. All outputs below are real results on the ShopWise seed.

## Aggregate functions

| Function | Notes |
|---|---|
| `count(*)` | counts rows |
| `count(col)` / `count(DISTINCT col)` | skips NULLs / counts unique non-NULL values |
| `sum`, `avg`, `min`, `max` | ignore NULLs; `sum` of zero rows is NULL, so wrap in `coalesce(sum(x), 0)` |
| `string_agg(col, ', ' ORDER BY col)` | concatenate |
| `array_agg`, `jsonb_agg`, `jsonb_object_agg` | build arrays / JSON (great for API payloads) |
| `percentile_cont(0.5) WITHIN GROUP (ORDER BY x)` | median and other percentiles |
| `bool_and`, `bool_or` | "all" / "any" |

```sql
SELECT status, count(*) AS orders, sum(total) AS revenue
FROM order_total
GROUP BY status
ORDER BY revenue DESC;
```

| status | orders | revenue |
|---|---|---|
| cancelled | 1 | 215000.00 |
| paid | 2 | 153200.00 |
| delivered | 3 | 110099.00 |
| pending | 1 | 83998.00 |
| shipped | 1 | 42999.00 |

### HAVING filters groups

```sql
SELECT c.full_name, sum(t.total) AS spent
FROM order_total t JOIN customer c USING (customer_id)
WHERE t.status IN ('paid', 'shipped', 'delivered')   -- row filter first
GROUP BY c.full_name
HAVING sum(t.total) > 10000                          -- then group filter
ORDER BY spent DESC;
```

| full_name | spent |
|---|---|
| Nusrat Jahan | 149200.00 |
| Rahim Uddin | 105299.00 |
| Karim Ahmed | 42999.00 |

### FILTER: many metrics in one pass

```sql
SELECT count(*)                                              AS all_orders,
       count(*) FILTER (WHERE status = 'cancelled')          AS cancelled,
       round(avg(total) FILTER (WHERE status <> 'cancelled'), 2) AS avg_order_value
FROM order_total;
```

| all_orders | cancelled | avg_order_value |
|---|---|---|
| 8 | 1 | 55756.57 |

`FILTER` replaces the older `sum(CASE WHEN … THEN 1 ELSE 0 END)` idiom and is easier to read.

### GROUPING SETS / ROLLUP: subtotals

```sql
SELECT coalesce(parent.name, cat.name) AS department, cat.name AS category, sum(oi.quantity * oi.unit_price) AS sales
FROM order_item oi
JOIN product p USING (product_id)
JOIN category cat ON cat.category_id = p.category_id
LEFT JOIN category parent ON parent.category_id = cat.parent_id
GROUP BY ROLLUP (coalesce(parent.name, cat.name), cat.name)
ORDER BY 1 NULLS LAST, 2 NULLS LAST;
```

| department | category | sales |
|---|---|---|
| Books | Programming | 20800.00 |
| Books | *(subtotal)* | 20800.00 |
| Electronics | Laptops | 360000.00 |
| Electronics | Phones | 216996.00 |
| Electronics | *(subtotal)* | 576996.00 |
| Home | Home | 7500.00 |
| Home | *(subtotal)* | 7500.00 |
| *(grand total)* | | 605296.00 |

(This sums every order line, including cancelled and pending orders.) `ROLLUP (a, b)` produces groups for `(a, b)`, `(a)` and `()`: per-category rows, a subtotal row per department (category NULL) and a grand total (both NULL).

## Common table expressions (CTEs)

A CTE names a subquery so a long query reads top to bottom, like a pipeline.

```sql
WITH spend AS (                         -- step 1: revenue per customer
  SELECT customer_id, sum(total) AS spent
  FROM order_total
  WHERE status IN ('paid', 'shipped', 'delivered')
  GROUP BY customer_id
)
SELECT c.full_name, s.spent,            -- step 2: rank and share
       rank() OVER (ORDER BY s.spent DESC) AS spend_rank,
       round(100 * s.spent / sum(s.spent) OVER (), 1) AS pct_of_revenue
FROM spend s JOIN customer c USING (customer_id)
ORDER BY spend_rank;
```

| full_name | spent | spend_rank | pct_of_revenue |
|---|---|---|---|
| Nusrat Jahan | 149200.00 | 1 | 48.7 |
| Rahim Uddin | 105299.00 | 2 | 34.4 |
| Karim Ahmed | 42999.00 | 3 | 14.0 |
| Anika Rahman | 8800.00 | 4 | 2.9 |

Since PostgreSQL 12, a CTE referenced once is inlined into the main query (optimized like a subquery). Add `MATERIALIZED` to force it to be computed once, or `NOT MATERIALIZED` to force inlining.

### Recursive CTEs: trees and graphs

```sql
WITH RECURSIVE tree AS (
  SELECT category_id, name, name AS path, 0 AS depth      -- anchor: the roots
  FROM category WHERE parent_id IS NULL
  UNION ALL
  SELECT c.category_id, c.name, t.path || ' > ' || c.name, t.depth + 1   -- recursive step
  FROM category c JOIN tree t ON c.parent_id = t.category_id
)
SELECT path, depth FROM tree ORDER BY path;
```

| path | depth |
|---|---|
| Books | 0 |
| Books > Programming | 1 |
| Electronics | 0 |
| Electronics > Laptops | 1 |
| Electronics > Phones | 1 |
| Home | 0 |

```mermaid
flowchart TD
  E[Electronics] --> P[Phones]
  E --> L[Laptops]
  B[Books] --> PR[Programming]
  H[Home]
```

Use cases: org charts (manager → reports), bill of materials, comment threads, shortest paths on small graphs. Add a depth limit or PostgreSQL 14's `CYCLE` clause to stop on cyclic data.

Recursive CTEs also generate series, e.g. a calendar so days without sales still appear:

```sql
SELECT d::date AS day, coalesce(sum(t.total), 0) AS revenue
FROM generate_series(date '2026-04-01', date '2026-04-07', interval '1 day') AS d
LEFT JOIN order_total t ON t.ordered_at::date = d::date AND t.status <> 'cancelled'
GROUP BY d ORDER BY d;
```

## Window functions

A window function computes a value **across related rows without collapsing them** (GROUP BY collapses; windows do not).

```
function(...) OVER (
  PARTITION BY ...     -- restart for each group (optional)
  ORDER BY ...         -- order inside the partition (needed for ranking/running totals)
  ROWS BETWEEN ...     -- frame: which rows around the current one (optional)
)
```

| Family | Functions | Example question |
|---|---|---|
| Ranking | `row_number`, `rank`, `dense_rank`, `ntile(n)`, `percent_rank` | top product per category |
| Offset | `lag`, `lead`, `first_value`, `last_value`, `nth_value` | days since previous order |
| Aggregate | `sum`, `avg`, `count`, `min`, `max` with `OVER` | running total, moving average, share of total |

### Ranking: row_number vs rank vs dense_rank

For scores 100, 90, 90, 80:

| score | row_number | rank | dense_rank |
|---|---|---|---|
| 100 | 1 | 1 | 1 |
| 90 | 2 | 2 | 2 |
| 90 | 3 | 2 | 2 |
| 80 | 4 | 4 | 3 |

### Running totals

```sql
SELECT customer_id, order_id, ordered_at::date, total,
       sum(total) OVER (PARTITION BY customer_id ORDER BY ordered_at
                        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_total
FROM order_total
WHERE status <> 'cancelled'
ORDER BY customer_id, ordered_at;
```

| customer_id | order_id | ordered_at | total | running_total |
|---|---|---|---|---|
| 1 | 1 | 2026-02-01 | 94199.00 | 94199.00 |
| 1 | 2 | 2026-03-10 | 7100.00 | 101299.00 |
| 1 | 8 | 2026-05-03 | 4000.00 | 105299.00 |
| 2 | 3 | 2026-03-12 | 42999.00 | 42999.00 |
| 3 | 4 | 2026-04-02 | 149200.00 | 149200.00 |
| 4 | 6 | 2026-04-20 | 8800.00 | 8800.00 |
| 5 | 7 | 2026-05-01 | 83998.00 | 83998.00 |

::: tip ROWS vs RANGE
With `ORDER BY` and no explicit frame, the default is `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`, which treats rows with equal sort values as one "peer group" and gives them the same running total. Say `ROWS` explicitly when you want strict row-by-row accumulation.
:::

### LAG: compare with the previous row

```sql
SELECT customer_id, order_id, ordered_at::date,
       ordered_at::date - lag(ordered_at::date) OVER (PARTITION BY customer_id ORDER BY ordered_at) AS days_since_prev
FROM orders ORDER BY customer_id, ordered_at;
```

| customer_id | order_id | ordered_at | days_since_prev |
|---|---|---|---|
| 1 | 1 | 2026-02-01 | |
| 1 | 2 | 2026-03-10 | 37 |
| 1 | 8 | 2026-05-03 | 54 |
| 3 | 4 | 2026-04-02 | |
| 3 | 5 | 2026-04-05 | 3 |

### Top-N per group

```sql
WITH sales AS (
  SELECT p.category_id, p.name, sum(oi.quantity) AS units,
         row_number() OVER (PARTITION BY p.category_id ORDER BY sum(oi.quantity) DESC, p.name) AS rn
  FROM order_item oi
  JOIN orders o  USING (order_id)
  JOIN product p USING (product_id)
  WHERE o.status <> 'cancelled'
  GROUP BY p.category_id, p.name
)
SELECT c.name AS category, s.name AS top_product, s.units
FROM sales s JOIN category c USING (category_id)
WHERE rn = 1 ORDER BY c.name;
```

| category | top_product | units |
|---|---|---|
| Home | Desk Lamp | 5 |
| Laptops | MacBook Air 13 M4 | 1 |
| Phones | Galaxy A57 | 3 |
| Programming | Clean Code | 3 |

Note the window is applied **after** `GROUP BY` (it ranks the aggregated rows), and the tie between Clean Code and DDIA (3 units each) is broken deterministically by `p.name`. Always add a tiebreaker or results can change between runs.

### Moving average (7-day)

```sql
SELECT day, revenue,
       round(avg(revenue) OVER (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW), 2) AS ma_7d
FROM shop.daily_revenue;   -- the materialized view from chapter 2
```

## Real-world reporting recipes

| Question | Technique |
|---|---|
| Monthly revenue with month-over-month growth | `date_trunc('month', …)`, `GROUP BY`, then `lag(revenue) OVER (ORDER BY month)` |
| Cohort retention (by signup month) | CTE of first-order month per customer + `count(DISTINCT customer_id)` per (cohort, month) |
| Deduplicate rows, keep the newest | `row_number() OVER (PARTITION BY natural_key ORDER BY updated_at DESC) = 1` |
| Gaps and islands (consecutive login days) | `day - row_number() OVER (PARTITION BY user ORDER BY day)` is constant within a streak |
| Percent of total | `x / sum(x) OVER ()` |
| Median order value | `percentile_cont(0.5) WITHIN GROUP (ORDER BY total)` |

```sql
-- Deduplicate: keep only the latest review per customer (example of a cleanup job)
DELETE FROM review r
USING (
  SELECT review_id, row_number() OVER (PARTITION BY customer_id ORDER BY created_at DESC, review_id DESC) AS rn
  FROM review
) d
WHERE r.review_id = d.review_id AND d.rn > 1;
```

## Exercises

1. Monthly revenue (paid/shipped/delivered) with the previous month's revenue next to it.
2. For each customer, their first order date and their largest order total, in one query.
3. The median order total of non-cancelled orders.

::: details Solutions
```sql
-- 1
WITH m AS (
  SELECT date_trunc('month', ordered_at)::date AS month, sum(total) AS revenue
  FROM order_total WHERE status IN ('paid','shipped','delivered') GROUP BY 1
)
SELECT month, revenue, lag(revenue) OVER (ORDER BY month) AS prev_month FROM m ORDER BY month;
-- 2026-02-01 94199 | 2026-03-01 50099 (prev 94199) | 2026-04-01 158000 (prev 50099) | 2026-05-01 4000 (prev 158000)

-- 2
SELECT customer_id, min(ordered_at)::date AS first_order, max(total) AS largest
FROM order_total GROUP BY customer_id ORDER BY customer_id;

-- 3: values 4000, 7100, 8800, 42999, 83998, 94199, 149200 → median 42999
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY total) FROM order_total WHERE status <> 'cancelled';
```
:::

## Interview questions

::: details What is the difference between GROUP BY and a window function?
GROUP BY collapses each group to one row. A window function keeps every row and adds a value computed over its window (partition + frame), so you can show a row next to its group's total or rank.
:::

::: details row_number vs rank vs dense_rank?
row_number always increments (ties get arbitrary distinct numbers), rank gives ties the same number and leaves gaps (1, 2, 2, 4), dense_rank gives ties the same number without gaps (1, 2, 2, 3).
:::

::: details How do you get the top 3 products per category?
Rank inside a CTE with `row_number() OVER (PARTITION BY category ORDER BY sales DESC, tiebreaker)` and filter `rn <= 3` in the outer query (or use a LATERAL subquery with LIMIT 3 per category).
:::

::: details Are CTEs an optimization fence in PostgreSQL?
Not since PostgreSQL 12. Non-recursive, side-effect-free CTEs referenced once are inlined. Use `MATERIALIZED` to force a fence when you want it computed once.
:::

::: details Write a query for the second-highest salary.
`SELECT DISTINCT salary FROM emp ORDER BY salary DESC OFFSET 1 LIMIT 1;` or with `dense_rank() = 2`, which also handles "Nth highest" and ties correctly.
:::
