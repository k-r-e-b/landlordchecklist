import { describe, expect, it, vi } from 'vitest';
import { ref } from '../src/lib/reference.ts';
import { interpretPostcodesIo, lookupPostcode, looksLikePostcode, normalisePostcode, type FetchLike } from '../src/lib/postcode.ts';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Mock postcodes.io using the verified samples recorded in the reference data. */
function mockPostcodesIo(): FetchLike & ReturnType<typeof vi.fn> {
  return vi.fn(async (url: string) => {
    const pc = decodeURIComponent(url.split('/postcodes/')[1] ?? '');
    const sample = ref.postcode_lookup.verified_samples.find((s) => s.postcode === pc);
    if (!sample || sample.status === 404) {
      return jsonResponse(404, { status: 404, error: 'Postcode not found', terminated: sample ? { postcode: pc, year_terminated: 2010 } : undefined });
    }
    return jsonResponse(200, { status: 200, result: { postcode: pc, region: sample.region ?? null, country: sample.country } });
  }) as unknown as FetchLike & ReturnType<typeof vi.fn>;
}

describe('normalisePostcode', () => {
  it('trims, uppercases and collapses spaces', () => {
    expect(normalisePostcode('  b1   1bb ')).toBe('B1 1BB');
    expect(normalisePostcode('sw1a1aa')).toBe('SW1A 1AA');
    expect(normalisePostcode('LS1 4AP')).toBe('LS1 4AP');
    expect(normalisePostcode('cf10\t1ep')).toBe('CF10 1EP');
  });

  it('recognises valid shapes', () => {
    expect(looksLikePostcode('B1 1BB')).toBe(true);
    expect(looksLikePostcode('SW1A 1AA')).toBe(true);
    expect(looksLikePostcode('HELLO')).toBe(false);
    expect(looksLikePostcode('B1')).toBe(false);
  });
});

describe('lookupPostcode', () => {
  it('B1 1BB gives West Midlands, opens 15 December 2026, deadline 14 March 2027', async () => {
    const r = await lookupPostcode('b1 1bb', mockPostcodesIo());
    expect(r.kind).toBe('england');
    if (r.kind !== 'england') return;
    expect(r.region.name).toBe('West Midlands');
    expect(r.region.registration_opens).toBe('2026-12-15');
    expect(r.region.deadline).toBe('2027-03-14');
  });

  const englandSamples = ref.postcode_lookup.verified_samples.filter((s) => s.country === 'England');
  it('covers a sample postcode for each of the 9 regions', () => {
    expect(new Set(englandSamples.map((s) => s.region?.toLowerCase())).size).toBe(9);
  });

  it.each(englandSamples.map((s) => [s.postcode, s.region]))('%s resolves to its region (%s)', async (postcode, region) => {
    const r = await lookupPostcode(postcode, mockPostcodesIo());
    expect(r.kind).toBe('england');
    if (r.kind === 'england') expect(r.region.name.toLowerCase()).toBe(region!.toLowerCase());
  });

  it('LS1 4AP gives "Yorkshire and the Humber" even though postcodes.io says "The Humber"', async () => {
    const r = await lookupPostcode('LS1 4AP', mockPostcodesIo());
    expect(r.kind === 'england' && r.region.name).toBe('Yorkshire and the Humber');
  });

  it('B1 1AA (retired, 404) is not found', async () => {
    const r = await lookupPostcode('B1 1AA', mockPostcodesIo());
    expect(r.kind).toBe('not-found');
  });

  it.each([
    ['EH1 1YZ', 'Scotland', 'https://landlordregistrationscotland.gov.uk/'],
    ['CF10 1EP', 'Wales', 'https://rentsmart.gov.wales/en/home/'],
    ['BT1 5GS', 'Northern Ireland', 'https://www.nidirect.gov.uk/articles/landlord-registration-scheme'],
  ])('%s is in %s and links to its scheme', async (postcode, country, link) => {
    const r = await lookupPostcode(postcode, mockPostcodesIo());
    expect(r).toEqual({ kind: 'other-nation', postcode, country, schemeUrl: link });
  });

  it('Channel Islands / Isle of Man are outside scope', () => {
    expect(interpretPostcodesIo('JE2 3AB', 200, { result: { region: null, country: 'Channel Islands' } }).kind).toBe('outside-scope');
  });

  it('an England result with an unrecognised region asks the user to choose', () => {
    expect(interpretPostcodesIo('X1 1XX', 200, { result: { region: 'Atlantis', country: 'England' } })).toEqual({
      kind: 'unmatched-region', postcode: 'X1 1XX', regionName: 'Atlantis',
    });
  });

  it('network failure falls back (network-error)', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    expect((await lookupPostcode('B1 1BB', f)).kind).toBe('network-error');
  });

  it('server errors are treated as network errors', async () => {
    const f = vi.fn(async () => new Response('oops', { status: 503 }));
    expect((await lookupPostcode('B1 1BB', f)).kind).toBe('network-error');
  });

  it('does not call the API for obviously invalid input', async () => {
    const f = mockPostcodesIo();
    expect((await lookupPostcode('hello', f)).kind).toBe('invalid');
    expect(f).not.toHaveBeenCalled();
  });

  it('sends only the postcode, as a GET to api.postcodes.io with no body or credentials', async () => {
    const f = mockPostcodesIo();
    await lookupPostcode('sw1a 1aa', f);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.postcodes.io/postcodes/SW1A%201AA');
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe('omit');
  });
});
