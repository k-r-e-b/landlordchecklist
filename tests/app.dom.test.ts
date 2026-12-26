// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountApp, type AppDeps } from '../src/app/app.ts';
import { DATA_KEY, createBackup, emptyData, newProperty } from '../src/lib/store.ts';
import { BOM } from '../src/lib/csv.ts';
import { memoryStorage } from './helpers.ts';

function makeDeps(over: Partial<AppDeps> = {}) {
  const calls: { url: string; body: string }[] = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, body: String(init?.body ?? '') });
    if (url.startsWith('https://api.postcodes.io/postcodes/')) {
      const pc = decodeURIComponent(url.split('/').pop()!);
      if (pc === 'B1 1BB') return new Response(JSON.stringify({ status: 200, result: { region: 'West Midlands', country: 'England' } }), { status: 200 });
      if (pc === 'EH1 1YZ') return new Response(JSON.stringify({ status: 200, result: { region: null, country: 'Scotland' } }), { status: 200 });
      return new Response(JSON.stringify({ status: 404, error: 'Postcode not found' }), { status: 404 });
    }
    throw new Error(`Unexpected request to ${url}`);
  });
  const deps: AppDeps = {
    storage: memoryStorage(),
    fetch,
    now: () => new Date(2026, 11, 21, 12, 0),
    confirm: vi.fn(() => true),
    print: vi.fn(),
    download: vi.fn(),
    base: '/',
    ...over,
  };
  return { deps, calls, fetch };
}

function mount(deps: AppDeps, loc = { search: '', hash: '' }) {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app')!;
  const app = mountApp(root, deps, loc);
  return { app, root };
}

function setStatus(root: HTMLElement, scope: 'l' | 'p', id: string, status: string) {
  const radio = root.querySelector<HTMLInputElement>(`#st-${scope}-${id}-${status}`);
  if (!radio) throw new Error(`No radio for ${scope}-${id}-${status}`);
  radio.checked = true;
  radio.dispatchEvent(new Event('change', { bubbles: true }));
}

function click(root: HTMLElement, selector: string) {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Nothing matches ${selector}`);
  el.click();
}

const overall = (root: HTMLElement) => root.querySelector('#meter-overall [role="progressbar"]')!.getAttribute('aria-valuenow');
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  document.body.className = '';
});

describe('checklist', () => {
  it('renders the checklist with all sections, the privacy promise and a 0% meter', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps);
    expect(root.textContent).toContain('Your checklist stays in your browser');
    for (const t of ['Property details', 'Ownership and management', 'Tenancy and occupancy', 'Safety and certificates']) {
      expect(root.textContent).toContain(t);
    }
    expect(root.textContent).toContain('Can follow within 28 days');
    expect(overall(root)).toBe('0');
  });

  it('updates the meter as items are ticked, and ignores N/A', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps);
    setStatus(root, 'p', 'p_address', 'have_it');
    // 1 of 21 applicable -> 4%
    expect(overall(root)).toBe('4');
    expect(root.querySelector('#meter-overall')!.textContent).toContain('1 of 21');
    setStatus(root, 'p', 'p_freeholder_superior_manager', 'na');
    expect(root.querySelector('#meter-overall')!.textContent).toContain('1 of 20');
    setStatus(root, 'p', 't_rent', 'agent');
    expect(root.querySelector('#meter-overall')!.textContent).toContain('2 of 20');
    // conditional gas item applies once the user says so
    setStatus(root, 'p', 't_gas_copy', 'not_started');
    expect(root.querySelector('#meter-overall')!.textContent).toContain('2 of 21');
  });

  it('shows "Ready to register" once all at-entry items are done', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps);
    setStatus(root, 'l', 'l_ind_name', 'have_it');
    for (const id of ['l_ind_dob', 'l_ind_address', 'l_ind_phone', 'l_ind_email']) setStatus(root, 'l', id, 'have_it');
    for (const id of ['p_address', 'p_landlord_correspondence', 'p_dwelling_type', 'p_bedrooms', 'p_let', 'p_ownership_type', 'p_freeholder_superior_manager']) {
      setStatus(root, 'p', id, 'have_it');
    }
    expect(root.textContent).toContain('Ready to register.');
  });

  it('switches landlord sets between individual and organisation', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps);
    expect(root.querySelector('#st-l-l_ind_name-have_it')).not.toBeNull();
    const org = root.querySelector<HTMLInputElement>('#lt-organisation')!;
    org.checked = true;
    org.dispatchEvent(new Event('change', { bubbles: true }));
    expect(root.querySelector('#st-l-l_ind_name-have_it')).toBeNull();
    expect(root.querySelector('#st-l-l_org_name-have_it')).not.toBeNull();
  });

  it('nudges against typing sensitive values and never requires values', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps);
    const dob = root.querySelector('#item-l-l_ind_dob')!;
    expect(dob.textContent).toContain('We suggest ticking "Have it" rather than typing it here');
  });

  it('data survives a reload', () => {
    const { deps } = makeDeps();
    const first = mount(deps);
    setStatus(first.root, 'p', 'p_address', 'have_it');
    const nick = first.root.querySelector<HTMLInputElement>('#prop-nickname')!;
    nick.value = '12 Rose Street';
    nick.dispatchEvent(new Event('input', { bubbles: true }));
    first.app.flush();
    const second = mount(deps);
    expect(second.app.active.nickname).toBe('12 Rose Street');
    expect(second.root.querySelector<HTMLInputElement>('#st-p-p_address-have_it')!.checked).toBe(true);
  });

  it('applies ?region= from the landing page', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps, { search: '?region=london', hash: '' });
    expect(app.active.regionSlug).toBe('london');
    expect(root.textContent).toContain('14 October 2027');
  });
});

describe('postcode lookup in the app', () => {
  it('finds the region from the property postcode (only the postcode is sent)', async () => {
    const { deps, calls } = makeDeps();
    const { app, root } = mount(deps);
    const pc = root.querySelector<HTMLInputElement>('#prop-postcode')!;
    pc.value = 'b1 1bb';
    pc.dispatchEvent(new Event('input', { bubbles: true }));
    await app.findRegion();
    expect(app.active.regionSlug).toBe('west-midlands');
    expect(app.active.postcode).toBe('B1 1BB');
    expect(root.textContent).toContain('15 December 2026');
    expect(root.textContent).toContain('14 March 2027');
    expect(calls).toEqual([{ url: 'https://api.postcodes.io/postcodes/B1%201BB', body: '' }]);
  });

  it('shows the non-England note for a Scottish postcode', async () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps);
    app.active.postcode = 'EH1 1YZ';
    await app.findRegion();
    expect(root.querySelector('[data-result="other-nation"]')!.textContent).toContain('This database is for England only');
    expect(root.querySelector('a[href="https://landlordregistrationscotland.gov.uk/"]')).not.toBeNull();
    expect(root.querySelector('#prop-region')).not.toBeNull();
  });

  it('shows the not-found message for B1 1AA and keeps the region dropdown', async () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps);
    app.active.postcode = 'B1 1AA';
    await app.findRegion();
    expect(root.textContent).toContain("We couldn't find that postcode. Check it or choose your region.");
    expect(root.querySelectorAll('#prop-region option')).toHaveLength(10);
  });

  it('the region dropdown works without any network access', () => {
    const { deps, fetch } = makeDeps();
    const { app, root } = mount(deps);
    const sel = root.querySelector<HTMLSelectElement>('#prop-region')!;
    sel.value = 'north-east';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(app.active.regionSlug).toBe('north-east');
    expect(root.textContent).toContain('14 September 2027');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('every feature is unlocked by default (free v1)', () => {
  it('shows no paid-tier wording, locks or licence UI in any view', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps);
    for (const view of ['checklist', 'properties', 'certificates', 'pack', 'settings'] as const) {
      app.setView(view);
      const text = root.textContent ?? '';
      expect(text, view).not.toMatch(/\bPlus\b|£17|licence key|Lemon Squeezy|Upgrade|Coming soon|Demo/i);
      expect(root.querySelector('#upgrade-panel, #licence-key, #demo-unlock'), view).toBeNull();
    }
    expect(root.querySelector('.tabs')!.textContent).not.toContain('(');
  });

  it('adds multiple properties and shows the portfolio overview', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps);
    click(root, '[data-action="add-property"]');
    click(root, '[data-action="add-property"]');
    expect(app.data.properties).toHaveLength(3);
    expect(root.querySelector('#prop-switch')).not.toBeNull();
    app.setView('properties');
    expect(root.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('shows the certificate expiry dashboard', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps, { search: '', hash: '#certificates' });
    expect(root.querySelector('#view-heading')!.textContent).toBe('Certificates');
    app.data.properties[0]!.items.t_eicr_date = { status: 'have_it', date: '2026-12-01', dateKind: 'eicr_expiry' };
    app.setView('certificates');
    expect(root.textContent).toContain('Expired');
    expect(root.textContent).toContain('within 28 days of that change or expiry');
  });

  it('prints the pack with the legal notes on every page', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps);
    click(root, '[data-action="add-property"]');
    app.setView('pack');
    expect(document.body.classList.contains('view-pack')).toBe(true);
    const pages = root.querySelectorAll('.pack-page');
    expect(pages).toHaveLength(1 + 2);
    for (const p of pages) {
      expect(p.textContent).toContain('It is not legal advice and is not affiliated with GOV.UK or MHCLG');
      expect(p.textContent).toContain('Information last checked: 19 December 2026');
      expect(p.textContent).toContain('is an independent tool');
      expect(p.querySelector('a[href="https://www.gov.uk/register-your-rental-property"]')).not.toBeNull();
      expect(p.querySelector('a[href="https://www.gov.uk/guidance/register-your-rental-property-service-guidance-for-landlords"]')).not.toBeNull();
    }
    expect(pages[1]!.textContent).toContain('28-day rule');
    expect(pages[1]!.textContent).toContain('£65 per property per year');
    click(root, '[data-action="print-pack"]');
    expect(deps.print).toHaveBeenCalledTimes(1);
  });

  it('downloads the CSV export', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps, { search: '', hash: '#pack' });
    click(root, '[data-action="download-csv"]');
    const [name, content, mime] = (deps.download as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(name).toMatch(/\.csv$/);
    expect(String(content).startsWith(BOM)).toBe(true);
    expect(mime).toContain('text/csv');
  });

  it('restoring a multi-property backup keeps every property usable', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps, { search: '', hash: '#settings' });
    const other = emptyData();
    other.properties.push(newProperty('Second'), newProperty('Third'));
    app.restoreFromText(createBackup(other));
    expect(root.textContent).toContain('Backup restored: 3 properties.');
    click(root, '[data-action="nav"][data-view="checklist"]');
    click(root, '[data-action="add-property"]');
    expect(app.data.properties).toHaveLength(4);
  });

  it('old saved data with a legacy demo setting still loads', () => {
    const { deps } = makeDeps();
    const d = { ...emptyData(), settings: { demoUnlock: true } };
    deps.storage.setItem(DATA_KEY, JSON.stringify(d));
    const { app } = mount(deps);
    expect(app.data.properties).toHaveLength(1);
    expect('settings' in app.data).toBe(false);
  });
});

describe('backup and restore in the app', () => {
  it('downloads a JSON backup', () => {
    const { deps } = makeDeps();
    const { root } = mount(deps, { search: '', hash: '#settings' });
    click(root, '[data-action="download-backup"]');
    const [name, content] = (deps.download as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(name).toMatch(/^landlord-register-ready-backup-2026-12-21\.json$/);
    expect(JSON.parse(String(content)).app).toBe('landlord-register-ready');
  });

  it('rejects an invalid backup with a message and no data loss', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps, { search: '', hash: '#settings' });
    app.active.nickname = 'Keep me';
    app.save();
    app.restoreFromText('{"app":"something-else"}');
    expect(root.textContent).toContain('This file is not a Landlord Register-Ready backup. Nothing has been changed.');
    expect(app.data.properties[0]!.nickname).toBe('Keep me');
    expect(deps.confirm).not.toHaveBeenCalled();
  });

  it('asks before overwriting, then restores', () => {
    const { deps } = makeDeps();
    const { app } = mount(deps, { search: '', hash: '#settings' });
    const other = emptyData();
    other.properties[0]!.nickname = 'From backup';
    app.restoreFromText(createBackup(other));
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect(app.data.properties[0]!.nickname).toBe('From backup');
    // reload: still restored
    expect(mount(deps).app.data.properties[0]!.nickname).toBe('From backup');
  });

  it('does nothing if the user cancels the overwrite', () => {
    const { deps } = makeDeps({ confirm: vi.fn(() => false) });
    const { app } = mount(deps, { search: '', hash: '#settings' });
    app.active.nickname = 'Original';
    const other = emptyData();
    other.properties[0]!.nickname = 'From backup';
    app.restoreFromText(createBackup(other));
    expect(app.data.properties[0]!.nickname).toBe('Original');
  });
});

describe('privacy (criterion 13)', () => {
  it('never sends checklist data anywhere', async () => {
    const { deps, calls } = makeDeps();
    const { app, root } = mount(deps);
    const val = root.querySelector<HTMLInputElement>('#val-p-p_address')!;
    val.value = 'SECRET ADDRESS 123';
    val.dispatchEvent(new Event('input', { bubbles: true }));
    app.active.postcode = 'B1 1BB';
    await app.findRegion();
    click(root, '[data-action="nav"][data-view="pack"]');
    click(root, '[data-action="download-csv"]');
    click(root, '[data-action="nav"][data-view="settings"]');
    click(root, '[data-action="download-backup"]');
    await flush();
    expect(calls).toHaveLength(1);
    for (const c of calls) {
      expect(c.url.startsWith('https://api.postcodes.io/')).toBe(true);
      expect(c.url + c.body).not.toContain('SECRET');
    }
  });
});

describe('markup integrity', () => {
  it('never renders duplicate element ids, in any view, with one or several properties', () => {
    for (const extra of [0, 1]) {
      const { deps } = makeDeps();
      const { app, root } = mount(deps);
      if (extra) app.data.properties.push(newProperty('Second'));
      for (const view of ['checklist', 'properties', 'certificates', 'pack', 'settings'] as const) {
        app.setView(view);
        const ids = [...root.querySelectorAll('[id]')].map((e) => e.id);
        const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
        expect(dupes, `${view} (properties=${1 + extra})`).toEqual([]);
      }
    }
  });

  it('every form control has an accessible label', () => {
    const { deps } = makeDeps();
    const { app, root } = mount(deps);
    for (const view of ['checklist', 'settings', 'pack'] as const) {
      app.setView(view);
      for (const el of root.querySelectorAll<HTMLInputElement>('input, select, textarea')) {
        const labelled = (el.id && root.querySelector(`label[for="${el.id}"]`)) || el.closest('label') || el.getAttribute('aria-label');
        expect(labelled, `${view}: #${el.id}`).toBeTruthy();
      }
    }
  });
});
