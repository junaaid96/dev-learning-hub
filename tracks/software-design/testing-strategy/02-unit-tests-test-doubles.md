# 2. Unit tests & test doubles

## Anatomy of a good unit test

```python
def test_coupon_discount_can_remove_free_shipping():
    # Arrange: build the inputs
    items = [LineItem("KB", 5_200, 1)]
    coupon = Coupon("TEN", percent_off=10)
    # Act: one call to the behaviour under test
    q = quote(items, coupon)
    # Assert: check the outcome
    assert q.discount == 520
    assert q.shipping == SHIPPING_FEE
```

The **FIRST** properties: **F**ast (milliseconds), **I**solated (no order dependence, no shared state), **R**epeatable (same result every run: no real clock, network, randomness), **S**elf-validating (pass/fail, no reading logs), **T**imely (written with the code).

### Naming

A test name should tell you what broke without opening the file:

| ❌ | ✅ |
|---|---|
| `test_quote2` | `test_coupon_discount_can_remove_free_shipping` |
| `testCheckout` | `checkout_withDeclinedCard_recordsFailedOrder` (Java `given_when_then` style) |
| `it('works')` | `it('shows the discounted total after applying a coupon')` |

### One behaviour per test

Several asserts are fine when they describe **one** outcome (all fields of a quote). Testing two behaviours in one test hides the second failure and makes the name vague.

## Parametrized tests and boundary values

Instead of copy-pasting tests, list cases in a table:

```python
@pytest.mark.parametrize(
    ("amount", "count", "expected"),
    [
        (FREE_SHIPPING_THRESHOLD - 1, 1, SHIPPING_FEE),   # just below
        (FREE_SHIPPING_THRESHOLD, 1, 0),                  # exactly at
        (FREE_SHIPPING_THRESHOLD + 1, 1, 0),              # just above
        (0, 0, 0),                                        # empty
    ],
)
def test_shipping_boundaries(amount, count, expected):
    assert shipping(amount, count) == expected
```

**Boundary value analysis**: bugs cluster at edges (`>` vs `>=`). For every threshold test below, at, and above. **Equivalence partitioning**: pick one representative per class of inputs (valid, too small, too large, wrong type) instead of 100 similar values.

The same in JUnit 5 and Vitest:

```java
@ParameterizedTest(name = "{0} poisha → shipping {1}")
@CsvSource({ "4999, 600", "5000, 0", "5001, 0" })
void shippingBoundaries(int amount, int expected) {
    assertEquals(expected, Pricing.shipping(amount, 1));
}
```

```ts
import { describe, it, expect } from 'vitest';

describe('shipping', () => {
  it.each([
    [4999, 600],
    [5000, 0],
    [5001, 0],
  ])('%i → %i', (amount, expected) => {
    expect(shipping(amount, 1)).toBe(expected);
  });
});
```

### Testing exceptions

```python
with pytest.raises(PricingError, match="must be"):
    LineItem("X", -1, 1)
```

```java
var ex = assertThrows(PricingException.class, () -> new LineItem("X", -1, 1));
assertThat(ex.getMessage()).contains("must be");
```

## Fixtures

pytest fixtures build reusable, isolated setup. Each test gets fresh instances (function scope by default):

```python
@pytest.fixture
def service(repo, gateway, mailer, clock) -> OrderService:   # fixtures can depend on fixtures
    return OrderService(repo=repo, gateway=gateway, mailer=mailer, clock=clock)

def test_retrying_with_same_idempotency_key_charges_once(service, cart, gateway):
    ...
```

| Scope | Created | Use for |
|---|---|---|
| `function` (default) | per test | anything mutable |
| `module` / `class` | per file / class | expensive read-only setup |
| `session` | once per run | a Docker database container, compiled assets |

JUnit equivalents: `@BeforeEach`, `@BeforeAll`, extensions; Vitest: `beforeEach`, `beforeAll`.

## Test doubles

When the unit under test talks to slow or uncontrollable things (payment providers, email, clocks, databases), replace them with **test doubles**. The vocabulary (Gerard Meszaros, *xUnit Test Patterns*):

| Double | What it does | Example in `tests/doubles.py` | Assert on |
|---|---|---|---|
| **Dummy** | fills a parameter, never really used | `DummyMailer` | nothing |
| **Stub** | returns canned answers | `FixedClock`, `DecliningGateway` | the result of the unit |
| **Spy** | a stub that records how it was called | `SpyMailer.sent` | recorded calls, after the fact |
| **Mock** | pre-programmed with expectations, verifies calls | `unittest.mock.Mock`, Mockito | interactions |
| **Fake** | a working lightweight implementation | `FakeGateway`, `InMemoryOrderRepository` | the result (state) |

```mermaid
flowchart LR
  T[Test] --> S[OrderService]
  S --> R[(OrderRepository)]
  S --> G[PaymentGateway]
  S --> M[Mailer]
  S --> C[Clock]
  R -.unit tests.-> RF[InMemoryOrderRepository fake]
  R -.integration tests.-> RS[SqliteOrderRepository real]
  G -.-> GF[FakeGateway]
  M -.-> MS[SpyMailer]
  C -.-> CS[FixedClock stub]
```

### Making code testable: inject dependencies

```python
# ❌ hard to test: hidden dependencies, real time, real network
def checkout(email, items, token):
    total = quote(items).total
    ref = stripe.PaymentIntent.create(amount=total, ...)   # real charge in tests?!
    send_email(email, ...)                                  # real email
    db.save(Order(created_at=datetime.now(), ...))          # non-deterministic

# ✅ dependencies passed in (constructor injection)
class OrderService:
    def __init__(self, repo, gateway, mailer, clock): ...
```

In Spring this is just constructor injection of interfaces; in tests you pass fakes or `@MockitoBean`s. In TypeScript, pass objects that satisfy an interface.

### Mocks in practice

```python
from unittest.mock import Mock

gateway = Mock()
gateway.charge.return_value = "ch_mock"                    # stub behaviour
gateway.charge.side_effect = PaymentDeclined("no funds")   # or raise
...
gateway.charge.assert_called_once_with(order.total, "tok_visa", "k-9")
gateway.charge.assert_not_called()
```

Use `Mock(spec=PaymentGateway)` or `create_autospec` so calling a method that doesn't exist fails instead of silently passing.

```java
@ExtendWith(MockitoExtension.class)
class OrderServiceTest {
    @Mock PaymentGateway gateway;
    @Mock Mailer mailer;
    InMemoryOrderRepository repo = new InMemoryOrderRepository();
    Clock clock = Clock.fixed(Instant.parse("2026-12-03T04:30:00Z"), ZoneOffset.UTC);

    @Test
    void declinedPaymentRecordsFailedOrder() {
        when(gateway.charge(anyLong(), eq("tok"), anyString())).thenThrow(new PaymentDeclined());
        var service = new OrderService(repo, gateway, mailer, clock);

        var order = service.checkout("a@example.com", cart(), "tok", "k");

        assertThat(order.status()).isEqualTo(Status.PAYMENT_FAILED);
        verify(mailer).send(eq("a@example.com"), eq("Payment failed"), anyString());
    }
}
```

```ts
import { vi, expect, it } from 'vitest';

it('charges once', async () => {
  const gateway = { charge: vi.fn().mockResolvedValue('ch_1') };
  const service = new OrderService(repo, gateway, mailer, clock);
  await service.checkout('a@example.com', cart, 'tok', 'k');
  expect(gateway.charge).toHaveBeenCalledTimes(1);
});
vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-03T04:30:00Z'));   // fake clock
```

### Classicist vs mockist

| | Classicist (Detroit) | Mockist (London) |
|---|---|---|
| Unit | a behaviour, possibly several classes | one class |
| Doubles | only for awkward dependencies (I/O, time) | for every collaborator |
| Verifies | state/results | interactions |
| Risk | broader failures | tests coupled to implementation; refactors break tests |

**Practical rule:** prefer real objects and fakes; mock only at the boundaries of your system (payment, email, external APIs), and verify interactions only when the interaction *is* the behaviour ("we charged the card exactly once", "we did not charge an invalid cart").

### Mocking smells

- Mocking types you don't own (mock your `PaymentGateway` port, not the Stripe SDK). Wrap third-party code in an adapter and test that adapter with integration tests.
- Mocks returning mocks returning mocks: a design problem (Law of Demeter violation).
- Tests that assert the exact sequence of internal calls: they break on every refactor and catch few bugs.
- Patching module internals everywhere (`@patch("shop.orders.datetime")`) instead of injecting a clock.

## Exercises

1. Write parametrized tests for `vat()` covering the rounding rule (half up).
2. `send_welcome_email(user)` calls `datetime.now()` to decide between "Good morning" and "Good evening". Refactor it to be testable and write the two tests.
3. Which double would you use for: (a) a clock, (b) checking an SMS was sent, (c) a repository in 200 service tests, (d) an argument the code path never touches?

::: details Solutions
1. See `test_vat_rounds_half_up` in `examples/tests/test_pricing.py`: `(0,0), (100,15), (10,2) # 1.5 → 2, (3,0) # 0.45 → 0, (4,1) # 0.6 → 1`.
2. Accept a `clock` (or `now: datetime`) parameter: `def greeting(now): return "Good morning" if now.hour < 12 else "Good evening"`; tests pass `datetime(2026,12,3,9)` and `datetime(2026,12,3,19)`, and the boundary `hour == 12`.
3. (a) stub (fixed clock), (b) spy (or a mock), (c) fake (in-memory repository), (d) dummy.
:::

## Interview questions

::: details Mock vs stub vs fake?
A stub returns canned data; a mock additionally verifies it was called as expected; a fake is a simplified working implementation such as an in-memory repository.
:::

::: details When is mocking harmful?
When it couples tests to implementation details, mocks types you don't own, or replaces so much that the test no longer checks real behaviour; prefer fakes and integration tests for adapters.
:::

::: details How do you test code that depends on the current time?
Inject a clock (java.time.Clock, a Clock protocol, Vitest fake timers) and use a fixed time in tests.
:::
