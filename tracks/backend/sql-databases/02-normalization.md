# 2. Normalization

Normalization is a set of rules for splitting data into tables so that **each fact is stored once**. The goal is not academic purity: it is to make inconsistent data impossible.

## The problem: one big spreadsheet

A shop starts with one sheet:

| order_id | order_date | customer_email | customer_name | customer_city | products | product_prices | category |
|---|---|---|---|---|---|---|---|
| 1 | 2026-02-01 | rahim@example.com | Rahim Uddin | Dhaka | Pixel 10, DDIA | 89999, 4200 | Phones, Books |
| 2 | 2026-03-10 | rahim@example.com | Rahim Uddin | Dhaka | Clean Code | 2800 | Books |
| 3 | 2026-03-12 | karim@example.com | Karim Ahmed | Chattogram | Galaxy A57 | 42999 | Phones |

It has all three classic **anomalies**:

| Anomaly | What goes wrong here |
|---|---|
| **Update** | Rahim moves to Sylhet. You must change every one of his rows; miss one and he lives in two cities. |
| **Insert** | You cannot add a new product until someone orders it (there is no row to put it on). |
| **Delete** | Delete order 3 and you lose the only record that Karim exists. |

## Functional dependencies (the idea behind every normal form)

`A → B` ("A determines B") means: two rows with the same A always have the same B.

- `customer_email → customer_name, customer_city`
- `product → price, category`
- `order_id → order_date, customer_email`
- `(order_id, product) → quantity`

Normalization moves each dependency into a table whose key is the left-hand side.

## 1NF: atomic values, no repeating groups

Each cell holds one value; no lists like `"Pixel 10, DDIA"`.

| order_id | order_date | customer_email | customer_name | customer_city | product | price | category |
|---|---|---|---|---|---|---|---|
| 1 | 2026-02-01 | rahim@… | Rahim Uddin | Dhaka | Pixel 10 | 89999 | Phones |
| 1 | 2026-02-01 | rahim@… | Rahim Uddin | Dhaka | DDIA | 4200 | Books |

Key is now `(order_id, product)`.

## 2NF: no partial dependency on part of a composite key

`order_date` depends on `order_id` alone, and `price` on `product` alone, which is only *part* of the key `(order_id, product)`. Split them out:

```mermaid
flowchart LR
  A["order_line(order_id, product, quantity)"]
  B["orders(order_id, order_date, customer_email, customer_name, customer_city)"]
  C["product(product, price, category)"]
  A --> B
  A --> C
```

## 3NF: no transitive dependency

In `orders`, `order_id → customer_email → customer_name, customer_city`. Name and city depend on the key only *through* email. Move them to `customer`:

- `customer(customer_id, email, name, city)`
- `orders(order_id, order_date, customer_id)`
- `product(product_id, name, price, category_id)` and `category(category_id, name)`
- `order_item(order_id, product_id, quantity, unit_price)`

That is the ShopWise schema. A popular summary of 3NF: **every non-key column depends on the key, the whole key, and nothing but the key.**

## BCNF: every determinant is a candidate key

3NF still allows a rare anomaly when a non-key column determines part of a key. Classic example: a university where *each teacher teaches one course*, and a student takes each course with one teacher.

| student | course | teacher |
|---|---|---|
| Rahim | Databases | Dr. Ahmed |
| Nusrat | Databases | Dr. Ahmed |
| Rahim | Algorithms | Dr. Karim |

Key: `(student, course)`. But `teacher → course`, and `teacher` is not a candidate key. If Dr. Ahmed switches to teaching Networks you must update many rows. BCNF split: `teaches(teacher, course)` and `enrolment(student, teacher)`.

## 4NF and 5NF in one paragraph

4NF removes **independent multi-valued facts** stored together: if an employee has many skills and many languages, `employee_skill_language(emp, skill, language)` forces a cartesian product. Split into `employee_skill` and `employee_language`. 5NF deals with facts that can only be reconstructed from three or more tables; you will rarely meet it outside exams.

## Summary table

| Normal form | Rule | Fixes |
|---|---|---|
| 1NF | atomic values, a key, no repeating groups | lists in cells |
| 2NF | 1NF + no partial dependency on a composite key | product price repeated per order line |
| 3NF | 2NF + no transitive dependency | customer city repeated per order |
| BCNF | every determinant is a candidate key | teacher/course overlap |
| 4NF | no independent multi-valued dependencies | skills × languages explosion |

## When to denormalize (on purpose)

Normalize first; denormalize only for a measured reason, and keep the copy correct automatically.

| Technique | Example | How to keep it correct |
|---|---|---|
| Frozen historical copy | `order_item.unit_price` | it is *supposed* to differ from the current price (not really denormalization) |
| Counter cache | `product.review_count` | trigger, or update in the same transaction as the insert |
| Materialized view | daily revenue dashboard | `REFRESH MATERIALIZED VIEW CONCURRENTLY` on a schedule |
| Read model / search index | product search in OpenSearch | change data capture (outbox + consumer) |
| Pre-joined analytics table | star schema in a warehouse | ETL/ELT job |

```sql
CREATE MATERIALIZED VIEW shop.daily_revenue AS
SELECT date_trunc('day', ordered_at) AS day, sum(total) AS revenue, count(*) AS orders
FROM shop.order_total
WHERE status IN ('paid', 'shipped', 'delivered')
GROUP BY 1;
CREATE UNIQUE INDEX ON shop.daily_revenue (day);           -- required for CONCURRENTLY
REFRESH MATERIALIZED VIEW CONCURRENTLY shop.daily_revenue;  -- readers are not blocked
```

**OLTP vs OLAP.** Transactional systems (orders, payments) favour 3NF: many small writes must stay consistent. Analytical warehouses favour **star schemas** (a fact table such as `fact_sales` surrounded by denormalized dimensions `dim_date`, `dim_product`) because they are read-heavy and rebuilt by batch jobs.

## Exercises

1. A `library_loan(member_id, member_name, book_isbn, book_title, author, loan_date)` table. List the functional dependencies and normalize to 3NF.
2. Is `order_item(order_id, product_id, quantity, unit_price)` in 3NF even though `unit_price` "looks like" it depends on `product_id`?

::: details Solutions
1. FDs: `member_id → member_name`; `book_isbn → book_title, author`; `(member_id, book_isbn, loan_date) → (nothing else)`. Tables: `member(member_id, name)`, `book(isbn, title, author)` (or `author` in its own table if books have several authors), `loan(member_id, isbn, loan_date)` with PK `(member_id, isbn, loan_date)`.
2. Yes. `unit_price` is the price **paid in this order**, a fact about `(order_id, product_id)`, not about the product. Two order lines for the same product can legitimately have different unit prices (see order 7 vs order 3).
:::

## Interview questions

::: details Explain 1NF, 2NF and 3NF in one sentence each.
1NF: atomic values and a key. 2NF: no column depends on only part of a composite key. 3NF: no column depends on another non-key column (no transitive dependencies).
:::

::: details What are update, insert and delete anomalies?
Update: the same fact stored in several rows can be changed in some and not others. Insert: you cannot record a fact without an unrelated one (a product without an order). Delete: removing one fact removes another (deleting the only order deletes the customer).
:::

::: details When would you denormalize?
When a measured read path is too slow or too expensive and caching/indexing is not enough: counters, materialized views, read models, analytics star schemas. Always define how the copy stays consistent (trigger, same transaction, refresh schedule, CDC).
:::

::: details What is the difference between 3NF and BCNF?
BCNF requires every determinant to be a candidate key. 3NF allows a dependency `X → A` where A is part of a candidate key. The difference only shows up with overlapping composite candidate keys.
:::
