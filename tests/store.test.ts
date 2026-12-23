import { describe, expect, it } from 'vitest';
import {
  DATA_KEY, SCHEMA_VERSION, createBackup, emptyData, loadData, newProperty, parseBackup, saveData, validateAppData,
  type StorageLike,
} from '../src/lib/store.ts';
import { memoryStorage } from './helpers.ts';


function sample() {
  const d = emptyData();
  d.landlord.type = 'organisation';
  d.landlord.items.l_org_name = { status: 'have_it', value: 'Acme Lettings Ltd' };
  const p = d.properties[0]!;
  p.nickname = '12 Rose Street';
  p.postcode = 'LS1 4AP';
  p.regionSlug = 'yorkshire-and-the-humber';
  p.items.p_address = { status: 'have_it', value: '12 Rose Street, Leeds' };
  p.items.t_eicr_date = { status: 'have_it', date: '2030-01-31', dateKind: 'eicr_expiry' };
  const p2 = newProperty('Flat 2');
  p2.regionSlug = 'london';
  d.properties.push(p2);
  d.activePropertyId = p2.id;
  return d;
}

describe('localStorage persistence', () => {
  it('uses the lrr_ prefix and a schema version', () => {
    expect(DATA_KEY.startsWith('lrr_')).toBe(true);
    const s = memoryStorage();
    saveData(s, sample());
    expect(JSON.parse(s.map.get(DATA_KEY)!).schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('survives a reload (save then load reproduces the data)', () => {
    const s = memoryStorage();
    const d = sample();
    saveData(s, d);
    const { data, warning } = loadData(s);
    expect(warning).toBeUndefined();
    expect(data).toEqual(d);
  });

  it('starts fresh with one property when nothing is stored', () => {
    const { data } = loadData(memoryStorage());
    expect(data.properties).toHaveLength(1);
    expect(data.landlord.type).toBeNull();
  });

  it('keeps an unreadable copy rather than losing corrupt data', () => {
    const s = memoryStorage();
    s.setItem(DATA_KEY, '{not json');
    const { data, warning } = loadData(s);
    expect(warning).toMatch(/could not be read/);
    expect(data.properties).toHaveLength(1);
    const kept = [...s.map.keys()].find((k) => k.startsWith('lrr_data_unreadable_'));
    expect(kept && s.map.get(kept)).toBe('{not json');
  });

  it('copes with storage that throws', () => {
    const throwing: StorageLike = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => {} };
    expect(loadData(throwing).warning).toMatch(/blocking local storage/);
    expect(saveData(throwing, emptyData())).toBe(false);
  });
});

describe('JSON backup / restore', () => {
  it('backup then restore on a cleared browser reproduces the data', () => {
    const d = sample();
    const file = createBackup(d, new Date('2026-12-21T10:00:00Z'));
    const restored = parseBackup(file);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.data).toEqual(d);
    const cleared = memoryStorage();
    saveData(cleared, restored.data);
    expect({ ...loadData(cleared).data, updatedAt: '' }).toEqual({ ...d, updatedAt: '' });
  });

  it('includes an app id, schema version and export time', () => {
    const b = JSON.parse(createBackup(sample(), new Date('2026-12-21T10:00:00Z')));
    expect(b.app).toBe('landlord-register-ready');
    expect(b.schemaVersion).toBe(SCHEMA_VERSION);
    expect(b.exportedAt).toBe('2026-12-21T10:00:00.000Z');
  });

  const good = () => JSON.parse(createBackup(sample()));
  const cases: [string, (b: any) => unknown, RegExp][] = [
    ['not JSON', () => 'nope{', /not valid JSON/],
    ['another app', (b) => ({ ...b, app: 'something-else' }), /not a Landlord Register-Ready backup/],
    ['no schema version', (b) => { delete b.schemaVersion; return b; }, /schema version/],
    ['a newer schema version', (b) => { b.data.schemaVersion = SCHEMA_VERSION + 1; return b; }, /newer version/],
    ['an unknown status', (b) => { b.data.properties[0].items.p_address.status = 'maybe'; return b; }, /unknown status/],
    ['an unknown region', (b) => { b.data.properties[0].regionSlug = 'wales'; return b; }, /unknown region/],
    ['an invalid date', (b) => { b.data.properties[0].items.t_eicr_date.date = '31/01/2030'; return b; }, /invalid date/],
    ['no properties', (b) => { b.data.properties = []; return b; }, /No properties/],
    ['duplicate property ids', (b) => { b.data.properties[1].id = b.data.properties[0].id; return b; }, /duplicate id/],
    ['a bad landlord type', (b) => { b.data.landlord.type = 'robot'; return b; }, /Landlord type/],
    ['non-string values', (b) => { b.data.properties[0].items.p_address.value = 42; return b; }, /invalid value/],
  ];
  it.each(cases)('rejects a file with %s, with a message', (_name, mutate, msg) => {
    const out = mutate(good());
    const text = typeof out === 'string' ? out : JSON.stringify(out);
    const r = parseBackup(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(msg);
  });

  it('rejecting an invalid file does not touch stored data', () => {
    const s = memoryStorage();
    const d = sample();
    saveData(s, d);
    const before = s.map.get(DATA_KEY);
    expect(parseBackup('{"app":"landlord-register-ready","schemaVersion":1,"data":{}}').ok).toBe(false);
    expect(s.map.get(DATA_KEY)).toBe(before);
  });

  it('ignores unknown item ids from future versions and fixes a dangling active id', () => {
    const b = good();
    b.data.properties[0].items.future_item = { status: 'have_it' };
    b.data.activePropertyId = 'missing';
    const r = validateAppData(b.data);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.properties[0]!.items.future_item).toBeUndefined();
    expect(r.data.activePropertyId).toBe(r.data.properties[0]!.id);
  });
});
