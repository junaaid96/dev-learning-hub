-- Deterministic seed data: small hand-written rows you can reason about,
-- plus a bulk generator (run 05_bulk.sql) for the indexing chapter.
SET search_path = shop;

INSERT INTO category (name, parent_id) VALUES
  ('Electronics', NULL),        -- 1
  ('Phones', 1),                -- 2
  ('Laptops', 1),               -- 3
  ('Books', NULL),              -- 4
  ('Programming', 4),           -- 5
  ('Home', NULL);               -- 6

INSERT INTO customer (email, full_name, city, country, created_at) VALUES
  ('rahim@example.com',  'Rahim Uddin',    'Dhaka',      'BD', '2026-01-05 10:00+06'),  -- 1
  ('karim@example.com',  'Karim Ahmed',    'Chattogram', 'BD', '2026-01-20 12:30+06'),  -- 2
  ('nusrat@example.com', 'Nusrat Jahan',   'Dhaka',      'BD', '2026-02-11 09:15+06'),  -- 3
  ('anika@example.com',  'Anika Rahman',   'Sylhet',     'BD', '2026-03-02 18:45+06'),  -- 4
  ('arjun@example.com',  'Arjun Mehta',    'Kolkata',    'IN', '2026-03-15 08:00+06'),  -- 5
  ('sara@example.com',   'Sara Khan',      'Dhaka',      'BD', '2026-04-01 21:10+06');  -- 6 (never orders)

INSERT INTO product (sku, name, category_id, price, stock, attributes) VALUES
  ('PH-001', 'Pixel 10',              2, 89999.00, 15, '{"color": "obsidian", "storage_gb": 256}'),  -- 1
  ('PH-002', 'Galaxy A57',            2, 42999.00, 40, '{"color": "blue", "storage_gb": 128}'),      -- 2
  ('LP-001', 'ThinkPad X1 Carbon',    3, 215000.00, 5, '{"ram_gb": 32, "cpu": "Core Ultra 7"}'),     -- 3
  ('LP-002', 'MacBook Air 13 M4',     3, 145000.00, 8, '{"ram_gb": 16, "cpu": "M4"}'),               -- 4
  ('BK-001', 'Designing Data-Intensive Applications', 5, 4200.00, 30, '{"edition": 2}'),             -- 5
  ('BK-002', 'Clean Code',            5, 2800.00, 25, '{"edition": 1}'),                             -- 6
  ('HM-001', 'Desk Lamp',             6, 1500.00, 100, '{"color": "white"}'),                        -- 7
  ('HM-002', 'Office Chair',          6, 18500.00, 0, '{"color": "black"}');                         -- 8 (out of stock, never sold)

INSERT INTO orders (customer_id, status, ordered_at, shipped_at) VALUES
  (1, 'delivered', '2026-02-01 11:00+06', '2026-02-02 10:00+06'),   -- 1
  (1, 'delivered', '2026-03-10 15:20+06', '2026-03-11 09:00+06'),   -- 2
  (2, 'shipped',   '2026-03-12 13:05+06', '2026-03-13 16:00+06'),   -- 3
  (3, 'paid',      '2026-04-02 19:40+06', NULL),                    -- 4
  (3, 'cancelled', '2026-04-05 10:10+06', NULL),                    -- 5
  (4, 'delivered', '2026-04-20 08:30+06', '2026-04-21 12:00+06'),   -- 6
  (5, 'pending',   '2026-05-01 22:00+06', NULL),                    -- 7
  (1, 'paid',      '2026-05-03 09:00+06', NULL);                    -- 8

INSERT INTO order_item (order_id, product_id, quantity, unit_price) VALUES
  (1, 1, 1, 89999.00), (1, 5, 1, 4200.00),
  (2, 6, 2, 2800.00),  (2, 7, 1, 1500.00),
  (3, 2, 1, 42999.00),
  (4, 4, 1, 145000.00), (4, 5, 1, 4200.00),
  (5, 3, 1, 215000.00),
  (6, 7, 4, 1500.00),  (6, 6, 1, 2800.00),
  (7, 2, 2, 41999.00),                       -- discounted price at purchase time
  (8, 5, 1, 4000.00);

INSERT INTO payment (order_id, amount, method, paid_at) VALUES
  (1, 94199.00,  'card',  '2026-02-01 11:01+06'),
  (2, 7100.00,   'bkash', '2026-03-10 15:21+06'),
  (3, 42999.00,  'card',  '2026-03-12 13:06+06'),
  (4, 149200.00, 'card',  '2026-04-02 19:41+06'),
  (6, 8800.00,   'cod',   '2026-04-21 12:00+06'),
  (8, 4000.00,   'bkash', '2026-05-03 09:01+06');

INSERT INTO review (product_id, customer_id, rating, body) VALUES
  (1, 1, 5, 'Great camera'),
  (5, 1, 5, 'Must read for backend engineers'),
  (6, 1, 4, 'Good, a bit dated'),
  (2, 2, 4, NULL),
  (4, 3, 5, 'Silent and fast'),
  (7, 4, 3, 'Too bright');

INSERT INTO wallet (customer_id, balance) VALUES (1, 5000.00), (2, 1000.00), (3, 0.00);
