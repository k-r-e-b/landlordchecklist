import { describe, expect, it } from 'vitest';
import { REGIONS } from '../src/lib/reference.ts';
import { findRegionByName, getRegionBySlug, neighbouringRegions, regionTiming } from '../src/lib/regions.ts';
import { formatDate, todayIso } from '../src/lib/dates.ts';

// Expected values copied from SPEC.md section 3 (independent of the JSON, so a data typo is caught).
const SPEC_WINDOWS: [string, string, string, string][] = [
  ['west-midlands', 'West Midlands', '15 December 2026', '14 March 2027'],
  ['east-of-england', 'East of England', '15 January 2027', '14 April 2027'],
  ['east-midlands', 'East Midlands', '15 February 2027', '14 May 2027'],
  ['south-east', 'South East', '15 March 2027', '14 June 2027'],
  ['yorkshire-and-the-humber', 'Yorkshire and the Humber', '15 April 2027', '14 July 2027'],
  ['north-west', 'North West', '15 May 2027', '14 August 2027'],
  ['north-east', 'North East', '15 June 2027', '14 September 2027'],
  ['london', 'London', '15 July 2027', '14 October 2027'],
  ['south-west', 'South West', '15 August 2027', '14 November 2027'],
];

describe('region windows', () => {
  it('has exactly the 9 English regions in rollout order', () => {
    expect(REGIONS.map((r) => r.slug)).toEqual(SPEC_WINDOWS.map((w) => w[0]));
  });

  it.each(SPEC_WINDOWS)('%s opens and closes on the SPEC dates', (slug, name, opens, deadline) => {
    const r = getRegionBySlug(slug)!;
    expect(r.name).toBe(name);
    expect(formatDate(r.registration_opens)).toBe(opens);
    expect(formatDate(r.deadline)).toBe(deadline);
  });
});

describe('findRegionByName', () => {
  it('matches postcodes.io "Yorkshire and The Humber" case-insensitively', () => {
    expect(findRegionByName('Yorkshire and The Humber')?.slug).toBe('yorkshire-and-the-humber');
    expect(findRegionByName('yorkshire and the humber')?.slug).toBe('yorkshire-and-the-humber');
    expect(findRegionByName('YORKSHIRE AND THE HUMBER')?.slug).toBe('yorkshire-and-the-humber');
    expect(findRegionByName('Yorkshire & the Humber')?.slug).toBe('yorkshire-and-the-humber');
  });

  it('matches name_aliases', () => {
    expect(findRegionByName('Yorkshire and Humberside')?.slug).toBe('yorkshire-and-the-humber');
    expect(findRegionByName('yorkshire and humber')?.slug).toBe('yorkshire-and-the-humber');
  });

  it.each(REGIONS.map((r) => [r.postcodes_io_region, r.slug]))('matches "%s" with extra whitespace and odd case', (name, slug) => {
    expect(findRegionByName(`  ${name.toUpperCase().replace(/ /g, '   ')} `)?.slug).toBe(slug);
  });

  it('returns undefined for non-English or empty input', () => {
    expect(findRegionByName('Scotland')).toBeUndefined();
    expect(findRegionByName('')).toBeUndefined();
    expect(findRegionByName(null)).toBeUndefined();
    expect(findRegionByName('Midlands')).toBeUndefined();
  });
});

describe('regionTiming (days remaining and status with fixed dates)', () => {
  const wm = getRegionBySlug('west-midlands')!;
  const london = getRegionBySlug('london')!;

  it('before opening: upcoming, can register early', () => {
    const t = regionTiming(london, '2026-12-21');
    expect(t.status).toBe('upcoming');
    expect(t.statusLabel).toBe('Opens on 15 July 2027 (you can register early)');
    expect(t.daysUntilOpen).toBe(206);
    expect(t.daysUntilDeadline).toBe(297);
    expect(t.countdownLabel).toBe('297 days left until the deadline');
  });

  it('the day before opening is still upcoming; opening day is open', () => {
    expect(regionTiming(wm, '2026-12-14').status).toBe('upcoming');
    const t = regionTiming(wm, '2026-12-15');
    expect(t.status).toBe('open');
    expect(t.statusLabel).toBe('Open now');
    expect(t.daysUntilDeadline).toBe(89);
  });

  it('during the window', () => {
    const t = regionTiming(wm, '2026-12-21');
    expect(t.status).toBe('open');
    expect(t.daysUntilDeadline).toBe(83);
  });

  it('the day before the deadline', () => {
    const t = regionTiming(wm, '2027-03-13');
    expect(t.status).toBe('open');
    expect(t.daysUntilDeadline).toBe(1);
    expect(t.countdownLabel).toMatch(/^1 day left/);
  });

  it('on the deadline day it is still open (before midnight)', () => {
    const t = regionTiming(wm, '2027-03-14');
    expect(t.status).toBe('open');
    expect(t.daysUntilDeadline).toBe(0);
    expect(t.countdownLabel).toBe('The deadline is today (register before midnight)');
  });

  it('after the deadline', () => {
    const t = regionTiming(wm, '2027-03-15');
    expect(t.status).toBe('passed');
    expect(t.statusLabel).toBe('Deadline passed');
    expect(t.daysUntilDeadline).toBe(-1);
    expect(t.countdownLabel).toBe('The deadline passed 1 day ago');
    expect(regionTiming(wm, '2027-03-24').countdownLabel).toBe('The deadline passed 10 days ago');
  });

  it('is not shifted by the clocks changing (BST starts 28 March 2027)', () => {
    const ee = getRegionBySlug('east-of-england')!;
    expect(regionTiming(ee, '2027-03-27').daysUntilDeadline).toBe(18);
    expect(regionTiming(ee, '2027-03-29').daysUntilDeadline).toBe(16);
  });

  it('todayIso uses the local calendar date', () => {
    expect(todayIso(new Date(2027, 2, 14, 23, 59))).toBe('2027-03-14');
    expect(todayIso(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
  });
});

describe('neighbouringRegions', () => {
  it('links previous and next in the rollout', () => {
    expect(neighbouringRegions(getRegionBySlug('west-midlands')!)).toEqual({ previous: undefined, next: getRegionBySlug('east-of-england') });
    const n = neighbouringRegions(getRegionBySlug('london')!);
    expect(n.previous?.slug).toBe('north-east');
    expect(n.next?.slug).toBe('south-west');
  });
});
