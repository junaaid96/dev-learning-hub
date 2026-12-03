# 7. Interview questions & scenarios

::: details 1. Why do we write automated tests?
To catch regressions early, enable safe refactoring and frequent releases, document behaviour, and improve design.
:::

::: details 2. Explain the test pyramid.
Many fast, cheap unit tests at the base, fewer integration tests in the middle, very few slow end-to-end tests at the top.
:::

::: details 3. What is the testing trophy?
Kent C. Dodds' model for frontend apps: static analysis at the base, then unit, then the largest layer of integration tests, then a few E2E tests.
:::

::: details 4. Unit vs integration vs E2E?
Unit: one unit in isolation, no I/O. Integration: code with a real dependency (DB, HTTP). E2E: the whole deployed system through its UI or public API.
:::

::: details 5. What makes a good unit test?
Fast, isolated, repeatable, self-validating, readable (Arrange-Act-Assert), named after behaviour, testing one behaviour through the public interface.
:::

::: details 6. What are test doubles? Name the types.
Objects that stand in for real dependencies: dummy, stub, spy, mock, fake.
:::

::: details 7. Mock vs stub?
A stub provides canned answers and you assert on the result; a mock has expectations and you assert on the interactions.
:::

::: details 8. What's a fake? Give an example.
A working lightweight implementation, e.g. an in-memory repository or a fake payment gateway honouring idempotency keys.
:::

::: details 9. How do you test code that uses the current time or random numbers?
Inject a clock and a random source (or seed), and use fixed values in tests.
:::

::: details 10. What is boundary value analysis?
Testing just below, at and just above each boundary because off-by-one errors cluster there.
:::

::: details 11. What is equivalence partitioning?
Dividing inputs into classes expected to behave the same and testing one representative from each.
:::

::: details 12. What is TDD and what are its benefits?
Red-green-refactor cycles; benefits are testable design, high coverage of behaviour, small steps and confidence to refactor.
:::

::: details 13. What is BDD?
Behaviour-driven development: describing behaviour in a shared language (Given/When/Then), often executable with Cucumber/Behave, to align developers, QA and business.
:::

::: details 14. What is property-based testing?
Defining properties that must hold for all inputs and letting a library generate and shrink test cases.
:::

::: details 15. What is mutation testing?
Injecting small faults to see whether tests detect them; measures test effectiveness.
:::

::: details 16. Is 100% coverage necessary?
No; it measures execution, not verification. Focus on critical logic, branch/diff coverage and test quality.
:::

::: details 17. What is a flaky test and how do you handle it?
A test that passes and fails without code changes. Detect, quarantine with an owner, fix the root cause (time, async, shared state, external dependencies) or delete it.
:::

::: details 18. How do you test database code?
Integration tests against the real engine (Testcontainers), real migrations, isolation via transactions/truncation/unique data.
:::

::: details 19. What is contract testing?
Verifying that consumer and provider agree on an API independently, e.g. Pact consumer-driven contracts with a broker and can-i-deploy.
:::

::: details 20. How do you test a REST API?
In-process API tests (TestClient, MockMvc, supertest) for status codes, validation, serialization and auth; contract/schema checks; a few E2E tests.
:::

::: details 21. What should E2E tests cover?
Critical user journeys and smoke tests after deployment, not every edge case.
:::

::: details 22. How do you choose locators in Playwright?
Role, label and text first (user-facing and accessible), test IDs when needed, never brittle CSS chains.
:::

::: details 23. What is regression testing?
Re-running tests after changes to ensure existing behaviour still works; automated suites make it continuous.
:::

::: details 24. Smoke vs sanity tests?
Smoke: a small broad set checking the system basically works (after deploy). Sanity: a narrow check that a specific fix or feature works.
:::

::: details 25. What are non-functional tests?
Tests of performance (load, stress, soak with k6/JMeter/Gatling), security (SAST/DAST), accessibility, reliability (chaos).
:::

::: details 26. What's the difference between verification and validation?
Verification: are we building the product right (meets spec)? Validation: are we building the right product (meets user needs)?
:::

::: details 27. How do you test asynchronous or event-driven code?
Make handlers testable synchronously, use in-memory brokers or Testcontainers (Kafka/RabbitMQ), wait for conditions with timeouts (Awaitility), and test idempotency against duplicate messages.
:::

::: details 28. How do you test legacy code with no tests?
Add characterization tests that capture current behaviour, find seams to break dependencies, then refactor in small steps (Michael Feathers, *Working Effectively with Legacy Code*).
:::

::: details 29. What is shift-left testing?
Moving testing earlier: static analysis, unit tests and security checks in the IDE and PRs rather than at the end.
:::

::: details 30. What is testing in production?
Safe practices like canary releases, feature flags, synthetic monitoring and observability that validate real behaviour with real traffic while limiting blast radius.
:::

## Scenarios

**S1. You join a team whose 2-hour test suite fails randomly 30% of the time. What do you do in your first month?**

::: details Approach
Measure (slowest tests, failure frequency per test), quarantine the top flaky tests so main is trustworthy, fix root causes (clocks, sleeps, shared data), parallelize, introduce path-filtered CI, and push business-rule checks from E2E down to unit/integration. Report progress with numbers: suite time, flake rate, escaped bugs.
:::

**S2. Design the testing strategy for a payments microservice.**

::: details Approach
Unit tests for money calculations (integer minor units, rounding, currency) with property tests (totals never negative, refunds ≤ charge). Component tests with a fake provider (idempotency, declines, timeouts → no double charge). Integration tests with Postgres via Testcontainers (constraints, transactions, outbox). Contract tests with consumers (Pact) and against the provider sandbox nightly. A few E2E checkout tests. Load tests for peak traffic, security scanning, and production canaries with alerting on error rates.
:::

**S3. A bug reached production even though all tests passed. What next?**

::: details Approach
Write a failing test that reproduces it at the lowest level possible, fix, and run a blameless review asking why no test caught it (missing boundary? mocked too much? untested integration?), then add that class of test.
:::
