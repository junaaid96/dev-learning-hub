# 4. End-to-end tests with Playwright

E2E tests drive the real application through a real browser, the way a user does. They catch what nothing else can (broken wiring between frontend and backend, a JavaScript error on the checkout page, a misconfigured CDN) but they are the slowest and most fragile tests you own. **Write few, make them count.**

## What deserves an E2E test

| ✅ Good candidates | ❌ Push down to lower levels |
|---|---|
| sign up / log in / log out | every validation message on a form |
| search → product → add to cart → checkout | discount calculation edge cases |
| the one flow that makes money or would cause an incident | permutations of filters and sorting |
| smoke test after each deploy | API error mapping |

A healthy mid-size web app often has **10–40 E2E tests** next to thousands of unit and integration tests.

## Why Playwright

[Playwright](https://playwright.dev) (Microsoft) runs Chromium, Firefox and WebKit, in parallel, headless or headed, with **auto-waiting** (no `sleep`), network interception, tracing and a test runner. Cypress and Selenium/WebDriver are the main alternatives; Playwright is the default choice for new projects today. This hub itself uses Playwright to screenshot the docs site.

```bash
npm init playwright@latest        # creates playwright.config.ts, tests/, a GitHub Actions workflow
npx playwright test               # all browsers, in parallel
npx playwright test --ui          # time-travel UI mode
npx playwright codegen localhost:3000   # record actions into code
npx playwright show-report
```

## A first test

```ts
// tests/checkout.spec.ts
import { test, expect } from '@playwright/test';

test('customer can buy a book with a coupon', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search products' }).fill('Designing Data');
  await page.getByRole('link', { name: /Designing Data-Intensive Applications/ }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'Cart (1)' }).click();

  await page.getByLabel('Coupon code').fill('TEN');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByTestId('order-total')).toHaveText('৳ 39.12');

  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('heading', { name: /Order #\d+ confirmed/ })).toBeVisible();
});
```

### Locators: how to find elements

Prefer what users (and assistive technology) see. In order of preference:

| Locator | Example | Why |
|---|---|---|
| `getByRole` | `getByRole('button', { name: 'Place order' })` | mirrors accessibility; survives styling changes |
| `getByLabel` | `getByLabel('Email')` | form fields |
| `getByText` / `getByPlaceholder` | `getByText('Out of stock')` | visible text |
| `getByTestId` | `getByTestId('order-total')` | stable hook when nothing else fits |
| CSS / XPath | `.btn-primary > span:nth-child(2)` | ❌ brittle, last resort |

### Auto-waiting and web-first assertions

```ts
// ❌ flaky: fixed sleeps are too long on fast runs and too short on slow ones
await page.waitForTimeout(3000);
expect(await page.textContent('#total')).toBe('৳ 39.12');

// ✅ retries until true or timeout (5 s default)
await expect(page.getByTestId('order-total')).toHaveText('৳ 39.12');
```

Actions (`click`, `fill`) automatically wait for the element to be attached, visible, stable and enabled.

## Configuration

```ts
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,          // fail CI if someone left test.only
  retries: process.env.CI ? 2 : 0,       // retries hide flakiness; track "flaky" in the report!
  workers: process.env.CI ? 4 : undefined,
  reporter: [['html'], ['github']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    trace: 'on-first-retry',             // full trace (DOM, network, console) for failures
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'chromium', use: { ...devices['Desktop Chrome'], storageState: '.auth/user.json' }, dependencies: ['setup'] },
    { name: 'mobile', use: { ...devices['Pixel 7'], storageState: '.auth/user.json' }, dependencies: ['setup'] },
  ],
  webServer: { command: 'npm run start', url: 'http://localhost:3000', reuseExistingServer: !process.env.CI },
});
```

### Log in once, reuse the session

```ts
// tests/auth.setup.ts
import { test as setup } from '@playwright/test';

setup('authenticate', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_USER!);
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/account');
  await page.context().storageState({ path: '.auth/user.json' });
});
```

Even better: create test users and data through the **API** in setup rather than clicking through the UI.

## Page objects

Keep selectors in one place so a UI change means one edit:

```ts
// pages/cart-page.ts
import { type Page, expect } from '@playwright/test';

export class CartPage {
  constructor(private page: Page) {}
  async applyCoupon(code: string) {
    await this.page.getByLabel('Coupon code').fill(code);
    await this.page.getByRole('button', { name: 'Apply' }).click();
  }
  async expectTotal(text: string) {
    await expect(this.page.getByTestId('order-total')).toHaveText(text);
  }
}
```

## Network mocking: isolate the UI from flaky dependencies

```ts
test('shows a friendly error when payment provider is down', async ({ page }) => {
  await page.route('**/api/payments', (route) =>
    route.fulfill({ status: 503, contentType: 'application/problem+json',
                    body: JSON.stringify({ title: 'Service Unavailable' }) }));
  // ... go through checkout
  await expect(page.getByRole('alert')).toContainText('Payment is temporarily unavailable');
});
```

## Visual and accessibility checks

```ts
await expect(page).toHaveScreenshot('cart.png', { maxDiffPixelRatio: 0.01 });   // visual regression

import AxeBuilder from '@axe-core/playwright';
const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
expect(results.violations).toEqual([]);
```

Visual snapshots differ between OSes/fonts: generate and compare them in the same Docker image (`mcr.microsoft.com/playwright`).

## In CI

```yaml
  e2e:
    runs-on: ubuntu-latest
    strategy:
      matrix: { shard: [1/4, 2/4, 3/4, 4/4] }
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version: 24, cache: npm }
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test --shard=${{ matrix.shard }}
      - uses: actions/upload-artifact@v7
        if: ${{ !cancelled() }}
        with: { name: report-${{ strategy.job-index }}, path: playwright-report }
```

A 20-minute suite split in 4 shards finishes in about 5–6 minutes.

## Exercises

1. Rewrite: `await page.click('#root > div > div:nth-child(3) > button.btn.btn-primary')`.
2. Your E2E suite creates orders through the UI in every test (90 s each). How do you speed it up without losing coverage?
3. Which three flows would you cover with E2E for a food delivery web app?

::: details Solutions
1. `await page.getByRole('button', { name: 'Place order' }).click()` (or add `data-testid="place-order"` and use `getByTestId`).
2. Seed data via API or DB fixtures in `beforeEach`, reuse authenticated `storageState`, keep only one test that creates an order through the UI, run in parallel/sharded, and move calculation checks to unit tests.
3. Sign up/log in; search restaurant → add items → checkout with payment (with the payment provider mocked or in sandbox); order tracking page updates after status changes (driven by API).
:::

## Interview questions

::: details Why are E2E tests flaky and how do you reduce flakiness?
Many moving parts (network, timing, shared data, animations). Use auto-waiting and web-first assertions instead of sleeps, user-facing locators, isolated test data per test, mocked third parties, and traces for debugging.
:::

::: details What is the Page Object pattern?
A class that encapsulates the locators and actions of a page so tests read as user intent and UI changes need one edit.
:::

::: details Playwright vs Selenium?
Playwright talks to browsers over modern protocols with auto-waiting, built-in parallel runner, tracing and network interception; Selenium/WebDriver is the older W3C standard with wider language and legacy browser support but more boilerplate.
:::
