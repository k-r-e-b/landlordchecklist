import puppeteer from 'puppeteer-core';
// Optional real-browser smoke test. Usage:
//   npm run build && (cd dist && python3 -m http.server 4174) &
//   npm i --no-save puppeteer-core && CHROME_PATH=/path/to/chrome node scripts/smoke-e2e.mjs
// Note: sends the SPEC sample postcodes (only) to api.postcodes.io.
const base = process.env.BASE_URL ?? 'http://localhost:4174';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, protocolTimeout: 30000, args: ['--no-sandbox'] });
const page = await browser.newPage();
const requests = [];
const consoleErrors = [];
page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) requests.push(r.url()); });
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
const ok = (cond, msg) => console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`);

async function finder(pc) {
  await page.goto(base + '/', { waitUntil: 'networkidle0' });
  await page.type('#finder-postcode', pc);
  await page.click('[data-finder-form] button[type=submit]');
  await page.waitForSelector('[data-finder-result] .result-card', { timeout: 15000 });
  return page.$eval('[data-finder-result]', (e) => e.textContent.replace(/\s+/g, ' '));
}
let t = await finder('b1 1bb');
ok(t.includes('West Midlands') && t.includes('15 December 2026') && t.includes('14 March 2027') && t.includes('Open now'), 'B1 1BB -> West Midlands, 15 December 2026, 14 March 2027, Open now');
t = await finder('LS1 4AP');
ok(t.includes('Yorkshire and the Humber'), 'LS1 4AP -> "Yorkshire and the Humber"');
t = await finder('B1 1AA');
ok(t.includes("We couldn't find that postcode. Check it or choose your region."), 'B1 1AA -> not-found message');
ok(await page.evaluate(() => document.activeElement?.id === 'finder-region'), 'B1 1AA -> focus moves to region dropdown');
for (const [pc, link] of [['EH1 1YZ', 'landlordregistrationscotland'], ['CF10 1EP', 'rentsmart.gov.wales'], ['BT1 5GS', 'nidirect']]) {
  t = await finder(pc);
  const href = await page.$eval('[data-finder-result] a', (a) => a.href);
  ok(t.includes('This database is for England only') && href.includes(link), `${pc} -> non-England note with ${link} link`);
}

// Offline region dropdown
await page.goto(base + '/', { waitUntil: 'networkidle0' });
await page.setOfflineMode(true);
await page.select('#finder-region', 'london');
t = await page.$eval('[data-finder-result]', (e) => e.textContent.replace(/\s+/g, ' '));
ok(t.includes('London') && t.includes('14 October 2027'), 'Region dropdown works offline');
await page.type('#finder-postcode', 'B1 1BB');
await page.click('[data-finder-form] button[type=submit]');
await page.waitForSelector('[data-result="network-error"]', { timeout: 10000 });
ok(true, 'Network failure falls back to the dropdown message');
await page.setOfflineMode(false);

// Landing page at phone widths: region cards, no horizontal overflow
for (const width of [360, 390, 430]) {
  await page.setViewport({ width, height: 800, deviceScaleFactor: 1 });
  await page.goto(base + '/', { waitUntil: 'networkidle0' });
  const m = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cards: getComputedStyle(document.querySelector('.region-cards')).display !== 'none',
    table: getComputedStyle(document.querySelector('.timeline')).display !== 'none',
  }));
  ok(m.overflow <= 0 && m.cards && !m.table, `${width}px: region cards shown, timeline hidden, no horizontal overflow (${m.overflow}px)`);
}
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.goto(base + '/', { waitUntil: 'networkidle0' });
ok(await page.evaluate(() => getComputedStyle(document.querySelector('.timeline')).display !== 'none' && getComputedStyle(document.querySelector('.region-cards')).display === 'none'), '1280px: Gantt timeline shown');

// App: checklist, persistence, every feature free
await page.goto(base + '/app/?region=south-east', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(base + '/app/?region=south-east', { waitUntil: 'networkidle0' });
ok((await page.$eval('#app', (e) => e.textContent)).includes('14 June 2027'), '?region=south-east applied in the app');
await page.click('#toggle-all-sections'); // sections start collapsed apart from the first incomplete one
await page.click('#st-p-p_address-have_it');
await page.type('#val-p-p_address', '1 Test Road, Reading');
await page.click('#st-p-t_rent-agent');
const meter1 = await page.$eval('#meter-overall [role=progressbar]', (e) => e.getAttribute('aria-valuenow'));
ok(meter1 === '9', `Meter updates (2 of 21 -> ${meter1}%)`);
await new Promise((r) => setTimeout(r, 400));
await page.reload({ waitUntil: 'networkidle0' });
const persisted = await page.evaluate(() => ({
  have: document.querySelector('#st-p-p_address-have_it').checked,
  val: document.querySelector('#val-p-p_address').value,
  url: location.search,
}));
ok(persisted.have && persisted.val === '1 Test Road, Reading', 'Data survives a reload');
ok(persisted.url === '', '?region parameter removed from the URL after use');
await page.click('[data-action="add-property"]');
await page.waitForSelector('#prop-switch');
ok((await page.$$eval('#prop-switch option', (o) => o.length)) === 2, 'Second property added for free');
for (const hash of ['#certificates', '#pack', '#settings']) {
  await page.goto(base + '/app/' + hash, { waitUntil: 'networkidle0' });
  t = await page.$eval('#app', (e) => e.textContent);
  ok(!/\bPlus\b|£17|licence key|Upgrade|Coming soon/i.test(t) && !(await page.$('#upgrade-panel')), `${hash}: unlocked, no paid-tier wording`);
}

console.log("non-postcodes requests:", requests.filter((u) => !u.startsWith("https://api.postcodes.io")).map((u) => u.slice(0, 80)));
const external = [...new Set(requests.map((u) => new URL(u).origin))];
ok(external.every((o) => o === 'https://api.postcodes.io'), `External requests only to: ${external.join(', ')}`);
ok(requests.every((u) => !u.includes('Test%20Road') && !u.includes('Test Road')), 'No checklist data in any request');
ok(consoleErrors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|404/.test(e)).length === 0, `No unexpected console errors (${consoleErrors.length} expected network/404 logs)`);
await browser.close();

// Offline after first load (service worker)
{
  const b2 = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, protocolTimeout: 30000, args: ['--no-sandbox'] });
  const p2 = await b2.newPage();
  await p2.goto(base + '/app/', { waitUntil: 'networkidle0' });
  await p2.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('no service worker')), 10000))]));
  await p2.reload({ waitUntil: 'networkidle0' });
  await p2.setOfflineMode(true);
  await p2.reload({ waitUntil: 'domcontentloaded' });
  await p2.waitForSelector('#meter-overall', { timeout: 10000 }).catch(() => null);
  ok(!!(await p2.$('#meter-overall')), 'App reloads and works offline after first load');
  await p2.goto(base + '/regions/london/', { waitUntil: 'domcontentloaded' }).catch(() => null);
  ok((await p2.title()).includes('London landlord registration deadline'), 'Region page available offline (precached)');
  await b2.close();
}
