-- Self-checking assertions: CI runs this after 01_schema + 02_seed. Any failure aborts with an error.
SET search_path = shop;
DO $$
DECLARE v numeric; t text;
BEGIN
  SELECT sum(total) INTO v FROM order_total WHERE status IN ('paid','shipped','delivered');
  ASSERT v = 306298, format('revenue should be 306298, got %s', v);

  SELECT sum(amount) INTO v FROM payment;
  ASSERT v = 306298, 'payments must match revenue';

  SELECT string_agg(full_name, ',') INTO t FROM customer c
  WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);
  ASSERT t = 'Sara Khan', format('never ordered: %s', t);

  SELECT string_agg(p.name, ',') INTO t FROM product p
  LEFT JOIN order_item oi USING (product_id) WHERE oi.product_id IS NULL;
  ASSERT t = 'Office Chair', format('never sold: %s', t);

  SELECT total INTO v FROM order_total WHERE order_id = 7;
  ASSERT v = 83998, 'order 7 uses the discounted unit price';

  -- window function: Rahim's running total after his third non-cancelled order
  SELECT max(rt) INTO v FROM (
    SELECT sum(total) OVER (PARTITION BY customer_id ORDER BY ordered_at) AS rt
    FROM order_total WHERE customer_id = 1 AND status <> 'cancelled') x;
  ASSERT v = 105299, format('running total %s', v);

  -- ranking
  SELECT c.full_name INTO t FROM order_total o JOIN customer c USING (customer_id)
  WHERE o.status IN ('paid','shipped','delivered')
  GROUP BY c.full_name ORDER BY sum(o.total) DESC LIMIT 1;
  ASSERT t = 'Nusrat Jahan', format('top spender %s', t);

  -- recursive CTE depth
  WITH RECURSIVE tree AS (
    SELECT category_id, 0 AS depth FROM category WHERE parent_id IS NULL
    UNION ALL SELECT c.category_id, t.depth + 1 FROM category c JOIN tree t ON c.parent_id = t.category_id)
  SELECT count(*) FILTER (WHERE depth = 1) INTO v FROM tree;
  ASSERT v = 3, 'three child categories';

  -- constraints really protect the data
  BEGIN
    INSERT INTO customer (email, full_name, city) VALUES ('RAHIM@example.com', 'Dup', 'Dhaka');
    RAISE EXCEPTION 'case-insensitive unique email was not enforced';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    UPDATE product SET stock = -1 WHERE product_id = 1;
    RAISE EXCEPTION 'negative stock was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE wallet SET balance = balance - 999999 WHERE customer_id = 1;
    RAISE EXCEPTION 'overdraft was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  RAISE NOTICE 'All ShopWise checks passed';
END $$;
