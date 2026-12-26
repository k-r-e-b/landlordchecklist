import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COUNT_EVENTS } from '../src/lib/count.ts';

const ORIGIN = 'https://landlordchecklist.uk';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0';
const TOKEN = 'test-token';

interface Query { sql: string; binds: unknown[] }
interface Worker { fetch(request: Request, env: Record<string, unknown>, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> }

let worker: Worker;

beforeEach(async () => {
  // A fresh module each time, because the Worker remembers that it has created the table.
  vi.resetModules();
  // @ts-expect-error plain JavaScript with no types
  worker = (await import('../public/_worker.js')).default as Worker;
  vi.useFakeTimers({ now: new Date('2026-12-26T12:00:00Z'), toFake: ['Date'] });
  return () => vi.useRealTimers();
});

function fakeDb(rows: { day: string; event: string; n: number }[] = [], fail = false) {
  const queries: Query[] = [];
  const statement = (sql: string, binds: unknown[] = []) => {
    const execute = async () => {
      if (fail) throw new Error('D1 is down');
      queries.push({ sql, binds });
      return { results: rows };
    };
    return { bind: (...b: unknown[]) => statement(sql, b), run: execute, all: execute };
  };
  return { queries, upserts: () => queries.filter((q) => q.sql.startsWith('INSERT')), prepare: (sql: string) => statement(sql) };
}

async function send(request: Request, env: Record<string, unknown> = {}) {
  const pending: Promise<unknown>[] = [];
  const assets = vi.fn(async (_request: Request) => new Response('static page'));
  const res = await worker.fetch(request, { ASSETS: { fetch: assets }, ...env }, { waitUntil: (p) => void pending.push(p) });
  await Promise.all(pending);
  return { res, assets };
}

function countRequest(body: string, headers: Record<string, string> = {}, origin = ORIGIN) {
  return new Request(`${origin}/api/count`, { method: 'POST', body, headers: { Origin: origin, 'User-Agent': UA, ...headers } });
}

function statsRequest(query = '', authorization?: string) {
  return new Request(`${ORIGIN}/api/stats${query}`, { headers: authorization ? { Authorization: authorization } : {} });
}

describe('POST /api/count', () => {
  it('has the same event list as the client', () => {
    const source = readFileSync(join(__dirname, '..', 'public', '_worker.js'), 'utf8');
    const list = /const EVENTS = new Set\(\[([\s\S]*?)\]\)/.exec(source)![1]!;
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...COUNT_EVENTS]);
  });

  it('accepts every client event and adds one to today\'s total, creating the table once', async () => {
    const db = fakeDb();
    for (const name of COUNT_EVENTS) {
      const { res } = await send(countRequest(name, { 'Sec-Fetch-Site': 'same-origin' }), { DB: db });
      expect(res.status, name).toBe(204);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(db.upserts().map((q) => q.binds)).toEqual(COUNT_EVENTS.map((name) => ['2026-12-26', name]));
    expect(db.upserts()[0]!.sql).toContain('ON CONFLICT (day, event) DO UPDATE SET n = n + 1 WHERE n < 5000');
    expect(db.queries.filter((q) => q.sql.startsWith('CREATE TABLE IF NOT EXISTS counts'))).toHaveLength(1);
  });

  it('uses the date in London, not UTC', async () => {
    vi.setSystemTime(new Date('2027-06-30T23:30:00Z'));
    const db = fakeDb();
    await send(countRequest('app_opened'), { DB: db });
    expect(db.upserts()[0]!.binds).toEqual(['2027-07-01', 'app_opened']);
  });

  it('accepts a preview deployment\'s own origin', async () => {
    const { res } = await send(countRequest('app_opened', {}, 'https://abc.landlordchecklist.pages.dev'), { DB: fakeDb() });
    expect(res.status).toBe(204);
  });

  it('rejects unknown names, empty bodies and oversized bodies', async () => {
    const db = fakeDb();
    for (const body of ['nope', '', 'app_opened\n', 'constructor', 'x'.repeat(41), 'é'.repeat(21), 'x'.repeat(100_000)]) {
      expect((await send(countRequest(body), { DB: db })).res.status, body.slice(0, 50)).toBe(400);
    }
    expect((await send(countRequest('app_opened', { 'Content-Length': '41' }), { DB: db })).res.status).toBe(400);
    expect(db.queries).toEqual([]);
  });

  it('only allows POST', async () => {
    for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS']) {
      const { res } = await send(new Request(`${ORIGIN}/api/count`, { method, headers: { Origin: ORIGIN } }));
      expect(res.status, method).toBe(405);
    }
  });

  it('rejects other sites and requests with no origin', async () => {
    const db = fakeDb();
    const noOrigin = new Request(`${ORIGIN}/api/count`, { method: 'POST', body: 'app_opened', headers: { 'User-Agent': UA } });
    for (const request of [countRequest('app_opened', { Origin: 'https://example.com' }), countRequest('app_opened', { 'Sec-Fetch-Site': 'cross-site' }), noOrigin]) {
      expect((await send(request, { DB: db })).res.status).toBe(403);
    }
    expect(db.queries).toEqual([]);
  });

  it('answers bots like anyone else, but does not count them', async () => {
    const db = fakeDb();
    for (const ua of ['Googlebot/2.1', 'curl/8.0', 'HeadlessChrome/140', '']) {
      expect((await send(countRequest('app_opened', { 'User-Agent': ua }), { DB: db })).res.status, ua).toBe(204);
    }
    expect(db.queries).toEqual([]);
  });

  it('still answers 204 when the database is missing or failing', async () => {
    expect((await send(countRequest('app_opened'))).res.status).toBe(204);
    expect((await send(countRequest('app_opened'), { DB: fakeDb([], true) })).res.status).toBe(204);
  });
});

describe('GET /api/stats', () => {
  const auth = `Bearer ${TOKEN}`;

  it('needs the right token in the Authorization header', async () => {
    const db = fakeDb();
    const env = { DB: db, STATS_TOKEN: TOKEN };
    for (const request of [statsRequest(), statsRequest('', 'Bearer wrong'), statsRequest('', TOKEN), statsRequest(`?token=${TOKEN}&STATS_TOKEN=${TOKEN}`)]) {
      const { res } = await send(request, env);
      expect(res.status).toBe(401);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
    expect((await send(statsRequest('', auth), { DB: db })).res.status).toBe(401);
    expect((await send(statsRequest('', auth), { DB: db, STATS_TOKEN: '' })).res.status).toBe(401);
    expect((await send(statsRequest('', 'Bearer undefined'), { DB: db })).res.status).toBe(401);
    expect(db.queries).toEqual([]);
  });

  it('returns daily totals, newest first, with empty days', async () => {
    const db = fakeDb([
      { day: '2026-12-26', event: 'app_opened', n: 3 },
      { day: '2026-12-26', event: 'pack_printed', n: 1 },
      { day: '2026-12-24', event: 'app_opened', n: 2 },
    ]);
    const { res } = await send(statsRequest('?days=3', auth), { DB: db, STATS_TOKEN: TOKEN });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({
      timezone: 'Europe/London',
      days: [
        { day: '2026-12-26', events: { app_opened: 3, pack_printed: 1 } },
        { day: '2026-12-25', events: {} },
        { day: '2026-12-24', events: { app_opened: 2 } },
      ],
    });
    expect(db.queries.at(-1)!.binds).toEqual(['2026-12-24']);
  });

  it('keeps days between 1 and 90, with 8 as the default', async () => {
    for (const [query, n] of [['', 8], ['?days=abc', 8], ['?days=0', 1], ['?days=-5', 1], ['?days=999', 90]] as const) {
      const { res } = await send(statsRequest(query, auth), { DB: fakeDb(), STATS_TOKEN: TOKEN });
      expect(((await res.json()) as { days: unknown[] }).days, query).toHaveLength(n);
    }
  });

  it('returns 503 when the database is missing or failing', async () => {
    for (const env of [{ STATS_TOKEN: TOKEN }, { STATS_TOKEN: TOKEN, DB: fakeDb([], true) }]) {
      const { res } = await send(statsRequest('', auth), env);
      expect(res.status).toBe(503);
      expect(await res.json()).toHaveProperty('error');
    }
  });
});

describe('other paths', () => {
  it('passes everything outside /api/ to the static site, unchanged', async () => {
    for (const path of ['/', '/app/', '/apiary', '/councils/leeds/']) {
      const request = new Request(`${ORIGIN}${path}`);
      const { res, assets } = await send(request);
      expect(assets).toHaveBeenCalledExactlyOnceWith(request);
      expect(res).toBe(await assets.mock.results[0]!.value);
    }
  });

  it('returns 404 for unknown /api/ paths', async () => {
    const { res, assets } = await send(new Request(`${ORIGIN}/api/other`));
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(assets).not.toHaveBeenCalled();
  });
});
