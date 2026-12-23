import { APP_NAME, feedbackMailto } from '../config.ts';
import { esc, jsonLd } from './html.ts';
import { regionPath } from './routes.ts';
import { INDEPENDENT_TEXT, LAST_CHECKED_TEXT, legalNoticeHtml } from './notice.ts';
import { REGIONS } from '../lib/reference.ts';

export interface SiteContext {
  /** Base path with leading and trailing slash, e.g. "/" or "/landlord-register-ready/". */
  base: string;
  /** Public origin without trailing slash, e.g. "https://example.com". */
  siteUrl: string;
}

export interface PageMeta {
  /** Path relative to the base, with trailing slash ("" for home, "regions/london/"). */
  path: string;
  title: string;
  description: string;
  /** Which client entry script to load. */
  entry: 'site' | 'app';
  structuredData?: unknown[];
  /** Nav item to mark as current. */
  nav?: 'home' | 'info' | 'fee' | 'privacy' | 'app' | 'regions';
  bodyClass?: string;
}

export function normaliseBase(base: string | undefined): string {
  let b = (base ?? '/').trim() || '/';
  if (!b.startsWith('/')) b = `/${b}`;
  if (!b.endsWith('/')) b = `${b}/`;
  return b;
}

export function href(ctx: SiteContext, path: string): string {
  return `${ctx.base}${path}`;
}

export function canonical(ctx: SiteContext, path: string): string {
  return `${ctx.siteUrl}${ctx.base}${path}`;
}

const ENTRY_SRC: Record<PageMeta['entry'], string> = {
  site: '/src/entries/site.ts',
  app: '/src/entries/app.ts',
};

/** House outline with a forest-green tick (same drawing as public/favicon.svg). */
const BRAND_MARK = '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 26 26"><path d="M4 12 13 4l9 8v10H4z" fill="none" stroke="#1C1B19" stroke-width="1.6" stroke-linejoin="round"/><path d="m9.5 16 2.5 2.5 5-5" fill="none" stroke="#1E4D3B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function navLink(meta: PageMeta, key: NonNullable<PageMeta['nav']>, url: string, text: string, extraClass = ''): string {
  const current = meta.nav === key ? ' aria-current="page"' : '';
  return `<li><a class="nav-link${extraClass ? ` ${extraClass}` : ''}" href="${esc(url)}"${current}>${esc(text)}</a></li>`;
}

export function renderPage(ctx: SiteContext, meta: PageMeta, body: string): string {
  const url = canonical(ctx, meta.path);
  const sd = (meta.structuredData ?? []).map(jsonLd).join('\n    ');
  return `<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(meta.title)}</title>
    <meta name="description" content="${esc(meta.description)}" />
    <link rel="canonical" href="${esc(url)}" />
    <meta name="theme-color" content="#F6F2EA" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(APP_NAME)}" />
    <meta property="og:locale" content="en_GB" />
    <meta property="og:title" content="${esc(meta.title)}" />
    <meta property="og:description" content="${esc(meta.description)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta name="twitter:card" content="summary" />
    <link rel="icon" href="${esc(ctx.base)}favicon.svg" type="image/svg+xml" />
    ${sd}
    <script type="module" src="${ENTRY_SRC[meta.entry]}"></script>
  </head>
  <body class="${esc(meta.bodyClass ?? '')}">
    <a class="skip-link" href="#main">Skip to main content</a>
    <header class="site-chrome site-header">
      <div class="container header-inner">
        <a class="brand" href="${esc(href(ctx, ''))}">
          ${BRAND_MARK}
          <span>${esc(APP_NAME)}</span>
        </a>
        <nav aria-label="Main">
          <ul class="nav-list">
            ${navLink(meta, 'regions', href(ctx, '#regions'), 'Deadlines')}
            ${navLink(meta, 'info', href(ctx, 'what-information-do-i-need/'), 'What you need')}
            ${navLink(meta, 'fee', href(ctx, 'landlord-database-fee/'), 'Fee')}
            ${navLink(meta, 'privacy', href(ctx, 'privacy/'), 'Privacy')}
            ${navLink(meta, 'app', href(ctx, 'app/'), 'Open the checklist', 'nav-cta')}
          </ul>
        </nav>
      </div>
    </header>
    <main id="main" tabindex="-1">
${body}
    </main>
    ${renderFooter(ctx)}
  </body>
</html>
`;
}

export function renderFooter(ctx: SiteContext): string {
  const regionLinks = REGIONS.map(
    (r) => `<li><a href="${esc(href(ctx, regionPath(r.slug)))}">${esc(r.name)}</a></li>`,
  ).join('');
  return `<footer class="site-chrome site-footer" aria-labelledby="footer-heading">
      <div class="container">
        <h2 id="footer-heading" class="sr-only">About this site</h2>
        <div class="footer-brand"><strong>${esc(APP_NAME)}</strong><span>Free · England only · Your answers stay in this browser</span></div>
        <div class="footer-grid">
          <div>
            <h3 class="footer-title">Deadlines by region</h3>
            <ul class="footer-list footer-cols">${regionLinks}</ul>
          </div>
          <div>
            <h3 class="footer-title">Guides</h3>
            <ul class="footer-list">
              <li><a href="${esc(href(ctx, 'what-information-do-i-need/'))}">What information do I need?</a></li>
              <li><a href="${esc(href(ctx, 'landlord-database-fee/'))}">Landlord database fee</a></li>
              <li><a href="${esc(href(ctx, 'privacy/'))}">Privacy</a></li>
              <li><a href="${esc(href(ctx, 'app/'))}">Open the checklist</a></li>
              <li><a href="${esc(feedbackMailto())}">Report a bug or suggest a fix</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-notice">
          ${legalNoticeHtml()}
          <p>${esc(INDEPENDENT_TEXT)}</p>
          <p class="footer-checked">${esc(LAST_CHECKED_TEXT)}</p>
        </div>
      </div>
    </footer>`;
}
