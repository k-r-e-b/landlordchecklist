/**
 * App data model, localStorage persistence (prefix "lrr_") and JSON backup/restore.
 * Nothing here talks to the network.
 */
import { ITEM_BY_ID, ITEM_STATUSES, type ItemState, type ItemStates, type LandlordType } from './checklist.ts';
import { getRegionBySlug } from './regions.ts';
import { isIsoDate, todayIso } from './dates.ts';

export const SCHEMA_VERSION = 1;
export const STORAGE_PREFIX = 'lrr_';
export const DATA_KEY = `${STORAGE_PREFIX}data`;
export const BACKUP_APP_ID = 'landlord-register-ready';

export interface Property {
  id: string;
  nickname: string;
  postcode: string;
  regionSlug: string | null;
  items: ItemStates;
  createdAt: string;
}

export interface AppData {
  schemaVersion: number;
  landlord: { type: LandlordType | null; items: ItemStates };
  properties: Property[];
  activePropertyId: string;
  updatedAt: string;
}

export const STORAGE_BLOCKED_WARNING = 'Your browser is blocking local storage, so changes will not be saved.';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function newProperty(nickname: string, regionSlug: string | null = null): Property {
  return { id: newId(), nickname, postcode: '', regionSlug, items: {}, createdAt: new Date().toISOString() };
}

/** Display name for a property, falling back to its position ("Property 2"). */
export function propertyName(p: Property, index: number): string {
  return p.nickname || `Property ${index + 1}`;
}

export function emptyData(): AppData {
  const first = newProperty('Property 1');
  return {
    schemaVersion: SCHEMA_VERSION,
    landlord: { type: null, items: {} },
    properties: [first],
    activePropertyId: first.id,
    updatedAt: new Date().toISOString(),
  };
}

// ---------- validation ----------

export type ValidationResult = { ok: true; data: AppData } | { ok: false; error: string };

const MAX_TEXT = 5000;
const MAX_PROPERTIES = 500;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateItems(raw: unknown, where: string): { ok: true; items: ItemStates } | { ok: false; error: string } {
  if (raw === undefined) return { ok: true, items: {} };
  if (!isRecord(raw)) return { ok: false, error: `${where}: checklist items must be an object.` };
  const items: ItemStates = {};
  for (const [id, value] of Object.entries(raw)) {
    // Unknown item ids (e.g. from a future version) are ignored rather than rejected.
    if (!ITEM_BY_ID.has(id)) continue;
    if (!isRecord(value)) return { ok: false, error: `${where}: item "${id}" is not valid.` };
    const status = value.status;
    if (typeof status !== 'string' || !(ITEM_STATUSES as readonly string[]).includes(status)) {
      return { ok: false, error: `${where}: item "${id}" has an unknown status.` };
    }
    const state: ItemState = { status: status as ItemState['status'] };
    if (value.value !== undefined) {
      if (typeof value.value !== 'string' || value.value.length > MAX_TEXT) {
        return { ok: false, error: `${where}: item "${id}" has an invalid value.` };
      }
      state.value = value.value;
    }
    if (value.note !== undefined) {
      if (typeof value.note !== 'string' || value.note.length > MAX_TEXT) {
        return { ok: false, error: `${where}: item "${id}" has an invalid note.` };
      }
      if (value.note !== '') state.note = value.note;
    }
    if (value.date !== undefined && value.date !== '') {
      if (!isIsoDate(value.date)) return { ok: false, error: `${where}: item "${id}" has an invalid date.` };
      state.date = value.date;
    }
    if (value.dateKind !== undefined) {
      if (value.dateKind !== 'eicr_expiry' && value.dateKind !== 'eic_issue') {
        return { ok: false, error: `${where}: item "${id}" has an invalid date type.` };
      }
      state.dateKind = value.dateKind;
    }
    items[id] = state;
  }
  return { ok: true, items };
}

/** Validate raw (parsed) app data. Applies migrations for older schema versions. */
export function validateAppData(raw: unknown): ValidationResult {
  if (!isRecord(raw)) return { ok: false, error: 'The data is not in the expected format.' };
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'The data has no valid schema version.' };
  }
  if (version > SCHEMA_VERSION) {
    return { ok: false, error: 'This backup was made by a newer version of the app. Please update and try again.' };
  }
  const migrated = migrate(raw, version);

  const landlord = migrated.landlord;
  if (!isRecord(landlord)) return { ok: false, error: 'Landlord details are missing.' };
  const type = landlord.type;
  if (type !== null && type !== undefined && type !== 'individual' && type !== 'organisation') {
    return { ok: false, error: 'Landlord type is not valid.' };
  }
  const landlordItems = validateItems(landlord.items, 'Landlord details');
  if (!landlordItems.ok) return landlordItems;

  const rawProps = migrated.properties;
  if (!Array.isArray(rawProps) || rawProps.length === 0) return { ok: false, error: 'No properties were found.' };
  if (rawProps.length > MAX_PROPERTIES) return { ok: false, error: 'Too many properties in this file.' };
  const properties: Property[] = [];
  const seen = new Set<string>();
  for (const [i, p] of rawProps.entries()) {
    const where = `Property ${i + 1}`;
    if (!isRecord(p)) return { ok: false, error: `${where} is not valid.` };
    if (typeof p.id !== 'string' || !p.id || p.id.length > 100) return { ok: false, error: `${where} has no valid id.` };
    if (seen.has(p.id)) return { ok: false, error: `${where} has a duplicate id.` };
    seen.add(p.id);
    if (typeof p.nickname !== 'string' || p.nickname.length > 200) return { ok: false, error: `${where} has an invalid name.` };
    const postcode = p.postcode ?? '';
    if (typeof postcode !== 'string' || postcode.length > 20) return { ok: false, error: `${where} has an invalid postcode.` };
    const regionSlug = p.regionSlug ?? null;
    if (regionSlug !== null && (typeof regionSlug !== 'string' || !getRegionBySlug(regionSlug))) {
      return { ok: false, error: `${where} has an unknown region.` };
    }
    const items = validateItems(p.items, where);
    if (!items.ok) return items;
    properties.push({
      id: p.id,
      nickname: p.nickname,
      postcode,
      regionSlug,
      items: items.items,
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
    });
  }

  const active = typeof migrated.activePropertyId === 'string' && seen.has(migrated.activePropertyId)
    ? migrated.activePropertyId
    : properties[0]!.id;

  return {
    ok: true,
    data: {
      schemaVersion: SCHEMA_VERSION,
      landlord: { type: (type ?? null) as LandlordType | null, items: landlordItems.items },
      properties,
      activePropertyId: active,
      updatedAt: typeof migrated.updatedAt === 'string' ? migrated.updatedAt : new Date().toISOString(),
    },
  };
}

/** Schema migrations. Version 1 is current; future versions add steps here. */
function migrate(raw: Record<string, unknown>, _from: number): Record<string, unknown> {
  return raw;
}

// ---------- persistence ----------

export function memoryStorage(): StorageLike {
  const mem = new Map<string, string>();
  return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
}

/**
 * The browser's localStorage if it works (reading the property, writing and removing a probe key),
 * otherwise an in-memory store plus a warning so the app keeps working for this visit.
 */
export function resolveStorage(getStorage: () => StorageLike): { storage: StorageLike; warning?: string } {
  try {
    const storage = getStorage();
    const probe = `${STORAGE_PREFIX}probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return { storage };
  } catch {
    return { storage: memoryStorage(), warning: STORAGE_BLOCKED_WARNING };
  }
}

export function loadData(storage: StorageLike): { data: AppData; warning?: string } {
  let text: string | null = null;
  try {
    text = storage.getItem(DATA_KEY);
  } catch {
    return { data: emptyData(), warning: STORAGE_BLOCKED_WARNING };
  }
  if (!text) return { data: emptyData() };
  // Keep the unreadable copy so nothing is lost.
  const keepCopy = (t: string) => storage.setItem(`${STORAGE_PREFIX}data_unreadable_${Date.now()}`, t);
  try {
    const result = validateAppData(JSON.parse(text));
    if (result.ok) return { data: result.data };
    keepCopy(text);
    return { data: emptyData(), warning: `Saved data could not be read (${result.error}) A copy has been kept.` };
  } catch {
    keepCopy(text);
    return { data: emptyData(), warning: 'Saved data could not be read. A copy has been kept.' };
  }
}

export function saveData(storage: StorageLike, data: AppData): boolean {
  try {
    data.updatedAt = new Date().toISOString();
    storage.setItem(DATA_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

// ---------- backup / restore ----------

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: AppData;
}

export function createBackup(data: AppData, now: Date = new Date()): string {
  const backup: BackupFile = { app: BACKUP_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data };
  return JSON.stringify(backup, null, 2);
}

export function backupFilename(now: Date = new Date()): string {
  return `landlord-register-ready-backup-${todayIso(now)}.json`;
}

/** Parse and validate a backup file's text. Never touches storage. */
export function parseBackup(text: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON, so it cannot be a backup from this app.' };
  }
  if (!isRecord(parsed) || parsed.app !== BACKUP_APP_ID) {
    return { ok: false, error: 'This file is not a Landlord Register-Ready backup.' };
  }
  if (typeof parsed.schemaVersion !== 'number') return { ok: false, error: 'The backup has no schema version.' };
  const result = validateAppData(parsed.data);
  if (!result.ok) return { ok: false, error: `The backup could not be restored: ${result.error}` };
  return result;
}
