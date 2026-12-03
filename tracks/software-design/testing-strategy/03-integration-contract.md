# 3. Integration & contract tests

Unit tests with fakes prove your logic; they cannot prove that your SQL is valid, your JSON mapping matches the real API, or that the database constraints exist. **Integration tests** run your code against the real thing.

## What to integration-test

| Adapter | Typical bugs only a real dependency reveals |
|---|---|
| Repository / DAO | SQL typos, wrong column mapping, missing indexes/constraints, timezone handling, N+1 queries |
| HTTP API (controller) | routing, serialization, validation errors, status codes, auth filters |
| HTTP client to another service | wrong URL/headers, JSON shape drift, timeouts, retries |
| Message producer/consumer | serialization, topic names, at-least-once duplicates |
| File storage | paths, permissions, encoding |

## Databases: use the real engine

```python
@pytest.fixture
def db(tmp_path):                     # a fresh database file per test, deleted afterwards
    repo = SqliteOrderRepository(str(tmp_path / "shop.db"))
    yield repo
    repo.close()

def test_database_constraints_reject_bad_data(db):
    with pytest.raises(sqlite3.IntegrityError):
        db.add(make_order(total=-1))            # CHECK (total >= 0)
    db.add(make_order(payment_ref="dup"))
    with pytest.raises(sqlite3.IntegrityError):
        db.add(make_order(payment_ref="dup"))   # UNIQUE payment_ref
```

SQLite works for this teaching example. **In production code, test against the same engine you deploy** (PostgreSQL, MySQL): H2 or SQLite stand-ins accept SQL that Postgres rejects and vice versa (JSONB, `ON CONFLICT`, window functions, locking).

### Testcontainers

[Testcontainers](https://testcontainers.com) starts real dependencies in Docker for the duration of a test run (Java, Python, Node, Go, .NET).

```java
@SpringBootTest
@Testcontainers
class OrderRepositoryIT {
    @Container
    @ServiceConnection                       // Spring Boot wires the datasource automatically
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:18-alpine");

    @Autowired OrderRepository repo;

    @Test
    void findsOrdersByCustomerCaseInsensitively() {
        repo.save(new Order("A@Example.com", 1000));
        assertThat(repo.findByCustomerEmailIgnoreCase("a@example.com")).hasSize(1);
    }
}
```

```python
# pip install "testcontainers[postgres]" psycopg
from testcontainers.postgres import PostgresContainer

@pytest.fixture(scope="session")
def pg_url():
    with PostgresContainer("postgres:18-alpine") as pg:   # one container for the whole run
        yield pg.get_connection_url()
```

**Keeping DB tests fast and isolated:**

| Technique | How | Trade-off |
|---|---|---|
| Transaction rollback per test | begin before, rollback after (Spring `@Transactional` tests, Django `TestCase`) | fastest; can't test commit behaviour |
| Truncate tables between tests | `TRUNCATE ... RESTART IDENTITY CASCADE` | simple; slower with many tables |
| Unique data per test | random emails/ids, no cleanup | parallel-safe; DB grows |
| Template database | `CREATE DATABASE test_1 TEMPLATE test_tpl` | very fast fresh DB per worker |

Run migrations (Flyway, Alembic, Django) in the test setup so tests use the real schema.

## API tests

Test the HTTP layer through real routing, serialization and validation, but in-process (no network, no browser):

```python
# FastAPI
from fastapi.testclient import TestClient

def test_create_todo_returns_201_and_location():
    client = TestClient(app)
    res = client.post("/todos", json={"title": "Write tests"})
    assert res.status_code == 201
    assert res.json()["title"] == "Write tests"

def test_validation_error_is_422():
    assert TestClient(app).post("/todos", json={}).status_code == 422
```

```java
// Spring: slice test of just the web layer
@WebMvcTest(ProductController.class)
class ProductControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean ProductService service;

    @Test
    void returns404ForUnknownProduct() throws Exception {
        when(service.find(99L)).thenReturn(Optional.empty());
        mvc.perform(get("/api/products/99"))
           .andExpect(status().isNotFound())
           .andExpect(jsonPath("$.title").value("Not Found"));
    }
}
```

The Node example in the [HTTP track](../../foundations/http-rest-web-security/README.md) does the same with `node --test` against a server on an ephemeral port.

## External HTTP services: stub the network, not your code

For a client calling a third-party API, run the real HTTP client against a local stub server:

| Language | Tool |
|---|---|
| Java | WireMock, MockWebServer |
| Python | `respx` (httpx), `responses` (requests), `pytest-httpserver` |
| JS/TS | MSW (Mock Service Worker), `nock` |

```ts
// MSW: the same handlers work in Vitest (Node) and in the browser
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

const server = setupServer(
  http.get('https://api.exchange.example/rates', () =>
    HttpResponse.json({ base: 'USD', rates: { BDT: 122.1 } })),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
```

Also test the failure modes: 500s, timeouts, malformed JSON, 429 with `Retry-After`.

## Contract tests

Stubs have a weakness: they encode *your belief* about the other service. If the provider renames a field, your stubbed tests stay green while production breaks. **Contract tests** keep both sides honest.

### Shared contract suite (same team, multiple implementations)

```python
class PaymentGatewayContract:                       # tests/test_gateway_contract.py
    def test_same_idempotency_key_returns_same_reference(self, gateway):
        assert gateway.charge(1_000, "tok_visa", "c-2") == gateway.charge(1_000, "tok_visa", "c-2")
    ...

class TestFakeGatewayContract(PaymentGatewayContract):
    @pytest.fixture
    def gateway(self):
        return FakeGateway()

# class TestStripeSandboxContract(PaymentGatewayContract):   # @pytest.mark.slow, nightly
#     gateway fixture → real adapter pointed at the sandbox
```

If the fake and the real adapter both pass the same suite, every unit test that uses the fake is trustworthy.

### Consumer-driven contracts (Pact)

```mermaid
sequenceDiagram
  participant C as Consumer (web app) tests
  participant B as Pact Broker
  participant P as Provider (orders API) CI
  C->>C: test against Pact mock server<br/>"GET /orders/1 → 200 {id, total, status}"
  C->>B: publish contract (pact file) v1.4.0
  P->>B: fetch contracts for all consumers
  P->>P: replay requests against the real provider
  P->>B: publish verification result
  C->>B: can-i-deploy web@1.4.0 to production?
  B-->>C: yes, verified by orders-api@2.7.1
```

- The **consumer** writes tests describing exactly what it needs (only the fields it uses).
- The **provider** verifies it satisfies all consumers' contracts in its own CI, without deploying both.
- `can-i-deploy` gates releases. Alternatives: Spring Cloud Contract (provider-driven), schema checks with OpenAPI diff tools (`oasdiff`) to block breaking changes.

| Approach | Catches | Cost |
|---|---|---|
| Full E2E environment with all services | everything, eventually | slow, flaky, expensive environments |
| Contract tests | interface mismatches, per pair | moderate setup (broker) |
| OpenAPI schema diff in CI | breaking changes to documented API | cheap, but only as good as the spec |

## Exercises

1. Your repository tests use H2 while production uses PostgreSQL. A query using `ON CONFLICT DO UPDATE` passes tests but fails in prod, or vice versa. What do you change?
2. Write a test plan for an adapter that calls a weather API with a 2 s timeout and 3 retries.
3. The mobile app team and the orders API team keep breaking each other. Propose a process.

::: details Solutions
1. Run integration tests against PostgreSQL with Testcontainers (same major version as prod), apply real migrations at startup, reuse one container per test session and isolate with transactions/truncation.
2. Stub server tests: 200 with valid JSON → parsed model; 500 twice then 200 → succeeds after retries; 500 four times → raises after 3 retries; slow response > 2 s → timeout error; malformed JSON → domain error; 429 with `Retry-After` → waits (use a fake sleep). Plus one optional nightly test against the real API.
3. Consumer-driven contracts with Pact: the app publishes contracts on each build, the API verifies them in CI, both use `can-i-deploy` before release; additionally fail API PRs on breaking OpenAPI diffs and version the API for intentional breaks.
:::

## Interview questions

::: details Why not use an in-memory database for tests?
It behaves differently from the production engine (SQL dialect, constraints, locking, types), so tests can pass while production fails. Use the real engine via Testcontainers.
:::

::: details What is contract testing?
Verifying that a consumer and provider agree on an interface (requests and responses) independently, without a full end-to-end environment; e.g. consumer-driven contracts with Pact.
:::

::: details What's the difference between @WebMvcTest and @SpringBootTest?
@WebMvcTest loads only the web layer (controllers, filters, MockMvc) with other beans mocked; @SpringBootTest loads the full application context, often with a real server and real dependencies.
:::
