# 6. Transactions & isolation

A **transaction** groups statements into one unit that either fully happens or not at all. It is what lets you move money between wallets, reserve the last item in stock, or create an order with its items without ever leaving the database half-updated.

## ACID

| Property | Promise | How PostgreSQL delivers it |
|---|---|---|
| **Atomicity** | all or nothing | uncommitted changes are invisible and discarded on `ROLLBACK` or crash |
| **Consistency** | constraints hold before and after | `CHECK`, `FK`, `UNIQUE`, triggers (deferrable constraints are checked at commit) |
| **Isolation** | concurrent transactions don't see each other's half-done work | MVCC snapshots + locks; strength set by the isolation level |
| **Durability** | committed means survives a crash | write-ahead log (WAL) flushed to disk on commit |

```sql
BEGIN;
UPDATE wallet SET balance = balance - 1500 WHERE customer_id = 1;   -- Rahim pays
UPDATE wallet SET balance = balance + 1500 WHERE customer_id = 2;   -- Karim receives
COMMIT;   -- both happen, or (on error / ROLLBACK) neither does
```

If Rahim's balance were too low, the `CHECK (balance >= 0)` constraint raises an error, the transaction is aborted, and Karim's credit never becomes visible.

### Savepoints

```sql
BEGIN;
INSERT INTO orders (customer_id) VALUES (2) RETURNING order_id;     -- say 9
SAVEPOINT add_items;
INSERT INTO order_item VALUES (9, 8, 1, 18500);                      -- the chair: app then finds stock = 0
ROLLBACK TO SAVEPOINT add_items;                                     -- undo only the item
INSERT INTO order_item VALUES (9, 7, 1, 1500);
COMMIT;
```

## MVCC: how PostgreSQL avoids readers blocking writers

PostgreSQL never overwrites a row in place. An `UPDATE` writes a **new row version** and marks the old one as expired by the updating transaction. Each transaction reads from a **snapshot**: the set of transactions that were committed when the snapshot was taken.

```mermaid
sequenceDiagram
  participant A as Tx A (reader)
  participant DB as orders row 4
  participant B as Tx B (writer)
  A->>DB: BEGIN #59; SELECT status → 'paid' (version 1)
  B->>DB: BEGIN #59; UPDATE status = 'shipped' (creates version 2)
  A->>DB: SELECT status → still 'paid' (v2 not committed)
  B->>DB: COMMIT
  A->>DB: SELECT status → 'shipped' in READ COMMITTED,<br/>'paid' in REPEATABLE READ
```

Consequences:

- **Readers never block writers and writers never block readers.** Only writers to the same row wait for each other.
- Old row versions ("dead tuples") pile up until **VACUUM** reclaims them (autovacuum does it automatically; chapter 7).
- Long-running transactions keep old versions alive and cause **table bloat**. Never leave a transaction open while waiting for a user or an HTTP call.

## Concurrency anomalies

| Anomaly | What happens | Example |
|---|---|---|
| **Dirty read** | read another transaction's uncommitted change | (impossible in PostgreSQL) |
| **Non-repeatable read** | re-reading a row returns different data | price changes between two reads in one report |
| **Phantom read** | re-running a query returns new rows | a new order appears in the second `count(*)` |
| **Lost update** | two read-modify-write cycles overwrite each other | two clerks both decrement stock from 5 to 4 |
| **Write skew** | two transactions each check a condition, then write different rows, together breaking a rule | two doctors both go off call because each saw the other on call |

## Isolation levels (PostgreSQL behaviour)

| Level | Dirty read | Non-repeatable | Phantom | Lost update | Write skew | Notes |
|---|---|---|---|---|---|---|
| Read uncommitted | ✗ | possible | possible | possible | possible | behaves like Read committed in PostgreSQL |
| **Read committed** (default) | ✗ | possible | possible | possible | possible | each *statement* gets a fresh snapshot |
| **Repeatable read** | ✗ | ✗ | ✗ | ✗ (error) | possible | one snapshot for the whole transaction; concurrent update of the same row → `could not serialize access` |
| **Serializable** | ✗ | ✗ | ✗ | ✗ | ✗ | SSI: detects dangerous patterns and aborts one transaction with SQLSTATE `40001` |

(✗ = prevented.) The SQL standard only says what each level must *prevent*; PostgreSQL is stricter than required at Repeatable Read (no phantoms).

::: tip Serializable needs retries
At `REPEATABLE READ` and `SERIALIZABLE` your code must catch serialization failures (`40001`) and deadlocks (`40P01`) and **retry the whole transaction**. Most frameworks (Spring `@Retryable`, Django, SQLAlchemy) make this a few lines.
:::

## The lost update, and four ways to fix it

Two requests buy the last Galaxy A57 units at the same time:

```mermaid
sequenceDiagram
  participant A as Request A
  participant DB as product.stock (= 1)
  participant B as Request B
  A->>DB: SELECT stock → 1
  B->>DB: SELECT stock → 1
  A->>DB: UPDATE stock = 0 (app computed 1 - 1)
  B->>DB: UPDATE stock = 0 (app computed 1 - 1)
  Note over A,B: two items sold, one in stock: oversold!
```

**Fix 1: atomic update in SQL (best when possible)**

```sql
UPDATE product SET stock = stock - 1
WHERE product_id = 2 AND stock >= 1
RETURNING stock;            -- 0 rows returned = sold out
```

The row lock taken by the first `UPDATE` makes the second wait, then re-check `stock >= 1` against the new value. The `CHECK (stock >= 0)` constraint is a safety net.

**Fix 2: pessimistic locking with `SELECT … FOR UPDATE`**

```sql
BEGIN;
SELECT stock FROM product WHERE product_id = 2 FOR UPDATE;   -- others wait here
-- application logic, e.g. validate a voucher
UPDATE product SET stock = stock - 1 WHERE product_id = 2;
COMMIT;
```

**Fix 3: optimistic locking with a version column**

```sql
ALTER TABLE product ADD COLUMN version int NOT NULL DEFAULT 0;
-- read: SELECT stock, version FROM product WHERE product_id = 2;   → (1, 7)
UPDATE product SET stock = 0, version = version + 1
WHERE product_id = 2 AND version = 7;   -- 0 rows updated → someone else won; reload and retry
```

No locks are held between read and write, which suits web forms where a user edits for minutes. JPA's `@Version` and Django's `F()`/conditional updates implement this pattern.

**Fix 4: run at `SERIALIZABLE` and retry on `40001`.** Simplest to reason about, costs some throughput.

| Approach | Holds locks | Best for |
|---|---|---|
| Atomic `UPDATE … WHERE` | for one statement | counters, stock, balances |
| `FOR UPDATE` | until commit | short multi-step logic on a row |
| Optimistic version | none | long "think time", low contention |
| Serializable | predicate tracking | complex invariants across rows |

## Job queues with SKIP LOCKED

```sql
-- Many workers can run this concurrently; each grabs a different job without blocking
BEGIN;
SELECT job_id, payload FROM job
WHERE status = 'queued'
ORDER BY created_at
FOR UPDATE SKIP LOCKED
LIMIT 1;
-- process, then:
UPDATE job SET status = 'done' WHERE job_id = $1;
COMMIT;
```

This is how libraries such as Solid Queue, Oban, pg-boss and River build reliable queues on plain PostgreSQL.

## Deadlocks

```mermaid
sequenceDiagram
  participant A as Tx A
  participant B as Tx B
  A->>A: lock wallet 1
  B->>B: lock wallet 2
  A--xB: wants wallet 2 (waits for B)
  B--xA: wants wallet 1 (waits for A)
  Note over A,B: cycle → PostgreSQL aborts one (40P01) after deadlock_timeout (1 s)
```

Prevent them by **locking rows in a consistent order** (e.g. always the lower `customer_id` first), keeping transactions short, and retrying on `40P01`.

```sql
-- transfer that always locks in id order
SELECT * FROM wallet WHERE customer_id IN (1, 2) ORDER BY customer_id FOR UPDATE;
```

## Transactions in application code

```python
# Python / psycopg 3: the connection context manager commits or rolls back
with psycopg.connect(DSN) as conn:
    with conn.transaction():
        conn.execute("UPDATE wallet SET balance = balance - %s WHERE customer_id = %s", (1500, 1))
        conn.execute("UPDATE wallet SET balance = balance + %s WHERE customer_id = %s", (1500, 2))
```

```java
// Spring Boot: one transaction per service method; rolled back on RuntimeException
@Transactional
public void transfer(long from, long to, BigDecimal amount) {
    walletRepository.debit(from, amount);   // UPDATE ... WHERE balance >= :amount
    walletRepository.credit(to, amount);
}
```

## Common pitfalls

- Doing network calls (payment gateway, email) **inside** a database transaction: locks and snapshots are held for seconds. Use the **outbox pattern**: write an `outbox` row in the same transaction, send it afterwards.
- Read-modify-write in application code without a lock, version or atomic update.
- Assuming the default isolation level prevents write skew.
- Not retrying serialization failures and deadlocks.
- `idle in transaction` sessions from forgotten commits (set `idle_in_transaction_session_timeout`).

## Exercises

1. Write a single SQL statement that transfers 500 from wallet 1 to wallet 2 only if wallet 1 has enough money.
2. Two doctors (`on_call` table) may go off call only if at least one other doctor stays on call. Show why `READ COMMITTED` allows both to leave, and how to prevent it.

::: details Solutions
```sql
-- 1: a data-modifying CTE runs both updates in one statement (atomic)
WITH debit AS (
  UPDATE wallet SET balance = balance - 500
  WHERE customer_id = 1 AND balance >= 500
  RETURNING customer_id
)
UPDATE wallet SET balance = balance + 500
WHERE customer_id = 2 AND EXISTS (SELECT 1 FROM debit);
```
2. Each transaction runs `SELECT count(*) FROM on_call WHERE on_duty` (sees 2), then updates **its own** row. The rows do not overlap, so neither waits: classic write skew, and both commit leaving 0 doctors. Fixes: run both at `SERIALIZABLE` (one gets `40001`), or lock the rows being counted with `SELECT … FROM on_call WHERE on_duty FOR UPDATE`, or materialize the rule in a single row both must update (a `shift` row with a counter).
:::

## Interview questions

::: details Explain ACID.
Atomicity (all or nothing), Consistency (constraints always hold), Isolation (concurrent transactions don't interfere beyond what the isolation level allows), Durability (committed data survives crashes, via the write-ahead log).
:::

::: details What isolation level does PostgreSQL use by default and what can go wrong?
Read Committed. Each statement sees data committed before it began, so non-repeatable reads, phantoms, lost updates (with read-modify-write in the app) and write skew are possible.
:::

::: details Optimistic vs pessimistic locking?
Pessimistic locks the row up front (`SELECT … FOR UPDATE`) so others wait; good for high contention and short transactions. Optimistic reads without locking and checks a version column on write, retrying on conflict; good for low contention and long think times.
:::

::: details What is MVCC?
Multi-version concurrency control: writes create new row versions instead of overwriting, and each transaction reads a consistent snapshot. Readers and writers don't block each other; old versions are cleaned by VACUUM.
:::

::: details How do you prevent deadlocks?
Acquire locks in a consistent global order, keep transactions short, avoid user/network waits inside transactions, use appropriate indexes so updates lock fewer rows, and retry the victim transaction on deadlock errors.
:::
