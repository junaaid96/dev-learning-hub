-- ShopWise: a small but realistic e-commerce schema used by every chapter.
-- PostgreSQL 18. Run with:  psql -v ON_ERROR_STOP=1 -f 01_schema.sql
DROP SCHEMA IF EXISTS shop CASCADE;
CREATE SCHEMA shop;
SET search_path = shop;

-- Lookup / reference data ---------------------------------------------------
CREATE TABLE category (
  category_id  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         text NOT NULL UNIQUE,
  parent_id    integer REFERENCES category (category_id)   -- self-reference: a category tree
);

-- Core entities ---------------------------------------------------------------
CREATE TABLE customer (
  customer_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email        text NOT NULL,
  full_name    text NOT NULL,
  city         text NOT NULL,
  country      char(2) NOT NULL DEFAULT 'BD',
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_email_format CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
-- case-insensitive uniqueness: an expression index, not a plain UNIQUE column
CREATE UNIQUE INDEX customer_email_lower_uq ON customer (lower(email));

CREATE TABLE product (
  product_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku          text NOT NULL UNIQUE,
  name         text NOT NULL,
  category_id  integer NOT NULL REFERENCES category (category_id),
  price        numeric(10,2) NOT NULL CHECK (price >= 0),   -- money: numeric, never float
  stock        integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  attributes   jsonb NOT NULL DEFAULT '{}'::jsonb,           -- semi-structured extras (colour, size, ...)
  is_active    boolean NOT NULL DEFAULT true
);
CREATE INDEX product_category_idx ON product (category_id);
CREATE INDEX product_attributes_gin ON product USING gin (attributes);

CREATE TYPE order_status AS ENUM ('pending', 'paid', 'shipped', 'delivered', 'cancelled');

CREATE TABLE orders (
  order_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  bigint NOT NULL REFERENCES customer (customer_id),
  status       order_status NOT NULL DEFAULT 'pending',
  ordered_at   timestamptz NOT NULL DEFAULT now(),
  shipped_at   timestamptz,
  CONSTRAINT shipped_after_ordered CHECK (shipped_at IS NULL OR shipped_at >= ordered_at)
);
-- foreign keys are NOT indexed automatically in PostgreSQL: index the ones you join/filter on
CREATE INDEX orders_customer_idx ON orders (customer_id, ordered_at DESC);

-- Junction table between orders and products (many-to-many with attributes)
CREATE TABLE order_item (
  order_id     bigint  NOT NULL REFERENCES orders (order_id) ON DELETE CASCADE,
  product_id   bigint  NOT NULL REFERENCES product (product_id),
  quantity     integer NOT NULL CHECK (quantity > 0),
  unit_price   numeric(10,2) NOT NULL CHECK (unit_price >= 0),  -- price at purchase time (history!)
  PRIMARY KEY (order_id, product_id)
);
CREATE INDEX order_item_product_idx ON order_item (product_id);

CREATE TABLE payment (
  payment_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     bigint NOT NULL UNIQUE REFERENCES orders (order_id),   -- 1:1 with orders
  amount       numeric(12,2) NOT NULL CHECK (amount > 0),
  method       text NOT NULL CHECK (method IN ('card', 'bkash', 'cod')),
  paid_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE review (
  review_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id   bigint NOT NULL REFERENCES product (product_id),
  customer_id  bigint NOT NULL REFERENCES customer (customer_id),
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body         text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, customer_id)                  -- one review per customer per product
);

-- A bank-style table for the transactions chapter
CREATE TABLE wallet (
  customer_id  bigint PRIMARY KEY REFERENCES customer (customer_id),
  balance      numeric(12,2) NOT NULL CHECK (balance >= 0)
);

-- A reporting view: one row per order with its total
CREATE VIEW order_total AS
SELECT o.order_id, o.customer_id, o.status, o.ordered_at,
       sum(oi.quantity * oi.unit_price)::numeric(12,2) AS total
FROM orders o
JOIN order_item oi USING (order_id)
GROUP BY o.order_id;
