/** Structured inputs: metadata, dropdown options, "Other", legacy text, numbers and exports. */
import { describe, expect, it } from 'vitest';
import {
  ALL_ITEMS, INPUTS, ITEM_BY_ID, NOTES, OTHER, composeOther, displayValue, hasOther, isPlainNumber, readSelectValue,
  type InputSpec,
} from '../src/lib/checklist.ts';
import { buildCsvRows } from '../src/lib/csv.ts';
import { emptyData, parseBackup, createBackup, validateAppData } from '../src/lib/store.ts';
import { propertyPageHtml, landlordPageHtml } from '../src/app/pack.ts';

type SelectSpec = Extract<InputSpec, { kind: 'select' }>;
type NumberSpec = Extract<InputSpec, { kind: 'number' }>;
const sel = (id: string) => ITEM_BY_ID.get(id)!.input as SelectSpec;
const num = (id: string) => ITEM_BY_ID.get(id)!.input as NumberSpec;

describe('input metadata', () => {
  it('only refers to real checklist items, and every item has an input spec', () => {
    for (const id of [...Object.keys(INPUTS), ...Object.keys(NOTES)]) expect(ITEM_BY_ID.has(id), id).toBe(true);
    for (const item of ALL_ITEMS) expect(item.input, item.id).toBeDefined();
  });

  it('has the agreed dropdown option lists', () => {
    expect(sel('l_org_type').options).toEqual(['Limited company', 'LLP', 'Partnership', 'Charity', 'Trust', 'Other']);
    expect(sel('l_rep_capacity').options).toEqual(['Power of attorney', 'Personal representative', 'Deputy', 'Receiver', 'Other']);
    expect(sel('p_ownership_type').options).toEqual(['Freehold', 'Leasehold', 'Shared ownership', 'Other']);
    expect(sel('p_dwelling_type').options).toEqual(['Detached', 'Semi-detached', 'Terraced', 'Flat / maisonette', 'Bungalow', 'HMO / bedsit', 'Other']);
    expect(sel('p_let').options).toEqual(['Yes — currently let', 'No — unoccupied']);
    expect(sel('t_licence').options).toEqual(['None required', 'Mandatory HMO', 'Additional HMO', 'Selective licence']);
    expect(sel('t_epc').options).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Exempt / not required']);
    expect(sel('t_mees').options).toEqual(['Not needed (EPC E+)', 'All improvements made', 'High cost', 'Wall insulation', 'Third-party consent', 'Devaluation', 'New landlord (6 months)']);
    expect(sel('t_rent_bills').options).toEqual(['No (excluded)', 'Yes (all included)', 'Partial (some included)']);
    expect(sel('t_furnished').options).toEqual(['Unfurnished', 'Part-furnished', 'Furnished']);
  });

  it('offers "Other" only on the four open-ended dropdowns', () => {
    const withOther = ALL_ITEMS.filter((i) => hasOther(i.input)).map((i) => i.id).sort();
    expect(withOther).toEqual(['l_org_type', 'l_rep_capacity', 'p_dwelling_type', 'p_ownership_type']);
  });

  it('uses number inputs for counts and rent, and free text for everything else', () => {
    const numbers = ALL_ITEMS.filter((i) => i.input.kind === 'number').map((i) => i.id).sort();
    expect(numbers).toEqual(['p_bedrooms', 't_households', 't_occupants', 't_rent']);
    expect(num('t_rent').money).toBe(true);
    for (const id of ['l_ind_name', 'l_org_ch', 'l_org_charity', 'p_address', 'p_freeholder_superior_manager', 'l_ind_email']) {
      expect(ITEM_BY_ID.get(id)!.input.kind, id).toBe('text');
    }
  });

  it('keeps notes for licence number, which bills and EPC number', () => {
    expect(ALL_ITEMS.filter((i) => i.note).map((i) => i.id).sort()).toEqual(['t_epc', 't_licence', 't_rent_bills']);
    expect(ITEM_BY_ID.get('t_licence')!.note!.label).toBe('Licence number or note (optional)');
    expect(ITEM_BY_ID.get('t_rent_bills')!.note!.label).toBe('Which bills? (optional)');
  });

  it('keeps native date pickers on the date items', () => {
    for (const id of ['t_gas_issue', 't_eicr_date', 't_tenancy_start', 't_epc', 't_licence']) expect(ITEM_BY_ID.get(id)!.date, id).toBeDefined();
  });
});

describe('dropdown values', () => {
  it('reads presets (case-insensitively), blanks and Other values', () => {
    expect(readSelectValue(sel('p_ownership_type'), undefined)).toEqual({ choice: '', detail: '', legacy: false });
    expect(readSelectValue(sel('p_ownership_type'), 'Leasehold')).toEqual({ choice: 'Leasehold', detail: '', legacy: false });
    expect(readSelectValue(sel('p_ownership_type'), ' leasehold ')).toEqual({ choice: 'Leasehold', detail: '', legacy: false });
    expect(readSelectValue(sel('p_ownership_type'), 'Other')).toEqual({ choice: OTHER, detail: '', legacy: false });
    expect(readSelectValue(sel('p_ownership_type'), 'Other: Rent to rent')).toEqual({ choice: OTHER, detail: 'Rent to rent', legacy: false });
  });

  it('composes Other values and round-trips them', () => {
    expect(composeOther('')).toBe('Other');
    expect(composeOther('   ')).toBe('Other');
    expect(composeOther('Community interest company')).toBe('Other: Community interest company');
    expect(readSelectValue(sel('l_org_type'), composeOther('CIC')).detail).toBe('CIC');
  });

  it('shows older free text as Other with the text in the box (dropdowns with Other)', () => {
    expect(readSelectValue(sel('p_dwelling_type'), 'Converted barn')).toEqual({ choice: OTHER, detail: 'Converted barn', legacy: true });
  });

  it('keeps older free text as its own option (dropdowns without Other)', () => {
    expect(readSelectValue(sel('t_licence'), 'Selective, no. SL/123')).toEqual({ choice: 'Selective, no. SL/123', detail: '', legacy: true });
  });
});

describe('numbers', () => {
  it('recognises plain numbers', () => {
    expect(isPlainNumber(num('p_bedrooms'), '3')).toBe(true);
    expect(isPlainNumber(num('p_bedrooms'), '3 bedrooms')).toBe(false);
    expect(isPlainNumber(num('p_bedrooms'), '2.5')).toBe(false);
    expect(isPlainNumber(num('t_rent'), '950')).toBe(true);
    expect(isPlainNumber(num('t_rent'), '950.50')).toBe(true);
    expect(isPlainNumber(num('t_rent'), '£950 monthly')).toBe(false);
  });
});

describe('display values for CSV and the pack', () => {
  const item = (id: string) => ITEM_BY_ID.get(id)!;
  it('formats rent, Other and legacy values readably', () => {
    expect(displayValue(item('t_rent'), { status: 'have_it', value: '950' })).toBe('£950 per month');
    expect(displayValue(item('t_rent'), { status: 'have_it', value: '£950 monthly' })).toBe('£950 monthly');
    expect(displayValue(item('p_ownership_type'), { status: 'have_it', value: 'Other: Rent to rent' })).toBe('Other: Rent to rent');
    expect(displayValue(item('p_ownership_type'), { status: 'have_it', value: 'freehold' })).toBe('Freehold');
    expect(displayValue(item('p_dwelling_type'), { status: 'have_it', value: 'Converted barn' })).toBe('Converted barn');
    expect(displayValue(item('p_bedrooms'), { status: 'have_it', value: '3' })).toBe('3');
    expect(displayValue(item('p_bedrooms'), { status: 'have_it' })).toBe('');
  });

  function sample() {
    const d = emptyData();
    d.landlord.type = 'organisation';
    d.landlord.items.l_org_type = { status: 'have_it', value: 'Other: Community interest company' };
    const p = d.properties[0]!;
    p.items.p_dwelling_type = { status: 'have_it', value: 'Flat / maisonette' };
    p.items.p_bedrooms = { status: 'have_it', value: '2' };
    p.items.t_rent = { status: 'have_it', value: '1150' };
    p.items.t_licence = { status: 'have_it', value: 'Selective licence', note: 'SL/2026/0042', date: '2029-04-01' };
    p.items.t_rent_bills = { status: 'have_it', value: 'Partial (some included)', note: 'Water and broadband' };
    p.items.t_furnished = { status: 'have_it', value: 'Part-furnished' };
    return d;
  }

  it('exports the new values and notes to CSV', () => {
    const rows = buildCsvRows(sample());
    const col = (name: string) => {
      const i = rows[0]!.indexOf(name);
      expect(i, name).toBeGreaterThanOrEqual(0);
      return rows[1]![i];
    };
    const label = (id: string) => ITEM_BY_ID.get(id)!.label;
    expect(col(`${label('l_org_type')} - value`)).toBe('Other: Community interest company');
    expect(col(`${label('p_bedrooms')} - value`)).toBe('2');
    expect(col(`${label('t_rent')} - value`)).toBe('£1150 per month');
    expect(col(`${label('t_licence')} - value`)).toBe('Selective licence');
    expect(col(`${label('t_licence')} - licence number or note`)).toBe('SL/2026/0042');
    expect(col(`${label('t_licence')} - date`)).toBe('2029-04-01');
    expect(col(`${label('t_rent_bills')} - which bills?`)).toBe('Water and broadband');
    expect(col(`${label('t_epc')} - epc certificate number`)).toBe('');
  });

  it('prints the new values and notes in the pack', () => {
    const d = sample();
    const page = propertyPageHtml(d, d.properties[0]!, '2026-12-21', 0);
    for (const t of ['Flat / maisonette', '£1150 per month', 'Selective licence', 'Licence number or note: SL/2026/0042', 'Which bills?: Water and broadband', 'Part-furnished', 'Licence expiry date: 1 April 2029']) {
      expect(page).toContain(t);
    }
    expect(landlordPageHtml(d, '2026-12-21')).toContain('Other: Community interest company');
  });

  it('keeps values and notes through JSON backup and restore', () => {
    const d = sample();
    const restored = parseBackup(createBackup(d));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.data.properties[0]!.items.t_licence).toEqual(d.properties[0]!.items.t_licence);
    expect(restored.data.landlord.items.l_org_type!.value).toBe('Other: Community interest company');
  });

  it('loads older data with free text in now-structured fields unchanged', () => {
    const d = emptyData();
    d.properties[0]!.items.t_rent = { status: 'have_it', value: '£950 monthly' };
    d.properties[0]!.items.p_dwelling_type = { status: 'have_it', value: 'Converted barn' };
    const result = validateAppData(JSON.parse(JSON.stringify(d)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.properties[0]!.items.t_rent!.value).toBe('£950 monthly');
    expect(result.data.properties[0]!.items.p_dwelling_type!.value).toBe('Converted barn');
  });

  it('rejects a non-string note', () => {
    const d = emptyData() as unknown as { properties: { items: Record<string, unknown> }[] };
    d.properties[0]!.items.t_licence = { status: 'have_it', note: 42 };
    expect(validateAppData(d)).toMatchObject({ ok: false, error: expect.stringMatching(/invalid note/) });
  });
});
