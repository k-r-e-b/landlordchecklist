/**
 * Checks the production build in dist/ (acceptance criteria 11 and 12).
 * Builds first if dist/ is missing or older than the sources.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REGIONS } from '../src/lib/reference.ts';
import { formatDate } from '../src/lib/dates.ts';

const root = join(__dirname, '..');
const dist = join(root, 'dist');

function newestMtime(dir: string): number {
  return readdirSync(dir).reduce((m, f) => {
    const p = join(dir, f);
    const s = statSync(p);
    return Math.max(m, s.isDirectory() ? newestMtime(p) : s.mtimeMs);
  }, 0);
}

const PAGES = [
  'index.html',
  'app/index.html',
  'what-information-do-i-need/index.html',
  'landlord-database-fee/index.html',
  'privacy/index.html',
  ...REGIONS.map((r) => `regions/${r.slug}/index.html`),
];

/** The exact production policy. Cloudflare injects its Web Analytics beacon at the edge, so only the CSP mentions it. */
const EXPECTED_CSP = [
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

const read = (f: string) => readFileSync(join(dist, f), 'utf8');
// Vitest sets NODE_ENV=test; a child `vite build` would inherit it and produce a development build
// (import.meta.env.DEV=true, no service worker). Always build in production mode here.
const buildEnv = { ...process.env, NODE_ENV: 'production' };
const meta = (html: string, re: RegExp) => re.exec(html)?.[1];

beforeAll(() => {
  const marker = join(dist, 'index.html');
  const stale = !existsSync(marker)
    || statSync(marker).mtimeMs < Math.max(newestMtime(join(root, 'src')), newestMtime(join(root, 'data')), newestMtime(join(root, 'public')), statSync(join(root, 'vite.config.ts')).mtimeMs);
  if (stale) execSync('npx vite build', { cwd: root, stdio: 'pipe', env: buildEnv });
});

describe('dist/ static output', () => {
  it('contains index.html, app/index.html and regions/<slug>/index.html for all 9 slugs', () => {
    expect(REGIONS).toHaveLength(9);
    for (const f of ['index.html', 'app/index.html', ...REGIONS.map((r) => `regions/${r.slug}/index.html`)]) {
      expect(existsSync(join(dist, f)), f).toBe(true);
    }
  });

  it('contains the answer pages, privacy page, sitemap.xml and robots.txt', () => {
    for (const f of ['what-information-do-i-need/index.html', 'landlord-database-fee/index.html', 'privacy/index.html', 'sitemap.xml', 'robots.txt']) {
      expect(existsSync(join(dist, f)), f).toBe(true);
    }
  });

  it('every page has a unique title, description and canonical URL', () => {
    const titles = new Set<string>();
    const descs = new Set<string>();
    const canon = new Set<string>();
    for (const f of PAGES) {
      const html = read(f);
      const t = meta(html, /<title>([^<]+)<\/title>/);
      const d = meta(html, /<meta name="description" content="([^"]+)"/);
      const c = meta(html, /<link rel="canonical" href="([^"]+)"/);
      expect(t && d && c, f).toBeTruthy();
      titles.add(t!);
      descs.add(d!);
      canon.add(c!);
      expect(html).toContain(`<meta property="og:url" content="${c}"`);
    }
    expect(titles.size).toBe(PAGES.length);
    expect(descs.size).toBe(PAGES.length);
    expect(canon.size).toBe(PAGES.length);
  });

  it('contains the 1200x630 PNG social preview image, under 200KB', () => {
    const file = join(dist, 'og-image.png');
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(png.subarray(12, 16).toString('latin1')).toBe('IHDR');
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(png.length).toBeLessThan(200_000);
  });

  it('every page has the Open Graph image and Twitter large image card tags', () => {
    const image = 'https://landlordchecklist.uk/og-image.png';
    const alt = 'Landlord Register-Ready: find your England PRS Database registration deadline and prepare your documents';
    for (const f of PAGES) {
      const html = read(f);
      const title = meta(html, /<title>([^<]+)<\/title>/);
      const description = meta(html, /<meta name="description" content="([^"]+)"/);
      expect(title && description, f).toBeTruthy();
      const tags = [...html.matchAll(/<meta (?:property|name)="((?:og:image|twitter:)[^"]*)" content="([^"]*)"/g)].map((m) => [m[1], m[2]]);
      // Compared as a list, so a duplicated tag fails too.
      expect(tags, f).toEqual([
        ['og:image', image],
        ['og:image:width', '1200'],
        ['og:image:height', '630'],
        ['og:image:alt', alt],
        ['twitter:card', 'summary_large_image'],
        ['twitter:title', title],
        ['twitter:description', description],
        ['twitter:image', image],
        ['twitter:image:alt', alt],
      ]);
    }
  });

  it('sitemap.xml lists every page canonical URL', () => {
    const sitemap = read('sitemap.xml');
    for (const f of PAGES) {
      const c = meta(read(f), /<link rel="canonical" href="([^"]+)"/)!;
      expect(sitemap, f).toContain(`<loc>${c}</loc>`);
    }
    expect(read('robots.txt')).toMatch(/Sitemap: https?:\/\/\S+\/sitemap\.xml/);
  });

  it('every page carries the not-legal-advice note, independence statement, GOV.UK links and last-checked date', () => {
    for (const f of PAGES) {
      const html = read(f);
      expect(html, f).toContain('It is not legal advice and is not affiliated with GOV.UK or MHCLG');
      expect(html, f).toContain('is an independent tool. It is not a government service');
      expect(html, f).toContain('href="https://www.gov.uk/register-your-rental-property"');
      expect(html, f).toContain('href="https://www.gov.uk/guidance/register-your-rental-property-service-guidance-for-landlords"');
      expect(html, f).toContain('Information last checked: 19 December 2026');
      expect(html, f).toContain('lang="en-GB"');
    }
  });

  it('every page footer has the feedback email link', () => {
    expect(PAGES).toHaveLength(14);
    for (const f of PAGES) {
      const footer = /<footer[\s\S]*<\/footer>/.exec(read(f))?.[0] ?? '';
      expect(footer, f).toMatch(/<a href="mailto:feedback@landlordchecklist\.uk\?subject=[^"\s]+&amp;body=[^"\s]+">Report a bug or suggest a fix<\/a>/);
    }
  });

  it('region pages are fully prerendered with their dates, councils and a targeted title', () => {
    for (const r of REGIONS) {
      const html = read(`regions/${r.slug}/index.html`);
      expect(meta(html, /<title>([^<]+)<\/title>/)).toContain(`${r.name} landlord registration deadline`);
      expect(html).toContain(`<h1 class="h1">${r.name} landlord registration deadline</h1>`);
      expect(html).toContain(formatDate(r.registration_opens));
      expect(html).toContain(formatDate(r.deadline));
      expect(html).toContain(r.council_areas_summary.replace(/&/g, '&amp;'));
      expect(html).toContain('"@type":"FAQPage"');
    }
  });

  it('the landing page has the finder, region table, free feature list, FAQ and WebApplication data', () => {
    const html = read('index.html');
    expect(html).toContain('id="finder-postcode"');
    expect(html).toContain('id="finder-region"');
    expect(html).toContain('Everything is free');
    for (const f of ['Unlimited properties', 'Certificate expiry dashboard', 'Printable registration pack', 'CSV export', 'JSON backup and restore']) {
      expect(html).toContain(f);
    }
    expect(html).toContain('"@type":"WebApplication"');
    expect(html).toContain('"price":"0"');
    for (const r of REGIONS) expect(html).toContain(`regions/${r.slug}/`);
  });

  it('the landing hero has the local-only privacy callout below the finder, linking to /privacy/', () => {
    const html = read('index.html');
    const bar = /<div class="trust-bar" role="note" data-local-only>([\s\S]*?)<\/div>/.exec(html);
    expect(bar).not.toBeNull();
    const text = bar![1];
    expect(text).toContain('100% local in your browser: no cloud, no servers, no account.');
    expect(text).toContain('Your checklist and details never leave this device.');
    expect(text).toMatch(/<a class="link" href="\/privacy\/">How privacy works<\/a>/);
    expect(text).toMatch(/<svg class="trust-icon"[^>]*aria-hidden="true"/);
    // Sits in the hero, after the finder and before the regions section; the postcode caption stays.
    const hero = html.slice(html.indexOf('id="finder"'), html.indexOf('id="regions-section"'));
    expect(hero).toContain('data-local-only');
    expect(hero).toContain('Only the postcode is sent, to postcodes.io, to look up the region.');
    // Not duplicated lower on the page.
    expect(html.split('How privacy works').length - 1).toBe(1);
  });

  it('the fee page shows the official examples', () => {
    const html = read('landlord-database-fee/index.html');
    expect(html).toContain('£5.34');
    expect(html).toContain('£39.60');
  });

  it('has no third-party scripts, styles or fonts in the build, and sets the exact CSP', () => {
    for (const f of PAGES) {
      const html = read(f);
      expect(html).not.toMatch(/<script[^>]+src="https?:/);
      expect(html).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:/);
      const policies = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/g)].map((m) => m[1]);
      expect(policies, f).toEqual([EXPECTED_CSP]);
      expect(html).not.toContain('lemonsqueezy');
    }
  });

  it('the privacy page discloses the cookie-free analytics', () => {
    const html = read('privacy/index.html');
    expect(html).toContain('We use no cookies');
    expect(html).toContain('Cloudflare Web Analytics');
    expect(html).not.toContain('no analytics');
  });

  it('region windows are a Gantt timeline from md up and stacked cards on phones, with the same data', () => {
    for (const f of ['index.html', 'regions/london/index.html']) {
      const html = read(f);
      const cards = /<ul class="region-cards"[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
      const timeline = /<div class="timeline" data-timeline[\s\S]*?<\/ol>/.exec(html)?.[0] ?? '';
      expect(cards, f).not.toBe('');
      expect(timeline, f).not.toBe('');
      expect(html, f).toContain('data-tl-today');
      for (const r of REGIONS) {
        for (const block of [cards, timeline]) {
          expect(block, `${f} ${r.slug}`).toContain(`regions/${r.slug}/`);
          expect(block, `${f} ${r.slug}`).toContain(formatDate(r.deadline));
        }
        expect(cards, `${f} ${r.slug}`).toContain(`data-status-short="${r.slug}"`);
        expect(timeline, `${f} ${r.slug}`).toContain(`data-tl-row="${r.slug}"`);
      }
    }
    expect(read('regions/london/index.html')).toMatch(/class="tl-link" href="\/regions\/london\/" aria-current="page"/);
    const css = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.css')).map((f) => read(`assets/${f}`)).join('\n');
    expect(css).toMatch(/\.region-cards\{/);
    expect(css).toMatch(/\.timeline\{/);
  });

  it('the landing page uses collapsible <details> FAQs, a checklist preview and the fee card', () => {
    const html = read('index.html');
    for (const label of ['Who registers', 'After you submit', 'Penalties']) {
      expect(html).toContain(`<details class="faq-item"><summary>${label}</summary>`);
    }
    expect(html).toContain('id="checklist-preview"');
    expect(html).toMatch(/class="fee-big"><span class="cur">£<\/span>65</);
  });

  it('contains no paid-tier, pricing or licensing wording anywhere (free v1)', () => {
    const files = [...PAGES, 'sw.js', 'sitemap.xml', '_headers',
      ...readdirSync(join(dist, 'assets')).map((f) => `assets/${f}`)];
    for (const f of files) {
      const text = read(f);
      expect(text, f).not.toMatch(/\bPlus\b/);
      expect(text, f).not.toContain('£17');
      expect(text, f).not.toMatch(/licence key|license key|license_key/i);
      expect(text, f).not.toMatch(/lemon\s?squeezy/i);
      expect(text, f).not.toMatch(/upgrade|coming soon|demo unlock/i);
    }
  });
});

describe('production mode', () => {
  it('dist/ is a production build (service worker registered)', () => {
    const js = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => read(`assets/${f}`)).join('\n');
    // registerServiceWorker() is dead-code-eliminated in development builds.
    expect(js).toContain('sw.js');
    // In development builds Vite inlines DEV as true; production inlines false.
    expect(js).not.toMatch(/DEV:\s*(!0|true)/);
  });
});

describe('offline support and base path', () => {
  it('emits a service worker that precaches every page and only handles same-origin requests', () => {
    const sw = read('sw.js');
    for (const f of PAGES) expect(sw).toContain(`"/${f.replace(/index\.html$/, '')}"`);
    expect(sw).toContain('url.origin !== self.location.origin');
  });

  it('supports a configurable base path (e.g. a GitHub Pages project site)', () => {
    const out = join(tmpdir(), `lrr-base-test-${process.pid}`);
    try {
      execSync(`npx vite build --outDir "${out}" --emptyOutDir`, { cwd: root, stdio: 'pipe', env: { ...buildEnv, BASE_PATH: '/landlord-register-ready/' } });
      const html = readFileSync(join(out, 'regions', 'london', 'index.html'), 'utf8');
      expect(html).toContain('href="/landlord-register-ready/landlord-database-fee/"');
      expect(html).toMatch(/src="\/landlord-register-ready\/assets\/[^"]+\.js"/);
      expect(html).toContain('/landlord-register-ready/regions/london/"');
      expect(html).toContain('<meta property="og:image" content="https://landlordchecklist.uk/landlord-register-ready/og-image.png"');
      expect(readFileSync(join(out, 'sw.js'), 'utf8')).toContain('const BASE = "/landlord-register-ready/"');
    } finally {
      rmSync(out, { recursive: true, force: true });
      // Restore the default-base HTML entries in the project root.
      execSync('npx vite build', { cwd: root, stdio: 'pipe', env: buildEnv });
    }
  }, 120_000);
});
