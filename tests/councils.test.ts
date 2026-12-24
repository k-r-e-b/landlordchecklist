import { describe, expect, it } from 'vitest';
import { REGIONS } from '../src/lib/reference.ts';
import { COUNCIL_AREAS, COUNCIL_PAGES, councilAreasIn, councilPagesIn } from '../src/lib/councils.ts';

describe('data/councils.json', () => {
  it.each(REGIONS.map((r) => [r.slug, r] as const))('lists the same council areas as the reference data for %s', (slug, region) => {
    const names = councilAreasIn(region).map((a) => a.name);
    if (slug === 'london') {
      expect(names).toHaveLength(33);
      expect(names[0]).toBe('City of London');
    } else {
      expect(names.join(', ')).toBe(region.council_areas_summary);
    }
    for (const a of councilAreasIn(region)) expect(a.authority).toContain(a.name);
  });

  it('has unique, URL-safe slugs', () => {
    for (const list of [COUNCIL_AREAS, COUNCIL_PAGES]) {
      const slugs = list.map((x) => x.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
      for (const s of slugs) expect(s).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });
});

describe('council pages', () => {
  it('has 60 pages, covering every council area in the first three regions', () => {
    expect(COUNCIL_PAGES).toHaveLength(60);
    for (const r of REGIONS.slice(0, 3)) {
      const pages = new Set(councilPagesIn(r).map((p) => p.slug));
      for (const a of councilAreasIn(r)) expect(pages, a.slug).toContain(a.slug);
    }
    for (const r of REGIONS) expect(councilPagesIn(r).length, r.slug).toBeGreaterThan(0);
  });

  it('city pages name the council area the city is in, and are not council areas themselves', () => {
    const cities = COUNCIL_PAGES.filter((p) => p.isCity);
    expect(cities.map((p) => [p.name, p.area.authority])).toEqual([
      ['Cambridge', 'Cambridgeshire County Council'],
      ['Chelmsford', 'Essex County Council'],
      ['Norwich', 'Norfolk County Council'],
      ['Oxford', 'Oxfordshire County Council'],
    ]);
    for (const c of cities) expect(COUNCIL_AREAS.some((a) => a.name === c.name)).toBe(false);
  });

  it('nearby areas share the deadline, and other-region areas do not', () => {
    for (const p of COUNCIL_PAGES) {
      expect(p.nearby.length, p.slug).toBeGreaterThan(0);
      for (const a of p.nearby) {
        expect(a.region.deadline, `${p.slug} ${a.slug}`).toBe(p.area.region.deadline);
        expect(a.slug).not.toBe(p.slug);
      }
      for (const a of p.otherRegion) expect(a.region.deadline, `${p.slug} ${a.slug}`).not.toBe(p.area.region.deadline);
    }
  });

  it('each page has its own explanatory note', () => {
    expect(new Set(COUNCIL_PAGES.map((p) => p.note)).size).toBe(COUNCIL_PAGES.length);
  });
});
