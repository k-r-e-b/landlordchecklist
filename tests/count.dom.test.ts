// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CountEvent } from '../src/lib/count.ts';
import { mountApp, type AppDeps } from '../src/app/app.ts';
import { createBackup, emptyData } from '../src/lib/store.ts';
import { memoryStorage } from './helpers.ts';

const setUrl = (url: string) => (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);
const flush = () => new Promise((r) => setTimeout(r, 0));
const englandResponse = () => new Response(JSON.stringify({ status: 200, result: { region: 'West Midlands', country: 'England' } }), { status: 200 });

function fire(root: ParentNode, selector: string, type: 'input' | 'change', value?: string) {
  const el = root.querySelector<HTMLInputElement>(selector);
  if (!el) throw new Error(`Nothing matches ${selector}`);
  if (value !== undefined) el.value = value;
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'globalPrivacyControl');
});

describe('count()', () => {
  let count: (name: CountEvent) => void;
  let fetch: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.resetModules();
    ({ count } = await import('../src/lib/count.ts'));
    fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    setUrl('https://landlordchecklist.uk/regions/london/?region=london');
  });

  it('sends only the event name, without the page path, once per page load', () => {
    count('app_opened');
    count('app_opened');
    count('pack_printed');
    const init = { method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'strict-origin' };
    expect(fetch.mock.calls).toEqual([['/api/count', { ...init, body: 'app_opened' }], ['/api/count', { ...init, body: 'pack_printed' }]]);
  });

  it('stores nothing in the browser', () => {
    count('app_opened');
    expect([localStorage.length, sessionStorage.length, document.cookie]).toEqual([0, 0, '']);
  });

  it('only sends from the live site', () => {
    for (const url of ['http://localhost:5173/', 'https://abc.landlordchecklist.pages.dev/', 'https://landlordchecklist.uk.example.com/']) {
      setUrl(url);
      count('app_opened');
    }
    expect(fetch).not.toHaveBeenCalled();
    setUrl('https://www.landlordchecklist.uk/');
    count('app_opened');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('respects Global Privacy Control', () => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
    count('app_opened');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('swallows rejected requests, synchronous errors and a missing fetch', async () => {
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect(() => count('app_opened')).not.toThrow();
    fetch.mockImplementationOnce(() => { throw new Error('blocked'); });
    expect(() => count('pack_printed')).not.toThrow();
    vi.stubGlobal('fetch', undefined);
    expect(() => count('csv_downloaded')).not.toThrow();
    // An unhandled rejection would fail the run.
    await flush();
  });
});

describe('what the app counts', () => {
  function mount(over: Partial<AppDeps> = {}) {
    const events: CountEvent[] = [];
    document.body.innerHTML = '<div id="app"></div>';
    const root = document.getElementById('app')!;
    const deps: AppDeps = {
      storage: memoryStorage(),
      fetch: async () => englandResponse(),
      now: () => new Date(2026, 11, 21, 12, 0),
      confirm: () => true,
      print: () => {},
      download: () => {},
      base: '/',
      count: (name) => void events.push(name),
      ...over,
    };
    const app = mountApp(root, deps, { search: '?region=london', hash: '' });
    const click = (action: string) => root.querySelector<HTMLElement>(`[data-action="${action}"]`)!.click();
    return { app, root, events, click };
  }

  it('counts nothing on load, or when only the name, postcode or view changes', () => {
    const { app, root, events } = mount();
    fire(root, '#prop-nickname', 'input', 'Flat 1');
    fire(root, '#prop-postcode', 'input', 'B1 1BB');
    fire(root, '#prop-region', 'change', '');
    app.setView('pack');
    expect(events).toEqual([]);
  });

  it('counts region, landlord type and postcode lookups', async () => {
    const { root, events, click } = mount();
    fire(root, '#prop-region', 'change', 'london');
    fire(root, '#lt-organisation', 'change');
    click('find-region');
    await flush();
    expect(events).toEqual(['app_region_selected', 'landlord_type_chosen']); // no postcode entered
    fire(root, '#prop-postcode', 'input', 'B1 1BB');
    click('find-region');
    await flush();
    expect(events.slice(2)).toEqual(['app_postcode_lookup']);
  });

  it.each([
    ['status', 'change', 'input[data-field="status"]', undefined],
    ['choice', 'change', '[data-field="choice"]', undefined],
    ['date', 'change', '[data-field="date"]', '2027-01-01'],
    ['document type', 'change', '[data-field="dateKind"]', 'eic_issue'],
    ['value', 'input', '[data-field="value"]', '1'],
    ['note', 'input', '[data-field="note"]', 'x'],
  ] as const)('counts a checklist %s change', (_name, type, selector, value) => {
    const { root, events } = mount();
    fire(root, selector, type, value);
    expect(events).toEqual(['checklist_item_updated']);
  });

  it('counts the "Specify other" text', () => {
    const { root, events } = mount();
    const select = [...root.querySelectorAll<HTMLSelectElement>('[data-field="choice"]')].find((s) => [...s.options].some((o) => o.value === 'Other'))!;
    fire(root, `#${select.id}`, 'change', 'Other');
    events.length = 0;
    fire(root, '[data-field="other"]', 'input', 'x');
    expect(events).toEqual(['checklist_item_updated']);
  });

  it('counts five different items, not five changes to one', () => {
    const { root, events } = mount();
    const ids = [...new Set([...root.querySelectorAll<HTMLElement>('[data-field="status"]')].map((el) => el.dataset.item!))];
    const change = (id: string) => fire(root, `[data-field="status"][data-item="${id}"]`, 'change');
    for (let i = 0; i < 6; i++) change(ids[0]!);
    for (const id of ids.slice(1, 4)) change(id);
    expect(events).not.toContain('checklist_5_items_updated');
    change(ids[4]!);
    expect(events.at(-1)).toBe('checklist_5_items_updated');
  });

  it('counts adding a property, printing (before the dialogue opens) and downloads', () => {
    const seenAtPrint: CountEvent[] = [];
    const { app, events, click } = mount({ print: () => void seenAtPrint.push(...events) });
    click('add-property');
    app.setView('pack');
    click('print-pack');
    click('download-csv');
    app.setView('settings');
    click('download-backup');
    expect(seenAtPrint).toEqual(['property_added', 'pack_printed']);
    expect(events).toEqual(['property_added', 'pack_printed', 'csv_downloaded', 'backup_downloaded']);
  });

  it('counts a restore only when it is valid and confirmed', () => {
    const backup = createBackup(emptyData(), new Date());
    const cancelled = mount({ confirm: () => false });
    cancelled.app.restoreFromText(backup);
    expect(cancelled.events).toEqual([]);
    const { app, events } = mount();
    app.restoreFromText('not a backup');
    expect(events).toEqual([]);
    app.restoreFromText(backup);
    expect(events).toEqual(['backup_restored']);
  });
});

describe('what the browser entry points count', () => {
  const requests: { url: string; body: unknown }[] = [];
  const counted = () => requests.filter((r) => r.url === '/api/count').map((r) => r.body);

  beforeEach(() => {
    vi.resetModules();
    requests.length = 0;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      requests.push({ url, body: init?.body });
      return url === '/api/count' ? new Response(null, { status: 204 }) : englandResponse();
    });
    setUrl('https://landlordchecklist.uk/');
  });

  it('counts the finder and fee calculator only when they are used', async () => {
    document.body.innerHTML = `
      <div data-finder><form data-finder-form><input id="finder-postcode" /><button type="submit"></button></form>
        <select data-finder-region><option value=""></option><option value="london">London</option></select><div data-finder-result></div></div>
      <div data-fee-calc><input id="fee-date" value="2027-01-01" /><div data-fee-result></div></div>`;
    await import('../src/entries/site.ts');
    expect(document.querySelector('[data-fee-result]')!.textContent).toContain('£');
    const submit = async () => {
      document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await flush();
    };
    await submit(); // empty postcode
    fire(document, '[data-finder-region]', 'change', '');
    fire(document, '#fee-date', 'input', '');
    expect(counted()).toEqual([]);

    fire(document, '#fee-date', 'input', '2027-02-01');
    fire(document, '[data-finder-region]', 'change', 'london');
    document.querySelector<HTMLInputElement>('#finder-postcode')!.value = 'B1 1BB';
    await submit();
    expect(counted()).toEqual(['fee_calculated', 'finder_region_selected', 'finder_postcode_lookup']);
  });

  it('counts opening the app', async () => {
    document.body.innerHTML = '<div id="app"></div>';
    await import('../src/entries/app.ts');
    expect(counted()).toEqual(['app_opened']);
  });
});
