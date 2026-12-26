// @ts-check
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
// astro-expressive-code MUST precede mdx() — it registers the markdown code-block
// renderer that mdx() then inherits. Reversed, fenced blocks fall back to Shiki.
import expressiveCode from 'astro-expressive-code';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import pagefind from 'astro-pagefind';
import tokens from '@cameronsjo/artificer/tokens.json' with { type: 'json' };
import { remarkReadingTime } from './src/plugins/remark-reading-time.mjs';
import { headingAnchorProperties } from './src/plugins/heading-anchor-properties.mjs';

// Map of post slug → ISO lastmod (updatedDate, else pubDate), read straight from
// the content frontmatter at config load. astro:content isn't available here, so
// this parses the date lines directly — one source of truth (the .md files) —
// to give @astrojs/sitemap accurate per-post <lastmod>.
function blogLastmodBySlug() {
  const dir = new URL('./src/content/blog/', import.meta.url);
  /** @type {Record<string, string>} */
  const map = {};
  for (const file of readdirSync(dir)) {
    if (!/\.(md|mdx)$/.test(file)) continue;
    const raw = readFileSync(new URL(file, dir), 'utf8');
    const frontmatter = raw.split(/^---$/m)[1] ?? '';
    const pub = frontmatter.match(/^pubDate:\s*(.+)$/m)?.[1];
    const updated = frontmatter.match(/^updatedDate:\s*(.+)$/m)?.[1];
    const date = (updated ?? pub ?? '').trim().replace(/['"]/g, '');
    if (!date) continue;
    const parsed = new Date(date);
    // Skip malformed dates rather than let .toISOString() throw and fail the
    // build here; the Zod schema validates dates authoritatively at load.
    if (Number.isNaN(parsed.getTime())) continue;
    map[file.replace(/\.(md|mdx)$/, '')] = parsed.toISOString();
  }
  return map;
}
const LASTMOD_BY_SLUG = blogLastmodBySlug();

// https://astro.build/config
export default defineConfig({
  // GitHub Pages project site. For a custom domain (e.g. blog.sjo.lol):
  // set `site` to the domain, drop `base`, and add public/CNAME.
  site: 'https://cameronsjo.github.io',
  base: '/blog',
  trailingSlash: 'ignore',
  // View Transitions auto-enable prefetch; this makes the strategy explicit.
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  integrations: [
    expressiveCode({
      // Vitesse reads as muted/editorial rather than neon-IDE — it suits the
      // broadsheet aesthetic. The frame chrome below is re-skinned to site vars.
      themes: ['vitesse-dark', 'vitesse-light'],
      // This site toggles `data-theme="dark|light"`; EC defaults to keying on
      // the theme *name*. Key on `theme.type` so EC's token themes switch in
      // lockstep with the existing toggle.
      themeCssSelector: (theme) => `[data-theme='${theme.type}']`,
      styleOverrides: {
        // Expressive Code lifts syntax colors to a 5.5:1 contrast floor, but it
        // needs a literal color to measure against. Given only `var(--…)` it
        // fell back to Vitesse's own background, which left comments at 3.6:1 on
        // ours. The hex is what it measures; the var is what paints.
        codeBackground: ({ theme }) =>
          `var(--bg-raised, ${tokens.color.surface.bgRaised[theme.type]})`,
        borderColor: 'var(--border)',
        borderRadius: 'var(--radius-md)',
        codeFontFamily: 'var(--font-mono)',
        codeFontSize: '0.85rem',
        // Static `var(--…)` values resolve in the browser, so the frame chrome
        // re-themes live on toggle while syntax tokens stay baked per EC theme.
        frames: {
          frameBoxShadowCssValue: 'none', // broadsheet = flat, no drop shadow
          editorBackground: 'var(--bg-raised)',
          terminalBackground: 'var(--bg-raised)',
          editorTabBarBackground: 'var(--bg-inactive)',
          editorActiveTabBackground: 'var(--bg-raised)',
          editorActiveTabIndicatorTopColor: 'var(--accent)',
          editorActiveTabForeground: 'var(--fg)',
          editorTabBarBorderBottomColor: 'var(--border)',
          terminalTitlebarBackground: 'var(--bg-inactive)',
          terminalTitlebarForeground: 'var(--fg-secondary)',
          terminalTitlebarBorderBottomColor: 'var(--border)',
          terminalTitlebarDotsForeground: 'var(--accent)',
        },
      },
    }),
    mdx(),
    sitemap({
      // Attach accurate <lastmod> to post URLs from frontmatter; everything else
      // gets the build time. (Drafts never reach here — they aren't built.)
      serialize(item) {
        const slug = item.url.match(/\/posts\/([^/]+)\/?$/)?.[1];
        item.lastmod = (slug && LASTMOD_BY_SLUG[slug]) || new Date().toISOString();
        return item;
      },
    }),
    // Indexes the built HTML on astro:build:done — search is CI-automatic, no
    // extra workflow step. The component reads the bundle from BASE_URL/pagefind/.
    pagefind(),
  ],
  markdown: {
    remarkPlugins: [remarkReadingTime],
    rehypePlugins: [
      rehypeSlug,
      [
        rehypeAutolinkHeadings,
        {
          behavior: 'append',
          properties: headingAnchorProperties,
          // Empty on purpose: the `#` glyph is drawn by CSS (.heading-anchor::after).
          // A text node here becomes part of the heading's text, so every
          // table-of-contents entry ended in a stray `#`.
          content: [],
        },
      ],
    ],
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
