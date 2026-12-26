/**
 * Checks the production build in dist/ (acceptance criteria 11 and 12).
 * Builds first if dist/ is missing or older than the sources.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REGIONS, ref } from '../src/lib/reference.ts';
import { formatDate } from '../src/lib/dates.ts';
import { COUNCIL_PAGES, councilAreasIn, councilPagesIn } from '../src/lib/councils.ts';
import { SITE_UPDATED } from '../src/config.ts';
import { esc } from '../src/site/html.ts';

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
  'do-i-need-to-register/index.html',
  'what-information-do-i-need/index.html',
  'landlord-database-fee/index.html',
  'privacy/index.html',
  ...REGIONS.map((r) => `regions/${r.slug}/index.html`),
  'councils/index.html',
  ...COUNCIL_PAGES.map((c) => `councils/${c.slug}/index.html`),
];

const INDEXNOW_KEY = 'fa2b70b545c1e8c50fa7d0a54a64eca6';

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
const jsonLdOf = (html: string): any[] => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));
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
    for (const f of ['do-i-need-to-register/index.html', 'what-information-do-i-need/index.html', 'landlord-database-fee/index.html', 'privacy/index.html', 'sitemap.xml', 'robots.txt']) {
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

  it('sitemap.xml has one entry per page, dated with the last content update', () => {
    const sitemap = read('sitemap.xml');
    expect(SITE_UPDATED).toBe('2026-12-26');
    expect([...sitemap.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1])).toEqual(PAGES.map(() => SITE_UPDATED));
    expect(sitemap.match(/<loc>/g)).toHaveLength(PAGES.length);
    expect(sitemap).not.toContain('404');
  });

  it('contains the IndexNow key file unchanged', () => {
    const name = `${INDEXNOW_KEY}.txt`;
    expect(read(name).trim()).toBe(INDEXNOW_KEY);
    expect(readFileSync(join(dist, name))).toEqual(readFileSync(join(root, 'public', name)));
  });

  it('404.html is a noindex page with the shared header and footer, built assets and the CSP', () => {
    const html = read('404.html');
    const home = read('index.html');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain('<h1 class="h1">Page not found</h1>');
    const main = /<main[\s\S]*<\/main>/.exec(html)![0];
    expect(main).toContain('href="/"');
    expect(main).toContain('href="/app/"');
    for (const re of [/<header[\s\S]*<\/header>/, /<footer[\s\S]*<\/footer>/]) {
      expect(re.exec(html)?.[0]).toBe(re.exec(home)![0]);
    }
    const css = meta(html, /<link rel="stylesheet" href="\/([^"]+)"/)!;
    expect(existsSync(join(dist, css)), css).toBe(true);
    expect(html).not.toContain('/src/');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('rel="canonical"');
    expect(meta(html, /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/)).toBe(EXPECTED_CSP);
    expect(read('sw.js')).not.toContain('404');
  });

  it('every page links to the source code, and no page has a dead internal link', () => {
    for (const f of [...PAGES, '404.html']) {
      const html = read(f);
      expect(html, f).toContain('href="https://github.com/k-r-e-b/landlordchecklist"');
      for (const [, path] of html.matchAll(/href="(\/[^"#?]*)/g)) {
        expect(existsSync(join(dist, path!.endsWith('/') ? `${path}index.html` : path!)), `${f} -> ${path}`).toBe(true);
      }
    }
  });

  it('guide, region and council pages have BreadcrumbList data ending at their canonical URL', () => {
    for (const f of PAGES.filter((p) => !['index.html', 'app/index.html', 'privacy/index.html'].includes(p))) {
      const html = read(f);
      const crumbs = jsonLdOf(html).find((d) => d['@type'] === 'BreadcrumbList')?.itemListElement;
      expect(crumbs?.[0].item, f).toBe('https://landlordchecklist.uk/');
      expect(crumbs?.at(-1).item, f).toBe(meta(html, /<link rel="canonical" href="([^"]+)"/));
    }
  });

  it('council pages have the right region dates, links and FAQ data', () => {
    const sitemap = read('sitemap.xml');
    for (const c of COUNCIL_PAGES) {
      const { region } = c.area;
      const html = read(`councils/${c.slug}/index.html`);
      const deadline = formatDate(region.deadline);
      const heading = esc(`${c.name} landlord register deadline: ${deadline}`);
      const canonicalUrl = `https://landlordchecklist.uk/councils/${c.slug}/`;
      expect(html).toContain(`<title>${heading}</title>`);
      expect(html).toContain(`<h1 class="h1">${heading}</h1>`);
      expect(html).toContain(`<link rel="canonical" href="${canonicalUrl}"`);
      expect(sitemap).toContain(`<loc>${canonicalUrl}</loc>`);
      expect(meta(html, /<meta name="description" content="([^"]+)"/)).toContain(deadline);
      expect(html).toContain(`<dt>Registration opens</dt><dd>${formatDate(region.registration_opens)}</dd>`);
      expect(html).toContain(`<dt>Deadline</dt><dd>${deadline}</dd>`);
      expect(html).toContain('(before midnight)');
      expect(html).toContain('£65 per property per year');
      for (const link of [`/app/?region=${region.slug}`, '/#finder', `/regions/${region.slug}/`, '/landlord-database-fee/', '/what-information-do-i-need/', '/councils/']) {
        expect(html, `${c.slug} ${link}`).toContain(`href="${link}"`);
      }
      for (const a of [...councilAreasIn(region), ...c.nearby, ...c.otherRegion]) expect(html, c.slug).toContain(esc(a.name));
      if (c.isCity) expect(html).toContain(`${c.name} is in the ${c.area.authority} area`);
      const faq = jsonLdOf(html).find((d) => d['@type'] === 'FAQPage');
      expect(faq.mainEntity.length).toBeGreaterThanOrEqual(5);
      for (const q of faq.mainEntity) {
        expect(html, c.slug).toContain(`<summary>${esc(q.name)}</summary>`);
        expect(html, c.slug).toContain(`<p>${esc(q.acceptedAnswer.text)}</p>`);
      }
    }
  });

  it('the councils index and region pages link to every council page, and the home page links to the index', () => {
    const index = read('councils/index.html');
    for (const r of REGIONS) {
      const regionHtml = read(`regions/${r.slug}/index.html`);
      expect(index).toContain(`Deadline ${formatDate(r.deadline)} (before midnight)`);
      for (const c of councilPagesIn(r)) {
        expect(index).toContain(`href="/councils/${c.slug}/"`);
        expect(regionHtml).toContain(`href="/councils/${c.slug}/"`);
      }
    }
    const homeMain = /<main[\s\S]*<\/main>/.exec(read('index.html'))![0];
    expect(homeMain).toContain('href="/councils/"');
    expect(homeMain).toContain('PRS) Database, created under the Renters\' Rights Act 2025');
  });

  it('new pages have no em dashes', () => {
    for (const f of ['index.html', '404.html', 'do-i-need-to-register/index.html', 'councils/index.html', ...COUNCIL_PAGES.map((c) => `councils/${c.slug}/index.html`)]) {
      expect(read(f), f).not.toMatch(/\u2014|&mdash;/);
    }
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
    expect(PAGES).toHaveLength(76);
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
    expect(text).toContain('Stored only in your browser: no account, no cloud copy.');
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

  it('the who-must-register page has the data wording, and other pages link to it from their main content', () => {
    const mainOf = (f: string) => /<main[\s\S]*<\/main>/.exec(read(f))![0];
    const html = read('do-i-need-to-register/index.html');
    const main = mainOf('do-i-need-to-register/index.html');
    expect(html).toContain('<title>Do I need to register as a landlord? PRS Database rules, England</title>');
    expect(main).toContain('<h1 class="h1">Do I need to register my rental property?</h1>');
    const who = ref.who_must_register;
    for (const text of [who.rule, who.joint_landlords, who.partnerships, who.hmo, who.exceptions[0]!.text, ref.jurisdiction,
      ref.region_rules.occupied_only_during_rollout, ref.region_rules.early_registration_note, ...ref.penalties.map((p) => p.text)]) {
      expect(main).toContain(esc(text));
    }
    for (const url of [who.exceptions[0]!.source, ...Object.values(ref.postcode_lookup.other_nations_links), '/app/', '/#finder']) {
      expect(main).toContain(`href="${url}"`);
    }
    expect(jsonLdOf(html).map((d) => d['@type'])).toEqual(['BreadcrumbList']);
    const linking = ['index.html', 'what-information-do-i-need/index.html', ...REGIONS.map((r) => `regions/${r.slug}/index.html`), ...COUNCIL_PAGES.map((c) => `councils/${c.slug}/index.html`)];
    for (const f of linking) expect(mainOf(f), f).toContain('href="/do-i-need-to-register/"');
    expect(mainOf('what-information-do-i-need/index.html')).toContain('id="who"');
  });

  it('the fee page shows the official examples', () => {
    const html = read('landlord-database-fee/index.html');
    expect(html).toContain('£5.34');
    expect(html).toContain('£39.60');
  });

  it('the fee page shows the first-property fee for all 9 regions on the opening date and deadline', () => {
    const html = read('landlord-database-fee/index.html');
    const section = /<h3 class="h3">First-property fee by region<\/h3>[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
    const rows = [...section.matchAll(/<tr><th scope="row"><a class="link" href="([^"]+)">([^<]+)<\/a><\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)].map((m) => m.slice(1));
    // Fixed values worked out from GOV.UK's formula, so a change in proRataFee or the dates fails here.
    expect(rows).toEqual([
      ['/regions/west-midlands/', 'West Midlands', '£5.34', '£21.31'],
      ['/regions/east-of-england/', 'East of England', '£10.86', '£26.81'],
      ['/regions/east-midlands/', 'East Midlands', '£16.38', '£32.14'],
      ['/regions/south-east/', 'South East', '£21.48', '£37.65'],
      ['/regions/yorkshire-and-the-humber/', 'Yorkshire and the Humber', '£26.99', '£42.97'],
      ['/regions/north-west/', 'North West', '£32.32', '£48.48'],
      ['/regions/north-east/', 'North East', '£37.82', '£53.98'],
      ['/regions/london/', 'London', '£43.15', '£59.31'],
      ['/regions/south-west/', 'South West', '£48.66', '£64.82'],
    ]);
    expect(section).not.toMatch(/\u2014|&mdash;/);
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

  it('the privacy page discloses the feature counts, and no page claims there is no server', () => {
    const html = read('privacy/index.html');
    expect(html).toContain('landlordchecklist.uk/api/count');
    expect(html).toContain('daily total per feature');
    expect(html).toContain('Global Privacy Control');
    for (const f of PAGES) expect(read(f), f).not.toMatch(/no servers?\b|nothing you type is sent/i);
  });

  it('ships the counting Worker at the root, limited to /api/, with no secrets', () => {
    const worker = read('_worker.js');
    expect(worker).toBe(readFileSync(join(root, 'public', '_worker.js'), 'utf8'));
    expect(JSON.parse(read('_routes.json'))).toEqual({ version: 1, include: ['/api/*'], exclude: [] });
    // The token is only ever read from the environment; no ids, keys or email addresses.
    expect(worker.match(/\S*STATS_TOKEN\S*/g)).toEqual(['env.STATS_TOKEN)))']);
    expect(worker).not.toMatch(/[0-9a-f]{32}|[\w.]+@[\w-]+\.\w+/i);
    expect(read('sw.js')).not.toContain('_worker.js');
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
    expect(sw).toContain("if (url.pathname.startsWith('/api/')) return;");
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
      const notFound = readFileSync(join(out, '404.html'), 'utf8');
      expect(notFound).toMatch(/<link rel="stylesheet" href="\/landlord-register-ready\/assets\/[^"]+\.css"/);
      expect(notFound).toContain('href="/landlord-register-ready/app/"');
      expect(notFound).not.toMatch(/href="\/(?!landlord-register-ready\/)/);
      expect(readFileSync(join(out, 'sw.js'), 'utf8')).toContain('const BASE = "/landlord-register-ready/"');
    } finally {
      rmSync(out, { recursive: true, force: true });
      // Restore the default-base HTML entries in the project root.
      execSync('npx vite build', { cwd: root, stdio: 'pipe', env: buildEnv });
    }
  }, 120_000);
});
