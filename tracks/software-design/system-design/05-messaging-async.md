# 5. Messaging & async processing

Not everything must happen while the user waits. Sending the confirmation email, generating a PDF invoice, resizing images, updating search indexes and notifying the warehouse can all happen **after** the HTTP response.

```mermaid
sequenceDiagram
  participant U as User
  participant API as Orders API
  participant DB as Database
  participant Q as Queue / log
  participant E as Email worker
  participant W as Warehouse service
  U->>API: POST /orders
  API->>DB: insert order + outbox row (one transaction)
  API-->>U: 201 Created (in ~50 ms)
  DB-->>Q: relay publishes OrderPlaced
  Q-->>E: OrderPlaced
  E->>E: send email (retries on failure)
  Q-->>W: OrderPlaced
  W->>W: reserve stock
```

Benefits: lower latency for users, **decoupling** (the warehouse can be down without breaking checkout), **load levelling** (a spike of 10 000 orders/minute is processed at the workers' pace), and independent scaling.

## Queues vs logs

| | Message queue | Event log / stream |
|---|---|---|
| Examples | RabbitMQ, Amazon SQS, Google Pub/Sub, Redis lists | Apache Kafka, Redpanda, Amazon Kinesis, Redis Streams, Pulsar |
| Model | message delivered to one consumer, deleted after ack | append-only log; consumers track their offset |
| Replay | no (once acked, gone) | yes, re-read from any offset within retention |
| Ordering | per queue (FIFO variants) | per partition |
| Many independent consumers | via fan-out exchanges/topics | natural: each consumer group reads the whole log |
| Best for | task distribution (send email, resize image) | event streaming, analytics, event sourcing, CDC, high throughput |

### Kafka in one picture

```mermaid
flowchart LR
  P1[Producer: orders API] -->|key = order_id| T
  subgraph T["Topic: order-events (3 partitions)"]
    p0[Partition 0: o1 o4 o7 …]
    p1[Partition 1: o2 o5 …]
    p2[Partition 2: o3 o6 …]
  end
  p0 --> C1[Group billing: consumer A]
  p1 --> C2[Group billing: consumer B]
  p2 --> C2
  p0 & p1 & p2 --> C3[Group analytics: consumer X]
```

- Messages with the same key go to the same partition → **ordered per key** (all events of order 42 are in order).
- Within a consumer group each partition is read by one consumer → partitions = maximum parallelism.
- Retention is time/size based (e.g. 7 days) or compacted (keep the latest value per key).

## Delivery guarantees

| Guarantee | Meaning | Reality |
|---|---|---|
| At most once | may lose, never duplicates | ack before processing |
| **At least once** | never lose, may duplicate | the practical default: ack after processing |
| Exactly once | each effect once | only within a closed system (Kafka transactions); end to end you build it from at-least-once + **idempotent consumers** |

### Idempotent consumers

```python
def handle_order_placed(event: dict) -> None:
    with db.transaction():
        inserted = db.execute(
            "INSERT INTO processed_events (event_id) VALUES (%s) ON CONFLICT DO NOTHING",
            (event["event_id"],),
        ).rowcount
        if not inserted:
            return                                  # duplicate delivery → already handled
        db.execute("UPDATE stock SET reserved = reserved + %s WHERE sku = %s",
                   (event["qty"], event["sku"]))
```

Natural idempotency also works: `SET status = 'shipped'` is idempotent; `balance = balance - 10` is not.

## The dual-write problem and the outbox pattern

```python
# ❌ two systems, no shared transaction: if the publish fails (or the process crashes
# between the two lines), the order exists but nobody is ever told
db.insert(order); db.commit()
broker.publish("OrderPlaced", order)
```

**Transactional outbox:** write the event into an `outbox` table in the **same** database transaction as the business change; a relay (polling, or CDC with Debezium reading the WAL) publishes outbox rows to the broker and marks them sent. Delivery becomes at-least-once, so consumers must be idempotent.

```sql
BEGIN;
INSERT INTO orders (id, customer_id, total) VALUES (1042, 7, 5315);
INSERT INTO outbox (aggregate_id, type, payload) VALUES (1042, 'OrderPlaced', '{"order_id":1042,"total":5315}');
COMMIT;
```

## Retries, dead letters, back-pressure

- **Retry with exponential backoff and jitter**: 1 s, 2 s, 4 s, 8 s… ± random, capped. Without jitter, all failed messages retry in synchronized waves.
- **Dead-letter queue (DLQ)**: after N attempts move the message aside, alert, inspect, replay after fixing.
- **Poison messages** (always fail: bad payload) must not block a partition forever: DLQ them.
- **Back-pressure**: bounded queues and consumer concurrency limits; scale consumers on queue depth/lag; producers get 429/slow-down when the system is saturated.
- Monitor **consumer lag** (Kafka) or **age of oldest message** (SQS): the key health metric.

## Distributed transactions: sagas

Placing an order may touch payments, inventory and shipping, each with its own database. Two-phase commit across services is fragile and blocks, so instead use a **saga**: a sequence of local transactions, each with a **compensating action**.

```mermaid
flowchart LR
  A[Create order PENDING] --> B[Charge payment]
  B -->|ok| C[Reserve stock]
  C -->|ok| D[Order CONFIRMED]
  C -->|out of stock| CB[Refund payment] --> CA[Order CANCELLED]
  B -->|declined| CA
```

| Style | How | Trade-off |
|---|---|---|
| Choreography | services react to each other's events | no central coordinator; flow hard to see |
| Orchestration | a coordinator (or a workflow engine: Temporal, AWS Step Functions, Camunda) tells each step what to do | explicit flow, easier to monitor; one more component |

## Exercises

1. A signup endpoint takes 2.5 s because it sends a welcome email, creates a Stripe customer and posts to Slack synchronously. Redesign it.
2. Your consumer sometimes processes the same "payment captured" event twice, sending two receipts. Fix it.
3. Kafka topic with 6 partitions and 10 consumers in one group: how many are busy? What if ordering per user matters?

::: details Solutions
1. Create the user and an outbox event in one transaction, return 201 immediately; workers consume `UserSignedUp` to send the email, create the Stripe customer (with an idempotency key) and post to Slack, each with retries and a DLQ.
2. Make the consumer idempotent: record processed event IDs (unique constraint) in the same transaction as the side effect's record, or use an idempotency key on the email provider.
3. Only 6 are busy (one per partition); 4 sit idle. Use `user_id` as the message key so each user's events land in one partition and stay ordered; increase partitions if more parallelism is needed (planned up-front, since repartitioning changes key placement).
:::

## Interview questions

::: details Why use a message queue?
Decoupling, async processing to reduce latency, absorbing spikes (load levelling), retries, and independent scaling of producers and consumers.
:::

::: details Kafka vs RabbitMQ?
Kafka is a partitioned, replayable log built for high-throughput event streams and multiple consumer groups; RabbitMQ is a broker with flexible routing for task queues, where messages are removed after acknowledgement.
:::

::: details What is the outbox pattern?
Writing events to an outbox table in the same transaction as the state change, then publishing them asynchronously, to avoid the dual-write problem.
:::

::: details What is a saga?
A sequence of local transactions across services, with compensating actions to undo completed steps when a later step fails.
:::
