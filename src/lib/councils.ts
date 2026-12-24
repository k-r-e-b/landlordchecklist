/**
 * Council areas per region (Schedule 1 to SI 2026/1246) and the council and city pages built from them.
 * All of it comes from data/councils.json. Dates are never stored there: they come from the region.
 */
import data from '../../data/councils.json' with { type: 'json' };
import { REGIONS, type Region } from './reference.ts';

export interface CouncilArea {
  slug: string;
  /** Short name, as in council_areas_summary, e.g. "Birmingham". */
  name: string;
  /** Name in the Schedule, e.g. "Birmingham City Council". */
  authority: string;
  region: Region;
}

export interface CouncilPage {
  slug: string;
  name: string;
  /** The Schedule 1 council area the page is about. For a city page, the area the city is in. */
  area: CouncilArea;
  /** True for a city that Schedule 1 does not list by name, such as Cambridge. */
  isCity: boolean;
  note: string;
  /** Nearby council areas in the same region. */
  nearby: CouncilArea[];
  /** Nearby council areas in other regions, which have other deadlines. */
  otherRegion: CouncilArea[];
}

interface PageRow {
  slug: string;
  name?: string;
  within?: string;
  note: string;
  nearby: string[];
  other_region: string[];
}

const areasByRegion: Record<string, { slug: string; name: string; authority: string }[]> = data.areas;
const pageRows: PageRow[] = data.pages;

/** The date the Schedule fixes council boundaries at. */
export const COUNCIL_AREAS_AS_AT = data.areas_as_at;

/** Every council area in the Schedule, in rollout order then Schedule order. */
export const COUNCIL_AREAS: readonly CouncilArea[] = REGIONS.flatMap((region) =>
  (areasByRegion[region.slug] ?? []).map((a) => ({ ...a, region })));

function areaBySlug(slug: string): CouncilArea {
  const area = COUNCIL_AREAS.find((a) => a.slug === slug);
  if (!area) throw new Error(`Unknown council area in data/councils.json: ${slug}`);
  return area;
}

/** Pages in rollout order, then alphabetical. */
export const COUNCIL_PAGES: readonly CouncilPage[] = pageRows
  .map((p) => {
    const area = areaBySlug(p.within ?? p.slug);
    return {
      slug: p.slug,
      name: p.name ?? area.name,
      area,
      isCity: p.within !== undefined,
      note: p.note,
      nearby: p.nearby.map(areaBySlug),
      otherRegion: p.other_region.map(areaBySlug),
    };
  })
  .sort((a, b) => a.area.region.order - b.area.region.order || a.name.localeCompare(b.name, 'en-GB'));

export function councilAreasIn(region: Region): CouncilArea[] {
  return COUNCIL_AREAS.filter((a) => a.region.slug === region.slug);
}

export function councilPagesIn(region: Region): CouncilPage[] {
  return COUNCIL_PAGES.filter((p) => p.area.region.slug === region.slug);
}

export function hasCouncilPage(slug: string): boolean {
  return COUNCIL_PAGES.some((p) => p.slug === slug);
}

/** "the Birmingham City Council area", "the London borough of Croydon". */
export function areaPhrase(area: CouncilArea): string {
  return /^London borough of /.test(area.authority) ? `the ${area.authority}` : `the ${area.authority} area`;
}
