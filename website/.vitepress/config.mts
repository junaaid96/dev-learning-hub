import { defineConfig } from 'vitepress';
import sidebar from './sidebar.generated.json' with { type: 'json' };
import data from './tracks.generated.json' with { type: 'json' };
import { site } from '../tracks.config.mjs';

const BASE = `/${site.repo}/`;
const byCat = (c: string) => data.tracks.filter((t: any) => t.category === c).map((t: any) => ({ text: `${t.icon} ${t.title}`, link: t.route }));

export default defineConfig({
  srcDir: 'content',
  base: BASE,
  lang: 'en-US',
  title: site.title,
  titleTemplate: `:title · ${site.title}`,
  description: site.description,
  cleanUrls: true,
  ignoreDeadLinks: true,
  sitemap: { hostname: site.url },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}logo.svg` }],
    ['meta', { name: 'theme-color', content: '#6d4aff' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: site.title }],
    ['meta', { property: 'og:image', content: `${site.url}og.png` }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ],
  transformPageData(page) {
    const route = page.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '');
    const title = page.frontmatter.title || page.title || site.title;
    const desc = page.frontmatter.description || page.description || site.description;
    page.frontmatter.head ??= [];
    page.frontmatter.head.push(
      ['link', { rel: 'canonical', href: site.url + route }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:url', content: site.url + route }],
      ['meta', { property: 'og:description', content: desc }],
    );
  },
  markdown: {
    lineNumbers: true,
    config(md) {
      // ```mermaid fences become a client-side <Mermaid> component (mermaid 12, theme-aware).
      const fence = md.renderer.rules.fence!;
      md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
        const tok = tokens[idx];
        if (tok.info.trim() === 'mermaid') return `<Mermaid code="${encodeURIComponent(tok.content)}" />`;
        return fence(tokens, idx, opts, env, self);
      };
    },
  },
  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'Dev Learning Hub',
    nav: [
      { text: 'Tracks', link: '/tracks', activeMatch: '^/tracks' },
      { text: 'Paths', link: '/roadmap' },
      ...data.categories.map((c: any) => ({ text: c.title, items: byCat(c.id) })).filter((n: any) => n.items.length),
    ],
    sidebar,
    socialLinks: [{ icon: 'github', link: site.gh }],
    search: {
      provider: 'local',
      options: {
        detailedView: true,
        // keep the index small: skip the embedded "Source code" sections
        _render(src, env, md) {
          const cut = src.indexOf('<!-- source-code -->');
          return md.render(cut === -1 ? src : src.slice(0, cut), env);
        },
      },
    },
    outline: { level: [2, 3], label: 'On this page' },
    editLink: {
      // literal URL baked in: VitePress serialises this function to the client
      pattern: new Function('{ frontmatter }', `return "${site.gh}/blob/main/" + (frontmatter.source ?? "")`) as any,
      text: 'Edit this page on GitHub',
    },
    docFooter: { prev: '← Previous', next: 'Next →' },
    footer: { message: 'Released under the MIT License.', copyright: '© 2026 Md. Junaidul Islam' },
  },
});
