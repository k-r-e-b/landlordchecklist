/**
 * Checklist definitions built from data/prs-reference.json required_information.regulation_items,
 * plus completeness calculations.
 */
import { ref, type RegulationItem } from './reference.ts';

export type ItemStatus = 'not_started' | 'have_it' | 'na' | 'agent';
export const ITEM_STATUSES: readonly ItemStatus[] = ['not_started', 'have_it', 'na', 'agent'];
export const STATUS_LABELS: Record<ItemStatus, string> = {
  not_started: 'Not started',
  have_it: 'Have it',
  na: 'Not applicable',
  agent: 'Delegated to agent',
};

export type LandlordType = 'individual' | 'organisation';
export type SectionId = 'landlord' | 'property' | 'ownership' | 'tenancy' | 'safety';
export type Scope = 'landlord' | 'property';
export type Due = 'at_entry' | 'within_28_days';
export type DateRole = 'gas_issue' | 'electrical' | 'epc_expiry' | 'licence_expiry' | 'tenancy_start';

export interface ChecklistItem {
  id: string;
  /** Regulation wording (SI 2026/1246). */
  label: string;
  /** GOV.UK wording, when the data provides it. Shown to users in preference to `label`. */
  govukWording?: string;
  ref: string;
  section: SectionId;
  scope: Scope;
  due: Due;
  appliesTo: 'individual' | 'organisation' | 'representative' | 'any';
  conditional: boolean;
  sensitive: boolean;
  agentCanProvide: boolean;
  help: string;
  date?: { role: DateRole; label: string };
  /** How the item's value is entered (dropdown, number or free text). */
  input: InputSpec;
  /** Optional short note stored separately from the value (e.g. a licence number). */
  note?: NoteSpec;
}

// ---------- input metadata ----------

export const OTHER = 'Other';

export type InputSpec =
  | { kind: 'text'; label?: string }
  | { kind: 'select'; label: string; options: readonly string[] }
  | { kind: 'number'; label: string; money?: boolean };

export interface NoteSpec {
  label: string;
}

/** Fixed-choice and numeric fields. Anything not listed here is free text. */
export const INPUTS: Readonly<Record<string, InputSpec>> = {
  l_org_type: { kind: 'select', label: 'Type of organisation', options: ['Limited company', 'LLP', 'Partnership', 'Charity', 'Trust', OTHER] },
  l_rep_capacity: { kind: 'select', label: 'Capacity', options: ['Power of attorney', 'Personal representative', 'Deputy', 'Receiver', OTHER] },
  p_ownership_type: { kind: 'select', label: 'Ownership type', options: ['Freehold', 'Leasehold', 'Shared ownership', OTHER] },
  p_dwelling_type: { kind: 'select', label: 'Dwelling type', options: ['Detached', 'Semi-detached', 'Terraced', 'Flat / maisonette', 'Bungalow', 'HMO / bedsit', OTHER] },
  p_let: { kind: 'select', label: 'Currently let?', options: ['Yes — currently let', 'No — unoccupied'] },
  t_licence: { kind: 'select', label: 'Licence', options: ['None required', 'Mandatory HMO', 'Additional HMO', 'Selective licence'] },
  t_epc: { kind: 'select', label: 'EPC rating', options: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Exempt / not required'] },
  t_mees: {
    kind: 'select',
    label: 'Exemption',
    options: ['Not needed (EPC E+)', 'All improvements made', 'High cost', 'Wall insulation', 'Third-party consent', 'Devaluation', 'New landlord (6 months)'],
  },
  t_rent_bills: { kind: 'select', label: 'Bills included?', options: ['No (excluded)', 'Yes (all included)', 'Partial (some included)'] },
  t_furnished: { kind: 'select', label: 'Furnishing', options: ['Unfurnished', 'Part-furnished', 'Furnished'] },
  p_bedrooms: { kind: 'number', label: 'Number of bedrooms' },
  t_occupants: { kind: 'number', label: 'Number of occupants' },
  t_households: { kind: 'number', label: 'Number of households' },
  t_rent: { kind: 'number', label: 'Rent', money: true },
  // Date items: the date has its own picker, so the text box is just a note.
  t_gas_issue: { kind: 'text', label: 'Note (optional)' },
  t_eicr_date: { kind: 'text', label: 'Note (optional)' },
  t_tenancy_start: { kind: 'text', label: 'Note (optional)' },
};

/** Separate optional notes, kept apart from the dropdown choice. */
export const NOTES: Readonly<Record<string, NoteSpec>> = {
  t_licence: { label: 'Licence number or note (optional)' },
  t_rent_bills: { label: 'Which bills? (optional)' },
  t_epc: { label: 'EPC certificate number (optional)' },
};

export function hasOther(spec: InputSpec): boolean {
  return spec.kind === 'select' && spec.options.includes(OTHER);
}

export interface SelectReading {
  /** The option to show as selected: a preset, "Other", the legacy text itself, or '' for none. */
  choice: string;
  /** Text for the "Specify other" box. */
  detail: string;
  /** True when the stored value is free text from before dropdowns existed (not a preset). */
  legacy: boolean;
}

const OTHER_RE = /^other:\s?([\s\S]*)$/i;

/** Interpret a stored value against a dropdown's options, without changing it. */
export function readSelectValue(spec: Extract<InputSpec, { kind: 'select' }>, value: string | undefined): SelectReading {
  const v = value ?? '';
  if (v.trim() === '') return { choice: '', detail: '', legacy: false };
  const preset = spec.options.find((o) => o.toLowerCase() === v.trim().toLowerCase());
  if (preset) return { choice: preset, detail: '', legacy: false };
  if (hasOther(spec)) {
    const m = OTHER_RE.exec(v);
    if (m) return { choice: OTHER, detail: m[1] ?? '', legacy: false };
    // Older free text: show it as "Other" with the saved text in the box.
    return { choice: OTHER, detail: v, legacy: true };
  }
  // No "Other" option: keep the saved text as its own option.
  return { choice: v, detail: '', legacy: true };
}

/** Stored value for "Other" plus optional detail: "Other" or "Other: <detail>". */
export function composeOther(detail: string): string {
  return detail.trim() === '' ? OTHER : `${OTHER}: ${detail}`;
}

/** Whether a stored value is a plain number the number box can show (whole numbers; pence allowed for money). */
export function isPlainNumber(spec: Extract<InputSpec, { kind: 'number' }>, value: string | undefined): boolean {
  const v = (value ?? '').trim();
  return spec.money ? /^\d+(\.\d{1,2})?$/.test(v) : /^\d+$/.test(v);
}

/** Human-readable value for exports and the printed pack. Legacy text is shown as saved. */
export function displayValue(item: ChecklistItem, st: ItemState): string {
  const v = st.value ?? '';
  if (v.trim() === '') return '';
  const spec = item.input;
  if (spec.kind === 'number' && spec.money && isPlainNumber(spec, v)) return `£${v.trim()} per month`;
  if (spec.kind === 'select') {
    const r = readSelectValue(spec, v);
    if (!r.legacy && r.choice !== OTHER) return r.choice;
  }
  return v;
}

/** The note's label without "(optional)", for exports and the pack. */
export function noteHeading(item: ChecklistItem): string {
  return item.note ? item.note.label.replace(' (optional)', '') : 'Note';
}

export interface Section {
  id: SectionId;
  title: string;
  scope: Scope;
  due: Due;
}

export const SECTIONS: readonly Section[] = [
  { id: 'landlord', title: 'Your details', scope: 'landlord', due: 'at_entry' },
  { id: 'property', title: 'Property details', scope: 'property', due: 'at_entry' },
  { id: 'ownership', title: 'Ownership and management', scope: 'property', due: 'at_entry' },
  { id: 'tenancy', title: 'Tenancy and occupancy', scope: 'property', due: 'within_28_days' },
  { id: 'safety', title: 'Safety and certificates', scope: 'property', due: 'within_28_days' },
];

/** Section placement and display order for dwelling items (follows GOV.UK's grouping and order). */
const PROPERTY_LAYOUT: Record<string, SectionId> = {
  p_address: 'property',
  p_landlord_correspondence: 'property',
  p_dwelling_type: 'property',
  p_bedrooms: 'property',
  p_let: 'property',
  p_ownership_type: 'ownership',
  p_freeholder_superior_manager: 'ownership',
  t_occupants: 'tenancy',
  t_households: 'tenancy',
  t_rent: 'tenancy',
  t_rent_bills: 'tenancy',
  t_furnished: 'tenancy',
  t_licence: 'tenancy',
  t_gas_copy: 'safety',
  t_gas_issue: 'safety',
  t_eicr_copy: 'safety',
  t_eicr_date: 'safety',
  t_epc: 'safety',
  t_tenancy_start: 'safety',
  t_mees: 'safety',
};

/** Short, practical help text. Facts (dates, fees, rules) stay in the reference data. */
const HELP: Record<string, string> = {
  l_ind_name: 'Your full name as it appears on your ID.',
  l_ind_dob: 'Your date of birth, as shown on your ID.',
  l_ind_address: 'Your home address (where you live), not the rental property.',
  l_ind_phone: 'A number the database operator or council can reach you on.',
  l_ind_email: 'An email address you check regularly.',
  l_org_name: 'The registered or trading name of the organisation.',
  l_org_type: 'The legal form of the organisation. Choose Other if it is not listed.',
  l_org_address: 'A physical address. A PO Box is not accepted.',
  l_org_phone: 'The organisation\'s main telephone number.',
  l_org_email: 'The organisation\'s main email address.',
  l_org_entrant: 'The person making the entry (often you).',
  l_org_contact: 'The person the database should contact about this registration.',
  l_org_ch: 'Only if the organisation is registered at Companies House.',
  l_org_charity: 'Only if the organisation is a registered charity.',
  l_org_officers: 'Only if there is no Companies House number.',
  l_org_lead_trustee: 'Only if the landlord is a trust.',
  l_rep_capacity: 'Only if you are registering on someone else\'s behalf, for example under a power of attorney.',
  l_rep_details: 'Only if you are registering in a representative capacity.',
  l_rep_evidence: 'Only if you are registering in a representative capacity. Keep the certified or sealed copy ready.',
  p_address: 'The full address of the rental property, including the postcode.',
  p_landlord_correspondence: 'Where post about this property should go. It must be in England or Wales and not a PO Box.',
  p_ownership_type: 'How you hold the property. If you do not own it (for example rent to rent), choose Other and say so.',
  p_dwelling_type: 'The type of building. Choose Other if none fits.',
  p_bedrooms: 'Count the bedrooms in the property.',
  p_let: 'Whether the property is currently let to tenants.',
  p_freeholder_superior_manager: 'Names and emails of anyone above you in the ownership chain, any joint landlord and any property manager. Mark "Not applicable" if there are none.',
  t_occupants: 'How many people live in the property.',
  t_households: 'How many separate households live in the property.',
  t_licence: 'Which licence the property needs, if any. Add the licence number if you have it.',
  t_gas_copy: 'Only if the property has a gas supply. Set the status once you know it applies.',
  t_gas_issue: 'Only if the property has a gas supply. Enter the issue date shown on the record.',
  t_eicr_copy: 'The Electrical Installation Condition Report, or the Electrical Installation Certificate for a new installation.',
  t_eicr_date: 'For an EICR enter its expiry date; for an EIC enter its issue date.',
  t_epc: 'The current EPC rating. Your EPC number is useful if your details cannot be found on the EPC register.',
  t_tenancy_start: 'Only needed if the most recent EPC is no longer valid.',
  t_mees: 'Only if the EPC rating is below the minimum standard: choose the registered exemption type.',
  t_rent: 'The rent in pounds per month.',
  t_rent_bills: 'Whether any utilities are included in the rent. List which ones in the note.',
  t_furnished: 'How the property is let.',
};

const DATES: Record<string, { role: DateRole; label: string }> = {
  t_gas_issue: { role: 'gas_issue', label: 'Issue date' },
  t_eicr_date: { role: 'electrical', label: 'Date' },
  t_epc: { role: 'epc_expiry', label: 'EPC expiry date (optional)' },
  t_licence: { role: 'licence_expiry', label: 'Licence expiry date (optional)' },
  t_tenancy_start: { role: 'tenancy_start', label: 'Tenancy start date' },
};

function build(raw: RegulationItem, section: SectionId, scope: Scope, due: Due): ChecklistItem {
  const appliesTo =
    raw.applies_to === 'individual' || raw.applies_to === 'organisation' || raw.applies_to === 'representative'
      ? raw.applies_to
      : 'any';
  const item: ChecklistItem = {
    id: raw.id,
    label: raw.label,
    ref: raw.ref,
    section,
    scope,
    due,
    appliesTo,
    conditional: raw.conditional === true,
    sensitive: raw.sensitive === true,
    agentCanProvide: raw.agent_can_provide === true,
    help: HELP[raw.id] ?? '',
    input: INPUTS[raw.id] ?? { kind: 'text' },
  };
  const note = NOTES[raw.id];
  if (note) item.note = note;
  if (raw.govuk_wording) item.govukWording = raw.govuk_wording;
  const date = DATES[raw.id];
  if (date) item.date = date;
  return item;
}

const regItems = ref.required_information.regulation_items;

export const LANDLORD_ITEMS: readonly ChecklistItem[] = regItems.landlord_schedule_2.map((r) =>
  build(r, 'landlord', 'landlord', 'at_entry'),
);

const propertyRaw: { raw: RegulationItem; due: Due }[] = [
  ...regItems.dwelling_schedule_3_part_1.map((raw) => ({ raw, due: 'at_entry' as const })),
  ...regItems.dwelling_schedule_3_part_2.map((raw) => ({ raw, due: 'within_28_days' as const })),
];
const layoutOrder = Object.keys(PROPERTY_LAYOUT);

export const PROPERTY_ITEMS: readonly ChecklistItem[] = propertyRaw
  .map(({ raw, due }) => {
    const section = PROPERTY_LAYOUT[raw.id];
    if (!section) throw new Error(`No checklist section for regulation item ${raw.id}`);
    return build(raw, section, 'property', due);
  })
  .sort((a, b) => layoutOrder.indexOf(a.id) - layoutOrder.indexOf(b.id));

export const ALL_ITEMS: readonly ChecklistItem[] = [...LANDLORD_ITEMS, ...PROPERTY_ITEMS];
export const ITEM_BY_ID: ReadonlyMap<string, ChecklistItem> = new Map(ALL_ITEMS.map((i) => [i.id, i]));

/** Text shown to users as the item's main label: GOV.UK wording if available (sentence case). */
export function displayLabel(item: ChecklistItem): string {
  return sentenceCase(item.govukWording ?? item.label);
}

export function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Landlord items visible for a landlord type (representative items apply to both). */
export function landlordItemsFor(type: LandlordType | null): ChecklistItem[] {
  const t = type ?? 'individual';
  return LANDLORD_ITEMS.filter((i) => i.appliesTo === t || i.appliesTo === 'representative' || i.appliesTo === 'any');
}

export function itemsInSection(section: SectionId, type: LandlordType | null): ChecklistItem[] {
  if (section === 'landlord') return landlordItemsFor(type);
  return PROPERTY_ITEMS.filter((i) => i.section === section);
}

// ---------- item state & completeness ----------

export interface ItemState {
  status: ItemStatus;
  value?: string;
  date?: string;
  /** Optional note kept apart from the value (licence number, which bills, EPC number). */
  note?: string;
  /** For the electrical item: whether the date is an EICR expiry or an EIC issue date. */
  dateKind?: 'eicr_expiry' | 'eic_issue';
}

export type ItemStates = Record<string, ItemState>;

export function defaultStatus(item: ChecklistItem): ItemStatus {
  return item.conditional ? 'na' : 'not_started';
}

export function getItemState(states: ItemStates, item: ChecklistItem): ItemState {
  return states[item.id] ?? { status: defaultStatus(item) };
}

/** Statuses a user can pick for an item. "Delegated to agent" only where GOV.UK says an agent can provide it. */
export function allowedStatuses(item: ChecklistItem): ItemStatus[] {
  return ITEM_STATUSES.filter((s) => s !== 'agent' || item.agentCanProvide);
}

export function isDone(status: ItemStatus): boolean {
  return status === 'have_it' || status === 'agent';
}

export interface Completeness {
  done: number;
  applicable: number;
  /** Whole percentage (rounded down so 100% only shows when everything is done). */
  percent: number;
}

export function completenessOf(items: readonly ChecklistItem[], states: ItemStates): Completeness {
  let done = 0;
  let applicable = 0;
  for (const item of items) {
    const { status } = getItemState(states, item);
    if (status === 'na') continue;
    applicable++;
    if (isDone(status)) done++;
  }
  return toCompleteness(done, applicable);
}

function toCompleteness(done: number, applicable: number): Completeness {
  return { done, applicable, percent: applicable === 0 ? 100 : Math.floor((done / applicable) * 100) };
}

function sum(parts: Completeness[]): Completeness {
  return toCompleteness(
    parts.reduce((n, p) => n + p.done, 0),
    parts.reduce((n, p) => n + p.applicable, 0),
  );
}

export interface PropertyCompleteness {
  overall: Completeness;
  sections: Record<SectionId, Completeness>;
  atEntry: Completeness;
  within28: Completeness;
  /** All applicable "at entry" items (landlord + property Part 1) are done. */
  readyToRegister: boolean;
}

export function propertyCompleteness(
  landlordType: LandlordType | null,
  landlordStates: ItemStates,
  propertyStates: ItemStates,
): PropertyCompleteness {
  const sections = {} as Record<SectionId, Completeness>;
  for (const s of SECTIONS) {
    sections[s.id] = completenessOf(
      itemsInSection(s.id, landlordType),
      s.scope === 'landlord' ? landlordStates : propertyStates,
    );
  }
  // Every item's `due` matches its section's (checked in tests), so the due totals are section sums.
  const dueTotal = (due: Due) => sum(SECTIONS.filter((s) => s.due === due).map((s) => sections[s.id]));
  const atEntry = dueTotal('at_entry');
  const within28 = dueTotal('within_28_days');
  return {
    overall: sum([atEntry, within28]),
    sections,
    atEntry,
    within28,
    readyToRegister: atEntry.done === atEntry.applicable,
  };
}
