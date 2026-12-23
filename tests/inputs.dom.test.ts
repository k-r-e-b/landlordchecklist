// @vitest-environment happy-dom
/** Structured checklist inputs in the app: rendering, saving, "Other", legacy values and focus. */
import { describe, expect, it, vi } from 'vitest';
import { mountApp, type AppDeps } from '../src/app/app.ts';
import { DATA_KEY, emptyData, type AppData } from '../src/lib/store.ts';
import { memoryStorage } from './helpers.ts';

function mount(data?: AppData) {
  const storage = memoryStorage();
  if (data) storage.setItem(DATA_KEY, JSON.stringify(data));
  const deps: AppDeps = {
    storage,
    fetch: vi.fn(async () => { throw new Error('no network'); }),
    now: () => new Date(2026, 11, 21, 12, 0),
    confirm: vi.fn(() => true),
    print: vi.fn(),
    download: vi.fn(),
    base: '/',
  };
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app')!;
  const app = mountApp(root, deps, { search: '', hash: '' });
  const saved = () => { app.flush(); return JSON.parse(storage.getItem(DATA_KEY)!) as AppData; };
  return { app, root, saved };
}

const q = <T extends Element>(root: HTMLElement, sel: string) => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Nothing matches ${sel}`);
  return el;
};

/** The option the markup marks as selected (happy-dom's select.value ignores parsed `selected` attributes). */
function shown(root: HTMLElement, id: string): string {
  return q<HTMLSelectElement>(root, `#${id}`).querySelector<HTMLOptionElement>('option[selected]')?.value ?? '';
}

function choose(root: HTMLElement, id: string, value: string) {
  const s = q<HTMLSelectElement>(root, `#${id}`);
  s.value = value;
  s.dispatchEvent(new Event('change', { bubbles: true }));
}

function type(root: HTMLElement, id: string, value: string) {
  const el = q<HTMLInputElement>(root, `#${id}`);
  el.focus();
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('rendering', () => {
  it('renders dropdowns with a blank "Select…" placeholder and labels', () => {
    const { root } = mount();
    const s = q<HTMLSelectElement>(root, '#val-p-p_dwelling_type');
    expect(s.tagName).toBe('SELECT');
    expect(s.options[0]!.value).toBe('');
    expect(s.options[0]!.textContent).toBe('Select…');
    expect([...s.options].map((o) => o.value)).toContain('Flat / maisonette');
    expect(s.value).toBe('');
    expect(q(root, 'label[for="val-p-p_dwelling_type"]').textContent).toBe('Dwelling type');
  });

  it('renders number inputs for counts and a £ / per month rent box', () => {
    const { root } = mount();
    for (const id of ['p_bedrooms', 't_occupants', 't_households']) {
      const el = q<HTMLInputElement>(root, `#val-p-${id}`);
      expect(el.type).toBe('number');
      expect(el.getAttribute('min')).toBe('0');
      expect(el.getAttribute('step')).toBe('1');
      expect(el.getAttribute('inputmode')).toBe('numeric');
    }
    const rent = q<HTMLInputElement>(root, '#val-p-t_rent');
    expect(rent.type).toBe('number');
    expect(rent.getAttribute('inputmode')).toBe('decimal');
    expect(rent.closest('.input-affix')!.textContent).toContain('£');
    expect(q(root, `#${rent.getAttribute('aria-describedby')}`).textContent).toBe('per month');
  });

  it('keeps native date pickers, with the old value box relabelled as a note', () => {
    const { root } = mount();
    for (const id of ['t_gas_issue', 't_eicr_date', 't_tenancy_start', 't_epc', 't_licence']) {
      expect(q<HTMLInputElement>(root, `#date-p-${id}`).type, id).toBe('date');
    }
    for (const id of ['t_gas_issue', 't_eicr_date', 't_tenancy_start']) {
      expect(q(root, `label[for="val-p-${id}"]`).textContent).toBe('Note (optional)');
    }
    expect(q<HTMLInputElement>(root, '#note-p-t_licence').type).toBe('text');
    expect(q(root, 'label[for="note-p-t_licence"]').textContent).toBe('Licence number or note (optional)');
    expect(q(root, 'label[for="note-p-t_rent_bills"]').textContent).toBe('Which bills? (optional)');
  });

  it('keeps free text for names, addresses and the like', () => {
    const { root } = mount();
    expect(q<HTMLInputElement>(root, '#val-p-p_address').type).toBe('text');
    expect(q<HTMLInputElement>(root, '#val-l-l_ind_name').type).toBe('text');
  });
});

describe('saving', () => {
  it('saves a dropdown choice from the change event and keeps focus on it', () => {
    const { root, saved } = mount();
    q<HTMLSelectElement>(root, '#val-p-t_furnished').focus();
    choose(root, 'val-p-t_furnished', 'Part-furnished');
    expect(saved().properties[0]!.items.t_furnished!.value).toBe('Part-furnished');
    expect(document.activeElement?.id).toBe('val-p-t_furnished');
    expect(shown(root, 'val-p-t_furnished')).toBe('Part-furnished');
    choose(root, 'val-p-t_furnished', '');
    expect(saved().properties[0]!.items.t_furnished!.value).toBeUndefined();
  });

  it('saves numbers typed in number inputs', () => {
    const { root, saved } = mount();
    type(root, 'val-p-p_bedrooms', '3');
    type(root, 'val-p-t_rent', '950');
    const items = saved().properties[0]!.items;
    expect(items.p_bedrooms!.value).toBe('3');
    expect(items.t_rent!.value).toBe('950');
  });

  it('reveals the "Specify other" box when Other is chosen and stores "Other: …" without losing focus while typing', () => {
    const { app, root, saved } = mount();
    expect(root.querySelector('#oth-p-p_ownership_type')).toBeNull();
    choose(root, 'val-p-p_ownership_type', 'Other');
    expect(saved().properties[0]!.items.p_ownership_type!.value).toBe('Other');
    const box = q<HTMLInputElement>(root, '#oth-p-p_ownership_type');
    expect(q(root, 'label[for="oth-p-p_ownership_type"]').textContent).toBe('Specify other (optional)');
    type(root, 'oth-p-p_ownership_type', 'Rent to rent');
    expect(document.activeElement).toBe(box); // no re-render while typing
    expect(saved().properties[0]!.items.p_ownership_type!.value).toBe('Other: Rent to rent');
    app.render();
    expect(shown(root, 'val-p-p_ownership_type')).toBe('Other');
    expect(q<HTMLInputElement>(root, '#oth-p-p_ownership_type').value).toBe('Rent to rent');
    choose(root, 'val-p-p_ownership_type', 'Leasehold');
    expect(root.querySelector('#oth-p-p_ownership_type')).toBeNull();
    expect(saved().properties[0]!.items.p_ownership_type!.value).toBe('Leasehold');
  });

  it('stores notes separately from the dropdown choice', () => {
    const { root, saved } = mount();
    choose(root, 'val-p-t_licence', 'Selective licence');
    type(root, 'note-p-t_licence', 'SL/123');
    expect(document.activeElement?.id).toBe('note-p-t_licence');
    choose(root, 'val-p-t_licence', 'Additional HMO');
    expect(saved().properties[0]!.items.t_licence).toMatchObject({ value: 'Additional HMO', note: 'SL/123' });
  });

  it('keeps the certificate dashboard in step with the date pickers', () => {
    const { app, root } = mount();
    const radio = q<HTMLInputElement>(root, '#st-p-t_gas_issue-have_it');
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
    const d = q<HTMLInputElement>(root, '#date-p-t_gas_issue');
    d.value = '2026-03-01';
    d.dispatchEvent(new Event('change', { bubbles: true }));
    expect(app.active.items.t_gas_issue!.date).toBe('2026-03-01');
    app.setView('certificates');
    expect(root.textContent).toContain('1 March 2027');
  });
});

describe('older free-text values', () => {
  function legacy() {
    const d = emptyData();
    d.landlord.type = 'organisation';
    d.landlord.items.l_org_type = { status: 'have_it', value: 'Community benefit society' };
    const items = d.properties[0]!.items;
    items.p_dwelling_type = { status: 'have_it', value: 'Converted barn' };
    items.t_licence = { status: 'have_it', value: 'Selective, number SL/99' };
    items.t_rent = { status: 'have_it', value: '£950 monthly' };
    items.p_bedrooms = { status: 'have_it', value: 'three' };
    items.t_gas_issue = { status: 'have_it', value: 'issued 3 March 2026' };
    return d;
  }

  it('shows them without rewriting the stored data', () => {
    const { root, saved } = mount(legacy());
    // Dropdown with Other: shown as Other, text in the box.
    expect(shown(root, 'val-p-p_dwelling_type')).toBe('Other');
    expect(q<HTMLInputElement>(root, '#oth-p-p_dwelling_type').value).toBe('Converted barn');
    expect(shown(root, 'val-l-l_org_type')).toBe('Other');
    expect(q<HTMLInputElement>(root, '#oth-l-l_org_type').value).toBe('Community benefit society');
    // Dropdown without Other: kept as its own selected option.
    const lic = q<HTMLSelectElement>(root, '#val-p-t_licence');
    expect(shown(root, 'val-p-t_licence')).toBe('Selective, number SL/99');
    expect(lic.querySelector('option[selected]')!.textContent).toBe('Selective, number SL/99 (saved earlier)');
    // Numbers: non-numeric text stays editable as text.
    for (const [id, v] of [['t_rent', '£950 monthly'], ['p_bedrooms', 'three']] as const) {
      const el = q<HTMLInputElement>(root, `#val-p-${id}`);
      expect(el.type).toBe('text');
      expect(el.value).toBe(v);
    }
    // Date item note keeps typed dates visible.
    expect(q<HTMLInputElement>(root, '#val-p-t_gas_issue').value).toBe('issued 3 March 2026');
    // Nothing rewritten on load.
    expect(saved().properties[0]!.items.p_dwelling_type!.value).toBe('Converted barn');
  });

  it('moves old licence text into the note when a licence type is chosen', () => {
    const { root, saved } = mount(legacy());
    choose(root, 'val-p-t_licence', 'Selective licence');
    expect(saved().properties[0]!.items.t_licence).toMatchObject({ value: 'Selective licence', note: 'Selective, number SL/99' });
    expect(q<HTMLInputElement>(root, '#note-p-t_licence').value).toBe('Selective, number SL/99');
  });

  it('switches to the number box once a plain number is entered', () => {
    const { app, root } = mount(legacy());
    type(root, 'val-p-t_rent', '950');
    app.render();
    expect(q<HTMLInputElement>(root, '#val-p-t_rent').type).toBe('number');
    expect(q<HTMLInputElement>(root, '#val-p-t_rent').value).toBe('950');
  });
});
