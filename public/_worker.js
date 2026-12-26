/**
 * Cloudflare Pages Worker ("advanced mode"): anonymous daily totals of feature use.
 * POST /api/count adds one to today's total for an allowed event name. GET /api/stats reads the totals.
 * It never stores or logs IP addresses, user agents, referrers or anything a visitor enters.
 * Everything else is served from the static site. Only the default export is allowed in a Worker module.
 */

/** Keep in step with COUNT_EVENTS in src/lib/count.ts (tests/worker.test.ts checks this). */
const EVENTS = new Set([
  'finder_postcode_lookup',
  'finder_region_selected',
  'fee_calculated',
  'app_opened',
  'app_postcode_lookup',
  'app_region_selected',
  'landlord_type_chosen',
  'checklist_item_updated',
  'checklist_5_items_updated',
  'property_added',
  'pack_printed',
  'csv_downloaded',
  'backup_downloaded',
  'backup_restored',
]);

const MAX_BODY_BYTES = 40;
const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|httpclient|scrapy/i;
const NO_STORE = { 'Cache-Control': 'no-store' };

const CREATE_SQL = 'CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, event)) WITHOUT ROWID';
/** The daily cap per event limits writes if someone abuses the endpoint. */
const UPSERT_SQL = 'INSERT INTO counts (day, event, n) VALUES (?1, ?2, 1) ON CONFLICT (day, event) DO UPDATE SET n = n + 1 WHERE n < 5000';
const STATS_SQL = 'SELECT day, event, n FROM counts WHERE day >= ?1 ORDER BY day DESC, event';

const text = (body, status, headers) => new Response(body, { status, headers: { ...NO_STORE, 'Content-Type': 'text/plain; charset=utf-8', ...headers } });
const json = (data, status = 200) => Response.json(data, { status, headers: NO_STORE });

/** Today in Europe/London as YYYY-MM-DD. */
function londonToday() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The `n` calendar days ending on `today`, newest first. */
function lastDays(today, n) {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(end - i * 86_400_000).toISOString().slice(0, 10));
}

let tableReady = false;

/** Create the table once per isolate, so setup works even if the SQL was never run by hand. */
async function ensureTable(db) {
  if (tableReady) return;
  await db.prepare(CREATE_SQL).run();
  tableReady = true;
}

async function record(db, event) {
  try {
    if (!db) return;
    await ensureTable(db);
    await db.prepare(UPSERT_SQL).bind(londonToday(), event).run();
  } catch {
    // A missed count does not matter.
  }
}

/** The body as text, or null if it is longer than the limit. Stops reading at the limit. */
async function readShortBody(request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

async function handleCount(request, env, ctx, url) {
  if (request.method !== 'POST') return text('Method not allowed', 405, { Allow: 'POST' });
  const site = request.headers.get('Sec-Fetch-Site');
  if (request.headers.get('Origin') !== url.origin || (site && site !== 'same-origin')) return text('Forbidden', 403);
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) return text('Bad request', 400);
  const event = await readShortBody(request).catch(() => null);
  if (event === null || !EVENTS.has(event)) return text('Bad request', 400);
  // Bots get the same answer as everyone else, but are not counted.
  const ua = request.headers.get('User-Agent');
  if (ua && !BOT_UA.test(ua)) ctx.waitUntil(record(env.DB, event));
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** Compares SHA-256 digests, so the time taken does not reveal how much of the token matched. */
async function isAuthorised(request, token) {
  const given = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token || !given) return false;
  const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([digest(given), digest(token)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

async function handleStats(request, env, url) {
  if (request.method !== 'GET') return text('Method not allowed', 405, { Allow: 'GET' });
  if (!(await isAuthorised(request, env.STATS_TOKEN))) return json({ error: 'Unauthorised' }, 401);
  if (!env.DB) return json({ error: 'Database not configured' }, 503);
  const asked = Number.parseInt(url.searchParams.get('days') ?? '', 10);
  const days = lastDays(londonToday(), Number.isNaN(asked) ? 8 : Math.min(90, Math.max(1, asked)));
  try {
    await ensureTable(env.DB);
    const { results } = await env.DB.prepare(STATS_SQL).bind(days.at(-1)).all();
    return json({
      timezone: 'Europe/London',
      days: days.map((day) => ({
        day,
        events: Object.fromEntries(results.filter((r) => r.day === day).map((r) => [r.event, r.n])),
      })),
    });
  } catch {
    return json({ error: 'Database error' }, 503);
  }
}

export default {
  async fetch(request, env, ctx) {
    let isApi = false;
    try {
      const url = new URL(request.url);
      isApi = url.pathname.startsWith('/api/');
      if (url.pathname === '/api/count') return await handleCount(request, env, ctx, url);
      if (url.pathname === '/api/stats') return await handleStats(request, env, url);
      if (isApi) return text('Not found', 404);
    } catch {
      if (isApi) return text('Server error', 500);
    }
    return env.ASSETS.fetch(request);
  },
};
