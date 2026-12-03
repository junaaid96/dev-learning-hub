# Docs website

VitePress site published to https://junaaid96.github.io/react-nextjs-learning/ by `.github/workflows/pages.yml`.

`vitepress-plugin-mermaid@2.0.17` only declares a mermaid 10 or 11 peer, so mermaid is pinned to the latest 11.x (`11.17.2`, which includes the 11.16.1 security patches) until the plugin supports mermaid 12.

`scripts/sync.mjs` turns the repo's Markdown and lesson source files into `content/` (git-ignored) on every build, so edit the repo files, not `content/`. Groups and the home page live in `scripts/site.config.mjs`.

```bash
cd website
npm ci
npm run dev     # local preview
npm run build   # output in .vitepress/dist
```
