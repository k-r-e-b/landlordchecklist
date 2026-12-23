/**
 * CSV export: one row per property, columns per checklist item (status, value, date, plus a note
 * column for items that have one). Values are human-readable ("Other: …", "£950 per month").
 * UTF-8 with BOM for Excel; fields escaped per RFC 4180; CRLF line endings.
 */
import {
  PROPERTY_ITEMS, STATUS_LABELS, displayLabel, displayValue, getItemState, noteHeading, landlordItemsFor, propertyCompleteness,
  type ChecklistItem,
} from './checklist.ts';
import { getRegionBySlug } from './regions.ts';
import { formatDate, todayIso } from './dates.ts';
import type { AppData } from './store.ts';

export const BOM = '\uFEFF';

/** Escape one field per RFC 4180, with a guard against spreadsheet formula injection. */
export function escapeCsvField(value: string): string {
  let v = value;
  // A leading =, +, -, @, tab or CR can make spreadsheets treat text as a formula.
  // Prefix with an apostrophe, except for plain numbers/phone numbers such as "+44 121..." or "-5".
  if (/^[=@\t\r]/.test(v) || /^[+-](?![\d\s().]*$)/.test(v)) v = `'${v}`;
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return BOM + rows.map((r) => r.map(escapeCsvField).join(',')).join('\r\n') + '\r\n';
}

export function buildCsvRows(data: AppData): string[][] {
  const items: ChecklistItem[] = [...landlordItemsFor(data.landlord.type), ...PROPERTY_ITEMS];
  const header = ['Property', 'Postcode', 'Region', 'Registration opens', 'Deadline', 'Completeness (%)', 'Ready to register'];
  for (const item of items) {
    const label = displayLabel(item);
    header.push(`${label} - status`, `${label} - value`, `${label} - date`);
    if (item.note) header.push(`${label} - ${noteHeading(item).toLowerCase()}`);
  }
  const rows: string[][] = [header];
  for (const p of data.properties) {
    const region = getRegionBySlug(p.regionSlug);
    const c = propertyCompleteness(data.landlord.type, data.landlord.items, p.items);
    const row = [
      p.nickname,
      p.postcode,
      region?.name ?? '',
      region ? formatDate(region.registration_opens) : '',
      region ? formatDate(region.deadline) : '',
      String(c.overall.percent),
      c.readyToRegister ? 'Yes' : 'No',
    ];
    for (const item of items) {
      const st = getItemState(item.scope === 'landlord' ? data.landlord.items : p.items, item);
      row.push(STATUS_LABELS[st.status], displayValue(item, st), st.date ?? '');
      if (item.note) row.push(st.note ?? '');
    }
    rows.push(row);
  }
  return rows;
}

export function exportCsv(data: AppData): string {
  return toCsv(buildCsvRows(data));
}

export function csvFilename(now: Date = new Date()): string {
  return `landlord-register-ready-properties-${todayIso(now)}.csv`;
}
