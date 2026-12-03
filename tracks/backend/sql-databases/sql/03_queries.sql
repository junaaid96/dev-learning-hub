-- Every query from the chapters, runnable top to bottom after 01_schema + 02_seed.
-- Expected results (on the small seed) are in the comments; 04_checks.sql asserts them.
SET search_path = shop;
\echo '== 3. Joins'

-- Order lines with customer and product names (INNER JOIN chain)
SELECT o.order_id, c.full_name, p.name AS product, oi.quantity, oi.unit_price
FROM orders o
JOIN customer c    ON c.customer_id = o.customer_id
JOIN order_item oi ON oi.order_id = o.order_id
JOIN product p     ON p.product_id = oi.product_id
ORDER BY o.order_id, p.name;

-- Customers who never ordered (anti-join). Expected: Sara Khan
SELECT c.full_name
FROM customer c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);

-- Products never sold (LEFT JOIN ... IS NULL form of an anti-join). Expected: Office Chair
SELECT p.name
FROM product p
LEFT JOIN order_item oi ON oi.product_id = p.product_id
WHERE oi.product_id IS NULL;

-- Self join: each category with its parent
SELECT child.name AS category, parent.name AS parent
FROM category child
LEFT JOIN category parent ON parent.category_id = child.parent_id
ORDER BY child.category_id;

\echo '== 4. Aggregation, CTEs and window functions'

-- Revenue by status. Expected: delivered 110099, paid 153200, shipped 42999, pending 83998, cancelled 215000
SELECT status, count(*) AS orders, sum(total) AS revenue
FROM order_total
GROUP BY status
ORDER BY revenue DESC;

-- Spend per customer for orders that count as revenue, only customers above 10 000 (HAVING filters groups)
SELECT c.full_name, sum(t.total) AS spent
FROM order_total t
JOIN customer c USING (customer_id)
WHERE t.status IN ('paid', 'shipped', 'delivered')
GROUP BY c.full_name
HAVING sum(t.total) > 10000
ORDER BY spent DESC;   -- Nusrat 149200, Rahim 105299, Karim 42999

-- CTE + window functions: rank customers by spend and show each one's share of revenue
WITH spend AS (
  SELECT customer_id, sum(total) AS spent
  FROM order_total
  WHERE status IN ('paid', 'shipped', 'delivered')
  GROUP BY customer_id
)
SELECT c.full_name, s.spent,
       rank() OVER (ORDER BY s.spent DESC)                          AS spend_rank,
       round(100 * s.spent / sum(s.spent) OVER (), 1)               AS pct_of_revenue
FROM spend s JOIN customer c USING (customer_id)
ORDER BY spend_rank;

-- Running total of each customer's orders over time (frame: rows from start to current)
SELECT customer_id, order_id, ordered_at::date, total,
       sum(total) OVER (PARTITION BY customer_id ORDER BY ordered_at
                        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_total
FROM order_total
WHERE status <> 'cancelled'
ORDER BY customer_id, ordered_at;

-- Days between a customer's consecutive orders (LAG)
SELECT customer_id, order_id, ordered_at::date,
       ordered_at::date - lag(ordered_at::date) OVER (PARTITION BY customer_id ORDER BY ordered_at) AS days_since_prev
FROM orders
ORDER BY customer_id, ordered_at;

-- Top product per category ("top-N per group" with ROW_NUMBER)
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
WHERE rn = 1
ORDER BY c.name;

-- Recursive CTE: full category paths
WITH RECURSIVE tree AS (
  SELECT category_id, name, name AS path, 0 AS depth
  FROM category WHERE parent_id IS NULL
  UNION ALL
  SELECT c.category_id, c.name, t.path || ' > ' || c.name, t.depth + 1
  FROM category c JOIN tree t ON c.parent_id = t.category_id
)
SELECT path, depth FROM tree ORDER BY path;

-- Conditional aggregation with FILTER: one row, many metrics
SELECT count(*)                                         AS all_orders,
       count(*) FILTER (WHERE status = 'cancelled')     AS cancelled,
       round(avg(total) FILTER (WHERE status <> 'cancelled'), 2) AS avg_order_value
FROM order_total;

-- JSONB: phones with at least 256 GB storage (served by the GIN index on large tables)
SELECT name, attributes->>'storage_gb' AS storage
FROM product
WHERE attributes @> '{"storage_gb": 256}';

-- Product ratings with a review count, including products without reviews
SELECT p.name, count(r.review_id) AS reviews, round(avg(r.rating), 2) AS avg_rating
FROM product p LEFT JOIN review r USING (product_id)
GROUP BY p.product_id, p.name
ORDER BY avg_rating DESC NULLS LAST, p.name;
