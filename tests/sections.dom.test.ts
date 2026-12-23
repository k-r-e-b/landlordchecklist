// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountApp, startBrowserApp, type AppDeps } from '../src/app/app.ts';
import { ALL_ITEMS, SECTIONS, type ItemStatus, type SectionId } from '../src/lib/checklist.ts';
import { DATA_KEY, emptyData, newProperty, resolveStorage, type AppData } from '../src/lib/store.ts';
import { memoryStorage } from './helpers.ts';

function makeDeps(data?: AppData): AppDeps {
  const storage = memoryStorage();
  if (data) storage.setItem(DATA_KEY, JSON.stringify(data));
  return {
    storage,
    fetch: vi.fn(async () => { throw new Error('No requests expected'); }),
    now: () => new Date(2026, 11, 21, 12, 0),
    confirm: () => true,
    print: vi.fn(),
    download: vi.fn(),
    base: '/',
  };
}

function mount(data?: AppData) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app')!;
  const app = mountApp(root, makeDeps(data), { search: '', hash: '' });
  return { app, root };
}

/** Data with every item in the given sections set to a status (N/A counts as done). */
function dataWith(sections: SectionId[], status: ItemStatus): AppData {
  const data = emptyData();
  data.landlord.type = 'individual';
  for (const item of ALL_ITEMS.filter((i) => sections.includes(i.section))) {
    const states = item.scope === 'landlord' ? data.landlord.items : data.properties[0]!.items;
    states[item.id] = { status };
  }
  return data;
}

const toggle = (root: HTMLElement, id: SectionId) => root.querySelector<HTMLButtonElement>(`#sec-toggle-${id}`)!;
const panel = (root: HTMLElement, id: SectionId) => root.querySelector<HTMLElement>(`#sec-panel-${id}`)!;
const isOpen = (root: HTMLElement, id: SectionId) => {
  const expanded = toggle(root, id).getAttribute('aria-expanded') === 'true';
  expect(panel(root, id).hidden).toBe(!expanded);
  return expanded;
};
const openIds = (root: HTMLElement) => SECTIONS.map((s) => s.id).filter((id) => isOpen(root, id));
const toggleAll = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('#toggle-all-sections')!;

describe('collapsible checklist sections', () => {
  it('renders an accessible disclosure button for each section', () => {
    const { root } = mount();
    for (const s of SECTIONS) {
      const btn = toggle(root, s.id);
      expect(btn.tagName).toBe('BUTTON');
      expect(btn.getAttribute('aria-controls')).toBe(`sec-panel-${s.id}`);
      expect(btn.textContent).toMatch(/\d+ of \d+ done \(\d+%\)/);
      expect(btn.textContent).toMatch(/Needed at registration|Can follow within 28 days/);
      expect(btn.querySelector('.chevron')).not.toBeNull();
    }
  });

  it('opens only the first section on a fresh checklist', () => {
    const { root } = mount();
    expect(openIds(root)).toEqual(['landlord']);
  });

  it('opens the first incomplete section, counting N/A as done', () => {
    const { root } = mount(dataWith(['landlord'], 'na'));
    expect(openIds(root)).toEqual(['property']);
  });

  it('opens the first section when every section is complete', () => {
    const { root } = mount(dataWith(SECTIONS.map((s) => s.id), 'have_it'));
    expect(openIds(root)).toEqual(['landlord']);
  });

  it('toggles a section open and closed and keeps focus on its button', () => {
    const { root } = mount();
    toggle(root, 'safety').click();
    expect(isOpen(root, 'safety')).toBe(true);
    expect(document.activeElement?.id).toBe('sec-toggle-safety');
    toggle(root, 'safety').click();
    expect(isOpen(root, 'safety')).toBe(false);
    toggle(root, 'landlord').click();
    expect(isOpen(root, 'landlord')).toBe(false);
  });

  it('expands and collapses all sections with one toggle button', () => {
    const { root } = mount();
    expect(toggleAll(root).textContent).toContain('Expand all');
    toggleAll(root).click();
    expect(openIds(root)).toEqual(SECTIONS.map((s) => s.id));
    expect(toggleAll(root).textContent).toContain('Collapse all');
    toggleAll(root).click();
    expect(openIds(root)).toEqual([]);
    expect(toggleAll(root).textContent).toContain('Expand all');
  });

  it('opens and scrolls to a section from the Completeness sidebar', () => {
    const scroll = vi.fn();
    (Element.prototype as { scrollIntoView: unknown }).scrollIntoView = scroll;
    const { root } = mount();
    const link = root.querySelector<HTMLButtonElement>('#meter-tenancy-label')!;
    expect(link.tagName).toBe('BUTTON');
    link.click();
    expect(isOpen(root, 'tenancy')).toBe(true);
    expect(isOpen(root, 'landlord')).toBe(true);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect((scroll.mock.contexts[0] as HTMLElement).id).toBe('section-tenancy');
    expect(document.activeElement?.id).toBe('sec-toggle-tenancy');
  });

  it('keeps open and closed sections after ticking a status, typing a note or a full re-render', () => {
    const { app, root } = mount();
    toggle(root, 'ownership').click();
    toggle(root, 'landlord').click();
    expect(openIds(root)).toEqual(['ownership']);

    const radio = root.querySelector<HTMLInputElement>('#sec-panel-ownership input[type="radio"][value="have_it"]')!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    expect(openIds(root)).toEqual(['ownership']);
    expect(document.activeElement?.id).toBe(radio.id);

    const note = root.querySelector<HTMLInputElement>('#sec-panel-ownership input[data-field="value"]')!;
    note.value = 'With the agent';
    note.dispatchEvent(new Event('input', { bubbles: true }));
    app.render();
    expect(openIds(root)).toEqual(['ownership']);
    expect(root.querySelector<HTMLInputElement>(`#${note.id}`)!.value).toBe('With the agent');
  });

  it('gives each property its own default state and remembers it for the visit', () => {
    const data = dataWith(['landlord', 'property'], 'na');
    data.properties.push(newProperty('Flat 2'));
    const { root } = mount(data);
    // Landlord done, property 1's details done: first incomplete is ownership.
    expect(openIds(root)).toEqual(['ownership']);
    toggle(root, 'safety').click();

    const switcher = root.querySelector<HTMLSelectElement>('#prop-switch')!;
    switcher.value = data.properties[1]!.id;
    switcher.dispatchEvent(new Event('change', { bubbles: true }));
    expect(openIds(root)).toEqual(['property']);

    const back = root.querySelector<HTMLSelectElement>('#prop-switch')!;
    back.value = data.properties[0]!.id;
    back.dispatchEvent(new Event('change', { bubbles: true }));
    expect(openIds(root)).toEqual(['ownership', 'safety']);
  });
});

describe('blocked localStorage', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
  afterEach(() => {
    if (original) Object.defineProperty(window, 'localStorage', original);
  });

  function start() {
    document.body.innerHTML = '<div id="app" data-base="/"></div>';
    const root = document.getElementById('app')!;
    return { app: startBrowserApp(root), root };
  }

  it('shows the warning and keeps working in memory when the localStorage getter throws', () => {
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => { throw new DOMException('denied', 'SecurityError'); } });
    const { root } = start();
    expect(root.querySelector('[role="alert"]')?.textContent).toMatch(/blocking local storage/);
    const radio = root.querySelector<HTMLInputElement>('#sec-panel-landlord input[type="radio"][value="have_it"]')!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    expect(root.querySelector('#meter-overall')!.textContent).toContain('1 of');
  });

  it('shows the warning when setItem throws', () => {
    const throwing = { getItem: () => null, setItem: () => { throw new DOMException('full', 'QuotaExceededError'); }, removeItem: () => {} };
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => throwing });
    const { root } = start();
    expect(root.querySelector('[role="alert"]')?.textContent).toMatch(/blocking local storage/);
  });

  it('shows no warning when localStorage works', () => {
    expect(resolveStorage(() => memoryStorage()).warning).toBeUndefined();
    window.localStorage.clear();
    const { root } = start();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('print CSS', () => {
  it('prints every checklist section expanded', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/styles/main.css', 'utf8');
    // Must be in the base layer to beat Tailwind's preflight [hidden] rule.
    const base = css.slice(css.indexOf('@layer base'), css.indexOf('@layer components'));
    expect(base).toMatch(/@media print \{ \.section-panel\[hidden\] \{ display: block !important; \} \}/);
  });
});
