// QA helper (not part of the build). Usage: npm i -D playwright && npx playwright install chromium
// then: npm run build && npx vitepress preview --port 4179 & node scripts/qa/shots.mjs ...
import { chromium, devices } from 'playwright';
const BASE = 'http://localhost:4179/dev-learning-hub/';
const OUT = process.argv[2];
const browser = await chromium.launch();
async function shot(name, route, { dark = false, mobile = false, full = false, scrollTo } = {}) {
  const ctx = await browser.newContext(mobile ? { ...devices['iPhone 15'] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  if (dark) await ctx.addInitScript(() => localStorage.setItem('vitepress-theme-appearance', 'dark'));
  else await ctx.addInitScript(() => localStorage.setItem('vitepress-theme-appearance', 'light'));
  const page = await ctx.newPage();
  await page.goto(BASE + route, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('.mermaid-loading').length === 0, null, { timeout: 20000 }).catch(() => {});
  if (scrollTo) await page.locator(scrollTo).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });
  const errs = await page.locator('.mermaid-error').count();
  console.log(name, 'mermaid errors:', errs, 'svgs:', await page.locator('.mermaid-diagram svg').count());
  await ctx.close();
}
await shot('home', '');
await shot('home-dark', '', { dark: true });
await shot('learning-paths', 'roadmap');
await shot('track-page', 'software-design/system-design/');
await shot('mermaid-diagram', 'software-design/system-design/05-messaging-async', { scrollTo: '.mermaid-diagram svg' });
await shot('mermaid-dark', 'backend/sql-databases/', { dark: true, scrollTo: '.mermaid-diagram svg' });
await shot('mobile', '', { mobile: true });
await browser.close();
