// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mountApp, type AppDeps } from '../src/app/app.ts';
import { packHtml } from '../src/app/pack.ts';
import { ALL_ITEMS, ITEM_BY_ID, LANDLORD_ITEMS, PROPERTY_ITEMS, landlordItemsFor, type LandlordType } from '../src/lib/checklist.ts';
import { citationLabel, citationLinkHtml, citationUrl, parseCitation, scheduleUrl } from '../src/lib/citations.ts';
import { ref } from '../src/lib/reference.ts';
import { DATA_KEY, emptyData, newProperty } from '../src/lib/store.ts';
import { buildPages } from '../src/site/pages.ts';
import { memoryStorage } from './helpers.ts';

const BASE = 'https://www.legislation.gov.uk/uksi/2026/1246';
const URL_RE = /^https:\/\/www\.legislation\.gov\.uk\/uksi\/2026\/1246\/schedule\/[23]\/paragraph\/\d+\/made(#schedule-[23]-paragraph-\d+-[a-z])?$/;
const reg = ref.required_information.regulation_items;
const REG_ITEMS = [...reg.landlord_schedule_2, ...reg.dwelling_schedule_3_part_1, ...reg.dwelling_schedule_3_part_2];

const GARBAGE = [
  '', 'garbage', 'Sch 4 para 1', 'Sch 3 para 4', 'Sch 2 Pt 1 para 1', 'Sch 3 Pt 3 para 1', 'Sch 2 para', 'Sch 2 para 1 and more',
  // Paragraphs that do not exist, or are in the other Part.
  'Sch 2 para 0', 'Sch 2 para 20', 'Sch 3 Pt 1 para 8', 'Sch 3 Pt 2 para 7', 'Sch 3 Pt 2 para 99',
];

/** Independent reading of a citation, so the expected URL is not computed by the code under test. */
function expectedUrl(citation: string): string {
  const s = /^Sch (\d)/.exec(citation)![1];
  const [, n, letter] = /para (\d+)(?:\(([a-z])\))?$/.exec(citation)!;
  return `${BASE}/schedule/${s}/paragraph/${n}/made${letter ? `#schedule-${s}-paragraph-${n}-${letter}` : ''}`;
}

function expectCiteLink(a: Element | null | undefined, citation: string) {
  expect(a, citation).toBeTruthy();
  expect(a!.textContent).toBe(citation);
  expect(a!.getAttribute('href')).toBe(expectedUrl(citation));
  expect(a!.getAttribute('target')).toBe('_blank');
  expect(a!.getAttribute('rel')!.split(' ')).toContain('noopener');
  expect(a!.getAttribute('aria-label')).toBe(`Read ${citationLabel(citation)} on legislation.gov.uk (opens in a new tab)`);
}

const citeLinks = (root: ParentNode) => [...root.querySelectorAll('a.cite-link')];

function dataFor(type: LandlordType) {
  const data = emptyData();
  data.landlord.type = type;
  data.properties = [newProperty('Test property')];
  return data;
}

describe('citation parsing and URLs', () => {
  it.each([
    ['Sch 2 para 1', '/schedule/2/paragraph/1/made'],
    ['Sch 2 para 19', '/schedule/2/paragraph/19/made'],
    ['Sch 3 Pt 1 para 4', '/schedule/3/paragraph/4/made'],
    ['Sch 3 Pt 2 para 8', '/schedule/3/paragraph/8/made'],
    ['Sch 3 Pt 2 para 11(a)', '/schedule/3/paragraph/11/made#schedule-3-paragraph-11-a'],
    ['Sch 3 Pt 2 para 16(b)', '/schedule/3/paragraph/16/made#schedule-3-paragraph-16-b'],
    ['Sch 3 Pt 2 para 17', '/schedule/3/paragraph/17/made'],
  ])('%s', (citation, path) => {
    expect(citationUrl(citation)).toBe(BASE + path);
  });

  it('every checklist item and regulation item has a well-formed URL in the right Schedule', () => {
    expect(ALL_ITEMS).toHaveLength(LANDLORD_ITEMS.length + PROPERTY_ITEMS.length);
    expect(ALL_ITEMS).toHaveLength(39);
    expect(REG_ITEMS).toHaveLength(39);
    for (const item of [...ALL_ITEMS, ...REG_ITEMS]) {
      const url = citationUrl(item.ref);
      expect(url, item.ref).toMatch(URL_RE);
      expect(url, item.ref).toBe(expectedUrl(item.ref));
      expect(/\/schedule\/(\d)\//.exec(url!)![1]).toBe(/^Sch (\d)/.exec(item.ref)![1]);
    }
  });

  it('tolerates extra spaces', () => {
    expect(parseCitation('  Sch  3  Pt 2   para 11 ( a ) ')).toEqual({ schedule: 3, part: 2, paragraph: 11, letter: 'a' });
    expect(parseCitation('Sch 2  para 1')).toEqual({ schedule: 2, paragraph: 1 });
  });

  it('builds human labels and Schedule URLs', () => {
    expect(citationLabel('Sch 2 para 1')).toBe('Schedule 2, paragraph 1');
    expect(citationLabel('Sch 3 Pt 1 para 4')).toBe('Schedule 3, Part 1, paragraph 4');
    expect(citationLabel('Sch 3 Pt 2 para 11(a)')).toBe('Schedule 3, Part 2, paragraph 11(a)');
    expect(scheduleUrl(1)).toBe(`${BASE}/schedule/1/made`);
    expect(scheduleUrl(2)).toBe(`${BASE}/schedule/2/made`);
    expect(scheduleUrl(3, 2)).toBe(`${BASE}/schedule/3/part/2/made`);
  });

  it.each(GARBAGE)('does not link unrecognised text: "%s"', (text) => {
    expect(parseCitation(text)).toBeNull();
    expect(citationUrl(text)).toBeNull();
    expect(citationLinkHtml(text)).toBe(text);
  });

  it('escapes unrecognised text and the class name', () => {
    expect(citationLinkHtml('<img src=x> & "Sch 2"')).toBe('&lt;img src=x&gt; &amp; &quot;Sch 2&quot;');
    expect(citationLinkHtml('Sch 2 para 1', { className: 'a"b' })).toContain('class="cite-link a&quot;b"');
  });
});

describe('rendered citation links', () => {
  it.each(['individual', 'organisation'] as const)('checklist: every rendered item links its citation (%s)', (type) => {
    const storage = memoryStorage();
    storage.setItem(DATA_KEY, JSON.stringify(dataFor(type)));
    const deps: AppDeps = {
      storage, fetch: vi.fn(), now: () => new Date(2026, 11, 22, 12, 0), confirm: () => true, print: vi.fn(), download: vi.fn(), base: '/',
    };
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    mountApp(root, deps, { search: '', hash: '' });
    const rows = [...root.querySelectorAll('.item')];
    expect(rows).toHaveLength(landlordItemsFor(type).length + PROPERTY_ITEMS.length);
    for (const row of rows) {
      const item = ITEM_BY_ID.get(row.id.replace(/^item-[lp]-/, ''))!;
      const links = citeLinks(row);
      expect(links, item.id).toHaveLength(1);
      expectCiteLink(links[0], item.ref);
      const line = links[0]!.parentElement!.textContent;
      expect(line).toBe(item.govukWording ? `Regulation wording: ${item.label} (${item.ref})` : item.ref);
    }
  });

  it.each(['individual', 'organisation'] as const)('pack: every row links its citation (%s)', (type) => {
    const div = document.createElement('div');
    div.innerHTML = packHtml(dataFor(type), '2026-12-22');
    const refs = [...div.querySelectorAll('.pack-ref')];
    expect(refs).toHaveLength(landlordItemsFor(type).length + PROPERTY_ITEMS.length);
    for (const r of refs) expectCiteLink(r.querySelector('a.cite-link'), r.textContent!);
  });

  it('what-information-do-i-need: all 39 table rows, the headings and the intro are linked', () => {
    const page = buildPages({ base: '/', siteUrl: 'https://example.com' }).find((p) => p.path === 'what-information-do-i-need/')!;
    const doc = new DOMParser().parseFromString(page.html, 'text/html');
    const cells = [...doc.querySelectorAll('td.nowrap')];
    expect(cells.map((c) => c.textContent)).toEqual(REG_ITEMS.map((i) => i.ref));
    for (const c of cells) expectCiteLink(c.querySelector('a.cite-link'), c.textContent!);
    const others = citeLinks(doc).filter((a) => !a.closest('td')).map((a) => [a.textContent, a.getAttribute('href')]);
    expect(others).toEqual([
      ['Schedule 2', `${BASE}/schedule/2/made`],
      ['Schedule 3', `${BASE}/schedule/3/made`],
      ['Schedule 2', `${BASE}/schedule/2/made`],
      ['Schedule 3 Part 1', `${BASE}/schedule/3/part/1/made`],
      ['Schedule 3 Part 2', `${BASE}/schedule/3/part/2/made`],
    ]);
  });

  it('print CSS does not append the URL after citations', () => {
    const css = readFileSync(join(__dirname, '../src/styles/main.css'), 'utf8');
    expect(css).toContain('.cite-link::after { content: none !important; }');
  });
});
