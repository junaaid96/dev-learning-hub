# SQL & Database Design (PostgreSQL 18)

Learn relational databases the way you use them at work: model a real domain, protect it with constraints, query it with joins, CTEs and window functions, make it fast with the right indexes, and keep it correct under concurrency with transactions.

Every chapter uses the same **ShopWise** e-commerce database. You build it with three scripts, run every query yourself, and `sql/04_checks.sql` asserts the expected results so CI proves the examples are right.

```mermaid
erDiagram
  CUSTOMER ||--o{ ORDERS : places
  CUSTOMER ||--o| WALLET : has
  CUSTOMER ||--o{ REVIEW : writes
  ORDERS ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : "sold as"
  PRODUCT ||--o{ REVIEW : receives
  CATEGORY ||--o{ PRODUCT : groups
  CATEGORY ||--o{ CATEGORY : "parent of"
  ORDERS ||--o| PAYMENT : "paid by"
```

## Chapters

| # | Chapter | You will learn |
|---|---|---|
| 1 | [Relational modelling](01-relational-modeling.md) | entities, keys, relationships, data types, constraints, ER diagrams |
| 2 | [Normalization](02-normalization.md) | anomalies, 1NF → BCNF with worked examples, when to denormalize |
| 3 | [Querying & joins](03-querying-joins.md) | SELECT pipeline, every join type, anti/semi joins, NULL traps |
| 4 | [Aggregation, CTEs & window functions](04-aggregation-window-ctes.md) | GROUP BY/HAVING, FILTER, recursive CTEs, ranking, running totals, top-N per group |
| 5 | [Indexing & EXPLAIN](05-indexing-explain.md) | B-tree internals, composite/partial/expression/covering/GIN indexes, reading real plans |
| 6 | [Transactions & isolation](06-transactions-isolation.md) | ACID, MVCC, anomalies, isolation levels, locking, deadlocks, optimistic locking |
| 7 | [Migrations, operations & scaling](07-migrations-operations.md) | zero-downtime migrations, pooling, backups, replication, partitioning, VACUUM |
| 8 | [Interview questions](08-interview-qa.md) | 35 questions with answers, plus 10 SQL coding drills |

## Run it

```bash
# Option A: Docker (no local install)
docker run -d --name shopwise -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:18
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres ./sql/run.sh

# Option B: an existing PostgreSQL 18
DATABASE_URL=postgres://you@localhost:5432/yourdb ./sql/run.sh

# Add ~200k orders / ~400k order items for the indexing chapter
DATABASE_URL=... ./sql/run.sh --bulk

# Explore interactively
psql "$DATABASE_URL" -c 'SET search_path = shop' -c '\dt'
```

| File | Purpose |
|---|---|
| [`sql/01_schema.sql`](sql/01_schema.sql) | tables, constraints, indexes, an enum and a view |
| [`sql/02_seed.sql`](sql/02_seed.sql) | small, hand-written data you can reason about (6 customers, 8 products, 8 orders) |
| [`sql/03_queries.sql`](sql/03_queries.sql) | every query from chapters 3–4, with expected results in comments |
| [`sql/04_checks.sql`](sql/04_checks.sql) | assertions run in CI (results + constraints really reject bad data) |
| [`sql/05_bulk.sql`](sql/05_bulk.sql) | deterministic bulk data for realistic `EXPLAIN ANALYZE` numbers |
| [`sql/run.sh`](sql/run.sh) | builds everything and runs the checks |

## The seed data at a glance

| order | customer | status | items | total (BDT) |
|---|---|---|---|---|
| 1 | Rahim | delivered | Pixel 10, DDIA book | 94 199 |
| 2 | Rahim | delivered | 2 × Clean Code, Desk Lamp | 7 100 |
| 3 | Karim | shipped | Galaxy A57 | 42 999 |
| 4 | Nusrat | paid | MacBook Air, DDIA | 149 200 |
| 5 | Nusrat | cancelled | ThinkPad X1 | 215 000 |
| 6 | Anika | delivered | 4 × Desk Lamp, Clean Code | 8 800 |
| 7 | Arjun | pending | 2 × Galaxy A57 (discounted) | 83 998 |
| 8 | Rahim | paid | DDIA (discounted) | 4 000 |

Sara never ordered, and the Office Chair never sold: both are deliberate, so anti-joins have something to find.
