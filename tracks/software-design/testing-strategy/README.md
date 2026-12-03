# Testing Strategy

Tests are how a team changes code quickly *without fear*. This track covers what to test and at which level, how to write tests that are fast and trustworthy, and how to keep a large suite healthy in CI. Examples are in **Python (pytest + Hypothesis)**, with the same ideas shown in **Java (JUnit 5, Mockito, Testcontainers)** and **TypeScript (Vitest, Playwright)**, matching the other tracks in this hub.

The [`examples/`](examples) folder is a small shop domain (pricing, checkout, a SQLite repository) with **50 tests, 100% branch coverage** that demonstrate every technique: parametrized unit tests, boundary values, all five kinds of test doubles, integration tests against a real database file, a shared **contract test** suite, and **property-based tests** that generate hundreds of inputs.

```mermaid
flowchart TB
  subgraph Pyramid["Test pyramid (how many of each)"]
    E2E["E2E / UI<br/>few · slow · realistic"]
    INT["Integration / component<br/>some · real DB, HTTP"]
    UNIT["Unit<br/>many · milliseconds · pure logic"]
  end
  E2E --- INT --- UNIT
  style E2E fill:#ff8a80,color:#000
  style INT fill:#ffd180,color:#000
  style UNIT fill:#b9f6ca,color:#000
```

## Chapters

| # | Chapter | You will learn |
|---|---|---|
| 1 | [Why and what to test](01-why-what-to-test.md) | goals of testing, the pyramid vs the trophy, what to test at each level, a test plan for a real feature, cost numbers |
| 2 | [Unit tests & test doubles](02-unit-tests-test-doubles.md) | Arrange-Act-Assert, naming, parametrization, boundary values, dummies/stubs/spies/mocks/fakes, when mocking hurts |
| 3 | [Integration & contract tests](03-integration-contract.md) | real databases with tmp files and Testcontainers, API tests, consumer-driven contracts (Pact), shared contract suites |
| 4 | [End-to-end tests with Playwright](04-e2e-playwright.md) | what deserves an E2E test, locators, auto-waiting, page objects, network mocking, visual and accessibility checks |
| 5 | [TDD & property-based testing](05-tdd-property-based.md) | red-green-refactor worked example, Hypothesis/fast-check/jqwik, mutation testing |
| 6 | [Flaky tests, CI & coverage](06-flaky-tests-ci-coverage.md) | causes and fixes for flakiness, test data, parallelism, CI pipelines, coverage that means something |
| 7 | [Interview questions](07-interview-qa.md) | 30 questions with answers + scenarios |

## Run the examples

```bash
cd tracks/software-design/testing-strategy/examples
uv sync                      # Python 3.13 + pytest, hypothesis, pytest-cov, ruff
uv run pytest                # 50 passed
uv run pytest --cov          # branch coverage report (fails under 90%)
uv run pytest -m integration # only the SQLite integration tests
uv run pytest -m "not integration" -x --lf   # fast loop: unit only, stop on first failure, last-failed first
```

| File | Technique |
|---|---|
| `tests/test_pricing.py` | AAA, parametrize with ids, boundary value analysis, exception tests |
| `tests/doubles.py` | Dummy, Stub, Spy, Fake (hand-written) |
| `tests/test_orders.py` | service tests with fakes + `unittest.mock` (mock, `side_effect`, `assert_not_called`) |
| `tests/test_sqlite_repo.py` | integration tests with `tmp_path`, constraints, round trips |
| `tests/test_gateway_contract.py` | reusable contract test suite |
| `tests/test_properties.py` | Hypothesis properties: invariants, round trips, idempotence, metamorphic relations |
