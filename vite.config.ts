import { defineConfig, loadEnv, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages, buildRobots, buildSitemap } from './src/site/pages.ts';
import { normaliseBase, type SiteContext } from './src/site/layout.ts';
import { serviceWorkerSource } from './src/lib/sw-template.ts';
import { createHash } from 'node:crypto';

const root = dirname(fileURLToPath(import.meta.url));

/**
 * Content Security Policy for production builds. The app itself only contacts postcodes.io.
 * The cloudflareinsights.com origins allow Cloudflare Web Analytics (cookie-free), whose beacon
 * script Cloudflare injects at the edge; it is not part of this build.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://api.postcodes.io https://cloudflareinsights.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/**
 * Renders every public page (src/site/pages.ts) to static HTML files that Vite then uses as
 * multi-page entries, so dist/ contains fully prerendered HTML. Also emits sitemap.xml and robots.txt.
 */
function prerenderPages(ctx: SiteContext): Plugin {
  const pages = buildPages(ctx);
  for (const p of pages) {
    const file = resolve(root, p.file);
    mkdirSync(dirname(file), { recursive: true });
    // Only rewrite when changed, to avoid needless dev-server reloads.
    if (!existsSync(file) || readFileSync(file, 'utf8') !== p.html) writeFileSync(file, p.html);
  }
  return {
    name: 'lrr-prerender-pages',
    config() {
      return {
        build: {
          rollupOptions: {
            input: Object.fromEntries(pages.map((p) => [p.path ? p.path.replace(/\/$/, '').replace(/\//g, '-') : 'index', resolve(root, p.file)])),
          },
        },
      };
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, hctx) {
        // CSP only in production output (the dev server injects inline styles/scripts for HMR).
        if (hctx.server) return html;
        return html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
      },
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: buildSitemap(ctx, pages) });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: buildRobots(ctx) });
    },
    writeBundle(options, bundle) {
      // Service worker with a precache list of every page and asset in this build. Only the Latin
      // upright font is precached; the other subsets are cached on first use.
      const files = Object.keys(bundle)
        .filter((f) => /\.(html|js|css|svg)$/.test(f) || /-latin-wght-normal-[\w-]+\.woff2$/.test(f))
        .map((f) => f.replace(/(^|\/)index\.html$/, '$1'))
        .concat(['favicon.svg'])
        .filter((f, i, all) => all.indexOf(f) === i)
        .sort();
      const hash = createHash('sha256');
      for (const name of Object.keys(bundle).sort()) {
        const chunk = bundle[name]!;
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : chunk.source);
      }
      const version = hash.digest('hex').slice(0, 12);
      writeFileSync(resolve(options.dir ?? resolve(root, 'dist'), 'sw.js'), serviceWorkerSource(version, files, ctx.base));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const base = normaliseBase(env.BASE_PATH);
  const siteUrl = (env.VITE_SITE_URL || 'https://landlordchecklist.uk').replace(/\/+$/, '');
  return {
    base,
    plugins: [tailwindcss(), prerenderPages({ base, siteUrl })],
    build: { outDir: 'dist', emptyOutDir: true, target: 'es2020' },
  };
});
