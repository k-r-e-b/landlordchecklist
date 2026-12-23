import { describe, expect, it } from 'vitest';
import { BOM, buildCsvRows, escapeCsvField, exportCsv, toCsv } from '../src/lib/csv.ts';
import { PROPERTY_ITEMS, landlordItemsFor } from '../src/lib/checklist.ts';
import { emptyData, newProperty } from '../src/lib/store.ts';

/** Minimal RFC 4180 parser used to check the output round-trips. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; }
    else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

describe('escapeCsvField (RFC 4180)', () => {
  it('leaves simple values alone', () => {
    expect(escapeCsvField('Flat 2')).toBe('Flat 2');
  });
  it('quotes commas, quotes and line breaks', () => {
    expect(escapeCsvField('1 High St, Leeds')).toBe('"1 High St, Leeds"');
    expect(escapeCsvField('The "Old" Mill')).toBe('"The ""Old"" Mill"');
    expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvField('line1\r\nline2')).toBe('"line1\r\nline2"');
  });
  it('neutralises spreadsheet formulas but keeps phone numbers and negative numbers', () => {
    expect(escapeCsvField('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(escapeCsvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvField('+cmd')).toBe("'+cmd");
    expect(escapeCsvField('+44 121 496 0000')).toBe('+44 121 496 0000');
    expect(escapeCsvField('-5')).toBe('-5');
  });
});

describe('toCsv / exportCsv', () => {
  it('starts with a UTF-8 BOM and uses CRLF line endings', () => {
    const csv = toCsv([['a', 'b'], ['c', 'd']]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toBe('\uFEFFa,b\r\nc,d\r\n');
  });

  it('has one row per property and status/value/date columns per checklist item', () => {
    const data = emptyData();
    data.landlord.type = 'individual';
    data.properties.push(newProperty('Second'));
    const rows = buildCsvRows(data);
    expect(rows).toHaveLength(1 + 2);
    const itemCount = landlordItemsFor('individual').length + PROPERTY_ITEMS.length;
    const noteCount = PROPERTY_ITEMS.filter((i) => i.note).length;
    expect(rows[0]).toHaveLength(7 + itemCount * 3 + noteCount);
    expect(rows[0]!.slice(0, 7)).toEqual(['Property', 'Postcode', 'Region', 'Registration opens', 'Deadline', 'Completeness (%)', 'Ready to register']);
    expect(rows[0]).toContain('Address of dwelling - status');
    expect(rows[0]).toContain('Address of dwelling - value');
    expect(rows[0]).toContain('Address of dwelling - date');
    for (const r of rows) expect(r).toHaveLength(rows[0]!.length);
  });

  it('round-trips awkward values (commas, quotes, line breaks, non-ASCII) through a CSV parser', () => {
    const data = emptyData();
    const p = data.properties[0]!;
    p.nickname = 'Flat 1, "Rose" Court';
    p.postcode = 'B1 1BB';
    p.regionSlug = 'west-midlands';
    p.items.p_address = { status: 'have_it', value: '1 Rose Court,\nBirmingham — B1 1BB' };
    p.items.t_gas_issue = { status: 'have_it', date: '2026-05-01' };
    p.items.t_rent = { status: 'agent', value: '£950 per month' };
    const csv = exportCsv(data);
    const parsed = parseCsv(csv.slice(1));
    const header = parsed[0]!;
    const row = parsed[1]!;
    const col = (name: string) => row[header.indexOf(name)];
    expect(col('Property')).toBe('Flat 1, "Rose" Court');
    expect(col('Region')).toBe('West Midlands');
    expect(col('Deadline')).toBe('14 March 2027');
    expect(col('Address of dwelling - status')).toBe('Have it');
    expect(col('Address of dwelling - value')).toBe('1 Rose Court,\nBirmingham — B1 1BB');
    expect(col('Gas safety record issue date (only if the dwelling has a gas supply) - date')).toBe('2026-05-01');
    expect(col('Rent charged and how often it is paid - status')).toBe('Delegated to agent');
    expect(col('Rent charged and how often it is paid - value')).toBe('£950 per month');
    expect(col('Number of bedrooms - status')).toBe('Not started');
    expect(col('If the EPC rating is below the minimum: whether there is a registered MEES exemption, and its type - status')).toBe('Not applicable');
  });
});
