# 6. Flaky tests, CI & coverage

A test suite is only valuable if people trust it. One flaky test that fails 2% of the time, in a suite of 50 such tests, makes **64% of CI runs red** (1 − 0.98⁵⁰ ≈ 0.64). Teams then learn to click "re-run" and ignore real failures.

## Common causes of flakiness and their fixes

| Cause | Symptom | Fix |
|---|---|---|
| **Time** (`now()`, timezones, DST, month end) | fails at midnight, on the 31st, in another TZ | inject a clock; use UTC; freeze time (`time-machine`, `Clock.fixed`, `vi.setSystemTime`) |
| **Randomness** | fails 1 in N runs | seed RNGs; log the seed; inject the random source |
| **Order dependence / shared state** | passes alone, fails in suite (or vice versa) | fresh fixtures per test; no module-level mutable state; run with `pytest -p randomly` / JUnit random order |
| **Async timing** (`sleep`) | fails on slow CI machines | wait for conditions, not durations (polling, web-first assertions, `awaitility`) |
| **Shared test data/DB** | parallel tests clash on the same rows | unique data per test, transactions, a database per worker |
| **External services** | fails when the sandbox is down | stub at the network level; contract tests; nightly real checks |
| **Resource leaks** | later tests fail after port/file exhaustion | close resources in fixtures (`yield` + cleanup), ephemeral ports (`port 0`) |
| **Unordered collections** | dict/set iteration or SQL without `ORDER BY` | sort before comparing; `ORDER BY` in queries |
| **Floating point** | `0.1 + 0.2 != 0.3` | integer minor units for money; `pytest.approx`, `assertEquals(a, b, 1e-9)` |

### Managing flaky tests as a team

1. **Detect**: CI reports tests that passed on retry (Playwright marks them "flaky"; pytest-rerunfailures, Gradle test retry, BuildPulse/Trunk dashboards).
2. **Quarantine**: move the test to a non-blocking job with a ticket and an owner, so main stays green.
3. **Fix the root cause** within a deadline, or delete the test if it has no value.
4. **Never** paper over it with a larger sleep.

## Test data

- **Builders / factories** create valid objects with sensible defaults; tests override only what matters:

```python
def make_order(**overrides) -> Order:          # examples/tests/test_sqlite_repo.py
    defaults = {"id": None, "customer_email": "a@example.com", "total": 1_000,
                "status": "paid", "created_at": WHEN, "payment_ref": "ch_1"}
    return Order(**(defaults | overrides))

make_order(total=-1)                            # the test is about the total, nothing else
```

Libraries: `factory_boy` (Python), Instancio / builder classes (Java), `@faker-js/faker` + factories (TS).

- Avoid giant shared fixture files (one JSON dump used by 300 tests): changing it breaks unrelated tests and hides what each test depends on.
- Never use production data copies containing personal information in tests; generate synthetic data.

## Speed

| Technique | Typical gain |
|---|---|
| Run only affected tests on PRs (path filters, Nx/Turborepo affected, Gradle build cache) | 50–90% on monorepos |
| Parallelize (`pytest -n auto` via pytest-xdist, JUnit parallel, Vitest threads, Playwright shards) | ~N× on N cores, minus setup |
| Share expensive setup per session (one DB container, transactions per test) | seconds → ms per test |
| Push slow E2E checks down to unit/integration level | minutes |
| Cache dependencies in CI (`setup-node` cache, `setup-uv` cache, Maven cache) | 30–120 s per job |
| Fail fast: lint + unit before integration/E2E | quicker feedback on most failures |

## Tests in CI

```mermaid
flowchart LR
  P[Push / PR] --> L[Lint + types<br/>~30 s]
  L --> U[Unit tests<br/>~1 min]
  U --> I[Integration<br/>DB containers<br/>~3 min]
  I --> B[Build image]
  B --> E[E2E smoke on preview<br/>~5 min, sharded]
  E --> M{Merge to main}
  M --> D[Deploy staging → prod]
  D --> S[Post-deploy smoke + monitoring]
```

```yaml
# GitHub Actions job for the examples in this track (see the hub's .github/workflows/ci.yml)
  testing-strategy:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: tracks/software-design/testing-strategy/examples } }
    steps:
      - uses: actions/checkout@v7
      - uses: astral-sh/setup-uv@v10.4.2
        with: { enable-cache: true }
      - run: uv sync --locked
      - run: uv run ruff check .
      - run: uv run pytest --cov --cov-report=xml
```

Rules that keep CI useful:

- main must always be green; failing tests block merge (branch protection with required checks).
- Tests run the same way locally and in CI (one command: `uv run pytest`, `./mvnw verify`, `npm test`).
- Publish reports (JUnit XML, coverage, Playwright HTML) as artifacts so failures can be diagnosed without re-running.

## Coverage that means something

| Metric | Measures |
|---|---|
| Line coverage | lines executed |
| **Branch coverage** | both sides of every `if` taken (stricter; enabled in `examples/` via `branch = true`) |
| Mutation score | faults detected (chapter 5) |

```text
$ uv run pytest --cov
Name                      Stmts   Miss Branch BrPart  Cover
-----------------------------------------------------------
src/shop/orders.py           31      0      4      0   100%
src/shop/pricing.py          62      0     16      0   100%
src/shop/sqlite_repo.py      29      0      0      0   100%
src/shop/textutil.py         16      0      4      0   100%
TOTAL                       157      0     24      0   100%
Required test coverage of 90.0% reached.
```

Guidance:

- Use coverage to **find untested code**, not as a target to game. 100% on a small teaching project is easy; on real systems 70–90% with strong tests on core logic is common and healthy.
- Gate on **coverage of new/changed code** (diff coverage) rather than a global number, so legacy code doesn't block improvements.
- Exclude generated code, not hard-to-test code.

## Exercises

1. A test that checks "orders created today" fails every night between 00:00 and 06:00 Asia/Dhaka. Why, and how do you fix it?
2. Your test suite takes 25 minutes. Propose a plan to bring PR feedback under 10 minutes.
3. Calculate: with 200 tests each 0.5% flaky, what fraction of CI runs fails spuriously?

::: details Solutions
1. The code uses UTC dates while the test (or vice versa) uses local time: between 00:00 and 06:00 in UTC+6 the local date is one day ahead of the UTC date. Inject a clock, store timestamps in UTC, convert explicitly to the business timezone when computing "today", and test with fixed times near midnight.
2. Measure first (slowest tests report: `pytest --durations=20`); parallelize with xdist/shards; run only affected tracks via path filters; share DB containers per session with transaction rollback; move E2E-heavy checks down; cache dependencies; run the full E2E suite on merge/nightly and a smoke subset on PRs.
3. 1 − 0.995²⁰⁰ ≈ 1 − 0.367 = **63%** of runs.
:::

## Interview questions

::: details What causes flaky tests?
Non-determinism: time, randomness, async timing, shared state/order dependence, external services, resource leaks, unordered results.
:::

::: details Is 100% code coverage a good goal?
Not by itself. Coverage shows executed code, not verified behaviour. Aim for strong tests on critical logic, use branch and diff coverage, and check test quality with mutation testing.
:::

::: details How do you keep a large test suite fast?
Mostly unit tests, parallel execution, shared expensive setup, test impact analysis, caching, and only a thin layer of E2E tests.
:::
