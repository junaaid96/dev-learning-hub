-- Bulk data for the indexing chapter: ~20k customers, 200k orders, ~500k items.
-- Takes a few seconds. Deterministic thanks to setseed().
SET search_path = shop;
SELECT setseed(0.42);

INSERT INTO customer (email, full_name, city, created_at)
SELECT 'user' || g || '@example.com',
       'User ' || g,
       (ARRAY['Dhaka','Chattogram','Sylhet','Khulna','Rajshahi','Barishal'])[1 + (g % 6)],
       timestamptz '2025-01-01' + (g % 700) * interval '1 day'
FROM generate_series(1, 20000) AS g;

INSERT INTO orders (customer_id, status, ordered_at)
SELECT b.first_id + (random() * 19999)::int,
       (ARRAY['pending','paid','shipped','delivered','delivered','delivered','cancelled'])[1 + (random() * 6)::int]::order_status,
       timestamptz '2025-01-01' + random() * interval '700 days'
FROM generate_series(1, 200000)
CROSS JOIN (SELECT min(customer_id) AS first_id FROM customer WHERE email LIKE 'user%@example.com') b;

INSERT INTO order_item (order_id, product_id, quantity, unit_price)
SELECT o.order_id, p.product_id, 1 + (random() * 3)::int, p.price
FROM orders o
CROSS JOIN LATERAL (
  SELECT product_id, price FROM product
  WHERE product_id <> 8 ORDER BY random() + o.order_id * 0 LIMIT 1 + (o.order_id % 3)
) p
WHERE o.order_id > 8
ON CONFLICT DO NOTHING;

ANALYZE;
