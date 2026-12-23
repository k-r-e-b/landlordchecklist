/**
 * Postcode lookup via postcodes.io. Only the postcode is ever sent.
 */
import { ref, type Region } from './reference.ts';
import { findRegionByName } from './regions.ts';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Trim, uppercase, collapse internal whitespace, and insert the space before the inward code if missing. */
export function normalisePostcode(input: string): string {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length >= 5 && compact.length <= 7) {
    return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
  }
  return input.trim().toUpperCase().replace(/\s+/g, ' ');
}

/** Loose UK postcode shape check, to avoid sending obviously wrong input. */
export function looksLikePostcode(normalised: string): boolean {
  return /^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$/.test(normalised);
}

export type OtherNation = 'Scotland' | 'Wales' | 'Northern Ireland';

export type PostcodeResult =
  | { kind: 'england'; postcode: string; region: Region }
  | { kind: 'other-nation'; postcode: string; country: OtherNation; schemeUrl: string }
  | { kind: 'outside-scope'; postcode: string; country: string }
  | { kind: 'unmatched-region'; postcode: string; regionName: string | null }
  | { kind: 'not-found'; postcode: string }
  | { kind: 'invalid'; postcode: string }
  | { kind: 'network-error'; postcode: string };

export function postcodeEndpoint(normalised: string): string {
  return ref.postcode_lookup.endpoint.replace('{postcode}', encodeURIComponent(normalised));
}

export function otherNationLink(country: string): string | undefined {
  return ref.postcode_lookup.other_nations_links[country];
}

interface PostcodesIoBody {
  status?: number;
  result?: { region?: string | null; country?: string | null } | null;
}

/** Interpret a postcodes.io response body (exported for tests). */
export function interpretPostcodesIo(postcode: string, httpStatus: number, body: PostcodesIoBody | null): PostcodeResult {
  if (httpStatus === 404 || !body?.result) return { kind: 'not-found', postcode };
  const country = body.result.country ?? '';
  if (country.toLowerCase() === 'england') {
    const region = findRegionByName(body.result.region ?? null);
    if (region) return { kind: 'england', postcode, region };
    return { kind: 'unmatched-region', postcode, regionName: body.result.region ?? null };
  }
  const link = otherNationLink(country);
  if (link && (country === 'Scotland' || country === 'Wales' || country === 'Northern Ireland')) {
    return { kind: 'other-nation', postcode, country, schemeUrl: link };
  }
  return { kind: 'outside-scope', postcode, country: country || 'unknown' };
}

export async function lookupPostcode(
  input: string,
  fetchImpl: FetchLike = (i, init) => fetch(i, init),
): Promise<PostcodeResult> {
  const postcode = normalisePostcode(input);
  if (!looksLikePostcode(postcode)) return { kind: 'invalid', postcode };
  let res: Response;
  try {
    res = await fetchImpl(postcodeEndpoint(postcode), {
      headers: { Accept: 'application/json' },
      // Never send cookies or a referrer with the postcode.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    return { kind: 'network-error', postcode };
  }
  if (res.status === 404) return { kind: 'not-found', postcode };
  if (!res.ok) return { kind: 'network-error', postcode };
  let body: PostcodesIoBody | null = null;
  try {
    body = (await res.json()) as PostcodesIoBody;
  } catch {
    return { kind: 'network-error', postcode };
  }
  return interpretPostcodesIo(postcode, res.status, body);
}
