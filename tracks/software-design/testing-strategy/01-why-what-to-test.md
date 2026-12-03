# 1. Why and what to test

## What tests are for

1. **Confidence to change code.** Refactoring and upgrading dependencies are safe only when tests catch regressions.
2. **Fast feedback.** A failing unit test in 2 seconds beats a bug report from a customer in 2 weeks.
3. **Executable documentation.** `test_coupon_discount_can_remove_free_shipping` explains a business rule better than a wiki page.
4. **Better design.** Code that is hard to test is usually too coupled (hidden dependencies, global state, I/O mixed with logic).

Tests do **not** prove the absence of bugs; they reduce risk where it matters most. Testing everything equally is a waste; testing by risk is a strategy.

## The cost of finding a bug late

Industry studies differ on exact multipliers, but every team sees the same shape:

| Found during | Typical cost to fix | Why |
|---|---|---|
| Typing the code (IDE, type checker) | seconds | context fresh |
| Unit test run locally | minutes | one function, clear failure |
| CI on the pull request | ~30 min | context switch, re-run pipeline |
| QA / staging | hours to a day | reproduce, triage, hand-off |
| Production | days + incident cost | customers affected, data repair, post-mortem |

## Levels of tests

| Level | Scope | Speed | Example from `examples/` |
|---|---|---|---|
| **Static** | types, lint | instant | `ruff`, `mypy`, `tsc --noEmit` |
| **Unit** | one function/class, no I/O | 1–10 ms | `test_discount[rounding]` |
| **Component / service** | one module with fakes for its ports | 10–50 ms | `test_successful_checkout_saves_a_paid_order...` |
| **Integration** | your code + a real dependency | 50 ms – 2 s | `test_database_constraints_reject_bad_data` |
| **Contract** | the agreement between two services | ms–s | `TestFakeGatewayContract` |
| **End-to-end** | whole system through the UI/API | seconds–minutes | Playwright checkout (chapter 4) |
| **Non-functional** | performance, security, accessibility | varies | k6 load test, OWASP ZAP, axe |

## Pyramid, trophy, honeycomb

```mermaid
flowchart LR
  subgraph P["Pyramid (classic)"]
    direction TB
    p1[E2E 5%] --> p2[Integration 15%] --> p3[Unit 80%]
  end
  subgraph T["Testing trophy (frontend)"]
    direction TB
    t1[E2E] --> t2[Integration ★ most] --> t3[Unit] --> t4[Static]
  end
  subgraph H["Honeycomb (microservices)"]
    direction TB
    h1[Integrated few] --> h2[Integration ★ most] --> h3[Implementation detail few]
  end
```

- **Pyramid** (Mike Cohn): many fast unit tests, fewer integration tests, very few E2E. Great for domain-heavy backends.
- **Trophy** (Kent C. Dodds): for UI code, most value comes from integration tests that render components with real children and only mock the network (Testing Library).
- **Honeycomb** (Spotify): for microservices whose logic is mostly wiring, test each service through its API with real databases.

They agree on the important part: **E2E tests are expensive, keep them few; static checks are cheap, use them everywhere.** Choose the shape that matches where your bugs actually come from.

## What to test (and what not to)

✅ Test:
- business rules and calculations (pricing, permissions, state machines)
- boundaries: empty, one, many, max, exactly-at-threshold, negative, unicode, timezones
- error paths: declined payments, timeouts, invalid input, missing records
- code that broke before (every bug fix starts with a failing test)
- the public behaviour of a unit, not its private helpers

❌ Don't bother testing:
- framework code (that Django saves a model, that React renders a `div`)
- trivial getters/setters and generated code
- implementation details (which private method was called, internal state)
- third-party services directly in every test (use fakes + a few contract tests)

## Worked example: a test plan for "apply coupon at checkout"

| Risk | Level | Test |
|---|---|---|
| wrong discount maths, rounding | unit | parametrized `discount()` cases incl. 99.9 → 100 |
| coupon below minimum spend | unit | boundary at 4 999 / 5 000 |
| discount pushes order below free-shipping threshold | unit | `test_coupon_discount_can_remove_free_shipping` |
| discount > subtotal → negative total | property | `discount <= subtotal` for all generated carts |
| coupon reused on every retry | component | idempotency key → charged once |
| DB rejects invalid data | integration | CHECK and UNIQUE constraints |
| UI shows the discounted total | E2E | one happy-path Playwright test |

Notice the shape: 6 cheap tests and 1 expensive one, each targeting a specific risk.

## Exercises

1. A team has 40 E2E tests taking 45 minutes and almost no unit tests. Releases are slow and tests fail randomly. What would you change first?
2. Write the test plan (risk → level) for "users can reset their password via an emailed link that expires after 30 minutes".

::: details Solutions
1. Find the business rules the E2E tests cover and move those checks down to unit/integration tests; keep ~5 E2E tests for critical journeys (login, checkout); fix or quarantine flaky ones; run unit tests on every push and E2E in parallel shards before merge/deploy.
2. Token generation is random and long (unit: length/charset, uses `secrets`); token expires at 30 min (unit with a fake clock: 29:59 valid, 30:00 invalid); token single-use (integration with DB); unknown email returns the same response (component: no enumeration); email sent with correct link (component with a spy mailer); rate limiting per account/IP (component); full flow (one E2E test with a test inbox such as Mailpit).
:::

## Interview questions

::: details What is the test pyramid?
A model recommending many fast unit tests, fewer integration tests and very few end-to-end tests, because cost and flakiness rise as scope grows.
:::

::: details Unit vs integration test?
A unit test checks one unit in isolation without real I/O; an integration test checks your code working with a real dependency such as a database, file system or HTTP service.
:::

::: details How do you decide what to test?
By risk and value: business-critical logic, complex code, boundaries, error paths and past bugs first; avoid testing framework behaviour and implementation details.
:::
