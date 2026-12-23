import { REGIONS, type Region } from './reference.ts';
import { daysBetween, formatDate } from './dates.ts';

/** Lowercase, unify "&" with "and", collapse whitespace. */
export function normaliseRegionName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Case-insensitive match against each region's name, postcodes.io name and name_aliases. */
export function findRegionByName(name: string | null | undefined): Region | undefined {
  if (!name) return undefined;
  const wanted = normaliseRegionName(name);
  if (!wanted) return undefined;
  return REGIONS.find((r) =>
    [r.name, r.postcodes_io_region, ...r.name_aliases].some((n) => normaliseRegionName(n) === wanted),
  );
}

export function getRegionBySlug(slug: string | null | undefined): Region | undefined {
  if (!slug) return undefined;
  return REGIONS.find((r) => r.slug === slug);
}

export type WindowStatus = 'upcoming' | 'open' | 'passed';

export interface RegionTiming {
  status: WindowStatus;
  /** Days from today until the deadline date. 0 on the deadline day, negative afterwards. */
  daysUntilDeadline: number;
  /** Days from today until the window opens. 0 on the opening day, negative afterwards. */
  daysUntilOpen: number;
  /** Short status text for the result card. */
  statusLabel: string;
  /** Plain-English countdown, e.g. "83 days left until the deadline". */
  countdownLabel: string;
}

/**
 * Registration window status for a region on a given local calendar date (YYYY-MM-DD).
 * The deadline is "before midnight" on the deadline date, so the deadline day itself is still open.
 */
export function regionTiming(region: Region, today: string): RegionTiming {
  const daysUntilOpen = daysBetween(today, region.registration_opens);
  const daysUntilDeadline = daysBetween(today, region.deadline);

  let status: WindowStatus;
  let statusLabel: string;
  if (daysUntilDeadline < 0) {
    status = 'passed';
    statusLabel = 'Deadline passed';
  } else if (daysUntilOpen > 0) {
    status = 'upcoming';
    statusLabel = `Opens on ${formatDate(region.registration_opens)} (you can register early)`;
  } else {
    status = 'open';
    statusLabel = 'Open now';
  }

  return { status, daysUntilDeadline, daysUntilOpen, statusLabel, countdownLabel: countdownText(daysUntilDeadline) };
}

export function countdownText(daysUntilDeadline: number): string {
  if (daysUntilDeadline > 1) return `${daysUntilDeadline} days left until the deadline`;
  if (daysUntilDeadline === 1) return '1 day left: the deadline is tomorrow (before midnight)';
  if (daysUntilDeadline === 0) return 'The deadline is today (register before midnight)';
  const ago = -daysUntilDeadline;
  return `The deadline passed ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
}

export function neighbouringRegions(region: Region): { previous?: Region; next?: Region } {
  const i = REGIONS.findIndex((r) => r.slug === region.slug);
  return { previous: i > 0 ? REGIONS[i - 1] : undefined, next: REGIONS[i + 1] };
}
