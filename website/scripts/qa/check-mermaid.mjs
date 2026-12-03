// QA helper (not part of the build). Usage: npm i -D playwright && npx playwright install chromium
// then: npm run build && npx vitepress preview --port 4179 & node scripts/qa/check-mermaid.mjs ...
// Visit every built page that contains a mermaid diagram; report diagrams that failed to render.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const DIST = process.argv[2];
const BASE = process.argv[3] ?? 'http://localhost:4179/dev-learning-hub/';
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) files.push(p);
}})(DIST);
const withMermaid = files.filter((f) => fs.readFileSync(f, 'utf8').includes('mermaid-diagram'));
const routes = withMermaid.map((f) => path.relative(DIST, f).replace(/index\.html$/, '').replace(/\.html$/, ''));
console.log(`pages: ${files.length}, with mermaid: ${routes.length}`);

const browser = await chromium.launch();
const page = await browser.newPage();
let total = 0, bad = 0;
for (const r of routes) {
  try { await page.goto(BASE + r, { waitUntil: 'load', timeout: 30000 }); } catch (e) { console.log('GOTO-TIMEOUT', r); }
  await page.waitForFunction(() => document.querySelectorAll('.mermaid-loading').length === 0, null, { timeout: 20000 }).catch(() => {});
  const res = await page.evaluate(() => ({
    n: document.querySelectorAll('.mermaid-diagram').length,
    err: [...document.querySelectorAll('.mermaid-error')].map((e) => e.textContent.slice(0, 120)),
    loading: document.querySelectorAll('.mermaid-loading').length,
  }));
  total += res.n;
  if (res.err.length || res.loading) { bad += res.err.length + res.loading; console.log(`FAIL ${r}`, res.err, res.loading ? `loading=${res.loading}` : ''); }
}
console.log(`diagrams: ${total}, failed: ${bad}`);
await browser.close();
process.exit(bad ? 1 : 0);
