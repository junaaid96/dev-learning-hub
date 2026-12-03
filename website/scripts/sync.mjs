// Generates website/content/ from the Markdown under tracks/ (the single source of truth).
// Never edit website/content by hand: it is wiped and rebuilt on every `npm run dev|build`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tracks, categories, paths, site } from '../tracks.config.mjs';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '..');
const OUT = path.join(WEB, 'content');
const GH = site.gh;
const RAW = `https://raw.githubusercontent.com/junaaid96/${site.repo}/main`;
const IMG = /\.(png|jpe?g|gif|svg|webp|avif)$/i;
const SKIP_DIRS = new Set(['node_modules', 'target', '.next', 'dist', 'website', '__pycache__', '.venv', '.angular', 'coverage', '.mvn']);
const MAX_FILES = 40;
const MAX_BYTES = 300_000;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const isDir = (p) => exists(p) && fs.statSync(path.join(ROOT, p)).isDirectory();
const toRoute = (src) => src.replace(/^tracks\//, '').replace(/(^|\/)README\.md$/, '').replace(/\.md$/, '');
const plain = (s) => s.replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
const firstHeading = (md) => (md.match(/^#\s+(.+)$/m) || [, ''])[1].trim();
const firstPara = (md) => {
  const para = md.split('\n\n').find((b) => b.trim() && !/^(#|\||```|!\[|\[!\[|-|>|\d+\.|<)/.test(b.trim()));
  return plain((para || '').replace(/\s+/g, ' ')).slice(0, 200);
};
const fm = (o) => `---\n${Object.entries(o).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n\n`;

// ---------- 1. Discover every page and its route ----------
const pages = new Map(); // repo-relative .md -> route
const trackData = [];
for (const t of tracks) {
  if (!exists(`${t.dir}/README.md`)) { console.warn(`skipping ${t.dir}: no README.md`); continue; }
  const [, category, slug] = t.dir.split('/');
  const ls = (d = '') => (isDir(path.posix.join(t.dir, d)) ? fs.readdirSync(path.join(ROOT, t.dir, d)).sort() : []);
  let groups = t.groups ? t.groups(ls) : [{
    title: 'Chapters',
    items: [...ls().filter((f) => /^\d\d-.*\.md$/.test(f)),
      ...ls().filter((d) => /^\d\d-/.test(d) && exists(`${t.dir}/${d}/README.md`)).map((d) => `${d}/README.md`)]
      .sort(),
  }];
  groups = groups.map((g) => ({ ...g, items: g.items.filter((i) => exists(`${t.dir}/${i}`)).map((i) => `${t.dir}/${i}`) }))
    .filter((g) => g.items.length);
  const overview = `${t.dir}/README.md`;
  const id = `${category}/${slug}`;
  const all = [overview, ...groups.flatMap((g) => g.items)];
  for (const src of all) pages.set(src, toRoute(src));
  trackData.push({ ...t, id, category, slug, overview, groups, all });
}

// ---------- 2. Markdown rewriting ----------
function resolveLink(fromRel, href, image) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) return href;
  const [p, hash = ''] = href.split('#');
  if (!p) return href;
  const h = hash ? `#${hash}` : '';
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), decodeURI(p))).replace(/\/$/, '');
  if (image || IMG.test(target)) return `${RAW}/${encodeURI(target)}`;
  for (const cand of [target, `${target}/README.md`]) if (pages.has(cand)) return `/${pages.get(cand)}${h}`;
  if (target === '.' || target === 'README.md') return `/${h}`;
  return `${GH}/${isDir(target) ? 'tree' : 'blob'}/main/${encodeURI(target)}${h}`;
}

const SAFE_TAGS = 'details|summary|br|sub|sup|kbd|img|a|b|i|p|div|span|table|tr|td|th|thead|tbody|code|pre|hr|ul|ol|li|strong|em|picture|source|figure|figcaption|Badge';
// Inline code is not v-pre in VitePress: `{{ x }}` would be parsed as a Vue interpolation.
const escHtml = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inlineCode = (part) => (part.includes('{{') && part.length > 2 ? `<code v-pre>${escHtml(part.slice(1, -1))}</code>` : part);
function rewrite(md, fromRel) {
  let fence = null;
  return md.split('\n').map((line) => {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (m) { if (!fence) fence = m[1]; else if (m[1].startsWith(fence)) fence = null; return line; }
    if (fence) return line;
    return line.split(/(`[^`]*`)/).map((part) => (part.startsWith('`') ? inlineCode(part) : part
      .replace(/(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g, (_, bang, text, href, title = '') => `${bang}[${text}](${resolveLink(fromRel, href, bang === '!')}${title})`)
      .replace(/\{\{/g, '&#123;&#123;').replace(/\}\}/g, '&#125;&#125;')
      .replace(new RegExp(`<(?!\\/?(${SAFE_TAGS})\\b)(\\/?[A-Za-z])`, 'g'), '&lt;$2'))).join('');
  }).join('\n');
}

// ---------- 3. Embedded source code ----------
function walk(dir, t, recursive = true) {
  if (!isDir(dir)) return [];
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) return recursive && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.') ? walk(p, t) : [];
    return isCode(p, t) ? [p] : [];
  });
}
const isCode = (p, t) => (t.code?.[path.extname(p)] || t.codeNames?.includes(path.basename(p))) && !(t.skip && t.skip.test(p));
const langOf = (p, t) => t.code?.[path.extname(p)] || (path.basename(p) === 'Dockerfile' ? 'dockerfile' : 'text');

function linkedCode(md, fromRel, t) {
  const out = [];
  let fence = false;
  for (const line of md.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    for (const [, href] of line.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
      if (/^([a-z]+:|\/)/i.test(href)) continue;
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), decodeURI(href))).replace(/\/$/, '');
      if (!target.startsWith(`${t.dir}/`)) continue;
      if (isDir(target)) out.push(...walk(target, t));
      else if (exists(target) && isCode(target, t)) out.push(target);
    }
  }
  return out;
}

function sourceSection(src, md, t) {
  const dir = path.posix.dirname(src);
  const relDir = path.posix.relative(t.dir, dir);
  const files = [];
  if (src.endsWith('README.md') && relDir && (t.embed ? t.embed(relDir) : true)) files.push(...walk(dir, t));
  if (t.embedLinked) files.push(...linkedCode(md, src, t));
  const unique = [...new Set(files)];
  if (!unique.length) return '';
  let s = `\n\n<!-- source-code -->\n\n## Source code\n\nThe files for this page, embedded straight from the repo. Browse the folder on [GitHub](${GH}/tree/main/${encodeURI(dir)}).\n`;
  let bytes = 0;
  let shown = 0;
  for (const f of unique) {
    const body = read(f).replace(/\n$/, '');
    if (shown >= MAX_FILES || bytes + body.length > MAX_BYTES) {
      s += `\n- [${path.posix.relative(dir, f)}](${GH}/blob/main/${encodeURI(f)}) (open on GitHub)`;
      continue;
    }
    bytes += body.length; shown += 1;
    const name = f.startsWith(`${dir}/`) ? path.posix.relative(dir, f) : path.posix.relative(t.dir, f);
    const test = /(\.test\.|\.spec\.|Test\.java$|(^|\/)test_[^/]+\.py$|\/src\/test\/)/.test(f);
    s += `\n::: details ${name} <Badge type="${test ? 'tip' : 'info'}" text="${test ? 'test' : 'source'}" />\n[View on GitHub](${GH}/blob/main/${encodeURI(f)})\n\n\`\`\`\`\`${langOf(f, t)}\n${body}\n\`\`\`\`\`\n:::\n`;
  }
  return `${s}\n`;
}

// ---------- 4. Emit pages, sidebars and the track index ----------
function emit(route, body, front) {
  const file = path.join(OUT, route === '' ? 'index.md' : `${route}/index.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, fm(front) + body + '\n');
}

const sidebar = {};
const index = [];
let pageCount = 0;
for (const t of trackData) {
  const label = (src, title) => title.replace(/^(\d\d)\s*[·.:-]\s*/, '$1. ');
  const items = [{ text: 'Overview', link: `/${t.id}/` }];
  const side = [{ text: `${t.icon} ${t.title}`, items }];
  const routes = [];
  for (const src of t.all) {
    const md = read(src);
    const route = pages.get(src);
    const title = plain(firstHeading(md)) || route.split('/').pop();
    const isOverview = src === t.overview;
    const body = (isOverview ? '<TrackHeader />\n\n' : '') + rewrite(md, src) + sourceSection(src, md, t);
    emit(route, body, { title: isOverview ? t.title : title, description: firstPara(md) || t.summary, source: src, track: t.id });
    routes.push({ route: `/${route}/`, title });
    pageCount += 1;
  }
  for (const g of t.groups) {
    side.push({ text: g.title, collapsed: g.collapsed ?? false,
      items: g.items.map((src) => ({ text: label(src, routes.find((r) => r.route === `/${pages.get(src)}/`).title), link: `/${pages.get(src)}/` })) });
  }
  side.push({ text: 'Explore', collapsed: true, items: [{ text: '🏠 All tracks', link: '/tracks' }, { text: '🗺️ Learning paths', link: '/roadmap' }] });
  sidebar[`/${t.id}/`] = side;
  const { groups, all, overview, embed, skip, code, codeNames, ...meta } = t;
  index.push({ ...meta, route: `/${t.id}/`, pages: routes.map((r) => r.route), firstLesson: routes[1]?.route ?? routes[0].route });
}

// Category landing pages
for (const c of categories) {
  const ts = index.filter((t) => t.category === c.id);
  if (!ts.length) continue;
  emit(c.id, `# ${c.icon} ${c.title}\n\n${c.blurb}\n\n<TrackGrid category="${c.id}" />\n`, { title: c.title, description: c.blurb });
}

// Hand-written pages (home, tracks, roadmap, ...)
for (const f of fs.readdirSync(path.join(WEB, 'pages'))) {
  if (!f.endsWith('.md')) continue;
  fs.copyFileSync(path.join(WEB, 'pages', f), path.join(OUT, f));
}

// Static assets (logo, favicon): with srcDir = content, VitePress serves content/public
if (fs.existsSync(path.join(WEB, 'public'))) fs.cpSync(path.join(WEB, 'public'), path.join(OUT, 'public'), { recursive: true });

fs.mkdirSync(path.join(WEB, '.vitepress'), { recursive: true });
fs.writeFileSync(path.join(WEB, '.vitepress/sidebar.generated.json'), JSON.stringify(sidebar, null, 2));
fs.writeFileSync(path.join(WEB, '.vitepress/tracks.generated.json'), JSON.stringify({ tracks: index, categories, paths }, null, 2));
console.log(`synced ${pageCount} pages across ${index.length} tracks`);
