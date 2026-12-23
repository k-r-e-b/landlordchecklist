import { describe, expect, it } from 'vitest';
import { ref } from '../src/lib/reference.ts';
import {
  ALL_ITEMS, ITEM_BY_ID, LANDLORD_ITEMS, PROPERTY_ITEMS, SECTIONS, allowedStatuses, completenessOf, defaultStatus,
  displayLabel, getItemState, itemsInSection, landlordItemsFor, propertyCompleteness, type ItemStates,
} from '../src/lib/checklist.ts';

const counts = ref.required_information.regulation_items.counts;

function mark(ids: string[], status: 'have_it' | 'agent' | 'na' | 'not_started'): ItemStates {
  return Object.fromEntries(ids.map((id) => [id, { status }]));
}

describe('checklist definitions', () => {
  it('has 39 checklist rows built from the regulation items (19 + 7 + 13)', () => {
    expect(LANDLORD_ITEMS).toHaveLength(counts.checklist_rows.landlord);
    expect(PROPERTY_ITEMS.filter((i) => i.due === 'at_entry')).toHaveLength(counts.checklist_rows.dwelling_part_1);
    expect(PROPERTY_ITEMS.filter((i) => i.due === 'within_28_days')).toHaveLength(counts.checklist_rows.dwelling_part_2);
    expect(ALL_ITEMS).toHaveLength(counts.checklist_rows.total);
    expect(new Set(ALL_ITEMS.map((i) => i.id)).size).toBe(39);
  });

  it('places every property item in one of the GOV.UK-style sections', () => {
    expect(SECTIONS.map((s) => s.title)).toEqual([
      'Your details', 'Property details', 'Ownership and management', 'Tenancy and occupancy', 'Safety and certificates',
    ]);
    const total = SECTIONS.filter((s) => s.id !== 'landlord').reduce((n, s) => n + itemsInSection(s.id, null).length, 0);
    expect(total).toBe(PROPERTY_ITEMS.length);
  });

  it('labels Part 2 (tenancy and safety) items as "within 28 days"', () => {
    for (const i of PROPERTY_ITEMS) {
      expect(i.due).toBe(i.id.startsWith('t_') ? 'within_28_days' : 'at_entry');
    }
  });

  it('gives every item the same "due" as its section (completeness totals rely on this)', () => {
    for (const i of ALL_ITEMS) {
      expect(i.due).toBe(SECTIONS.find((s) => s.id === i.section)!.due);
    }
  });

  it('shows GOV.UK wording where it exists', () => {
    expect(displayLabel(ITEM_BY_ID.get('p_let')!)).toBe('If the property is occupied');
    expect(displayLabel(ITEM_BY_ID.get('p_address')!)).toBe('Address of dwelling');
  });

  it('hides the other landlord set: individual vs organisation', () => {
    const ind = landlordItemsFor('individual').map((i) => i.id);
    const org = landlordItemsFor('organisation').map((i) => i.id);
    expect(ind).toHaveLength(5 + 3);
    expect(org).toHaveLength(11 + 3);
    expect(ind.some((id) => id.startsWith('l_org_'))).toBe(false);
    expect(org.some((id) => id.startsWith('l_ind_'))).toBe(false);
    expect(ind).toContain('l_rep_capacity');
    expect(org).toContain('l_rep_capacity');
    expect(landlordItemsFor(null).map((i) => i.id)).toEqual(ind);
  });

  it('conditional items default to Not applicable; others to Not started', () => {
    expect(defaultStatus(ITEM_BY_ID.get('t_gas_copy')!)).toBe('na');
    expect(defaultStatus(ITEM_BY_ID.get('l_org_ch')!)).toBe('na');
    expect(defaultStatus(ITEM_BY_ID.get('p_address')!)).toBe('not_started');
    expect(getItemState({}, ITEM_BY_ID.get('t_mees')!).status).toBe('na');
  });

  it('only offers "Delegated to agent" where an agent can provide the item', () => {
    expect(allowedStatuses(ITEM_BY_ID.get('t_rent')!)).toContain('agent');
    expect(allowedStatuses(ITEM_BY_ID.get('p_address')!)).not.toContain('agent');
    expect(allowedStatuses(ITEM_BY_ID.get('t_mees')!)).not.toContain('agent');
  });

  it('flags sensitive items (date of birth, home address)', () => {
    expect(ALL_ITEMS.filter((i) => i.sensitive).map((i) => i.id)).toEqual(['l_ind_dob', 'l_ind_address']);
  });
});

describe('completeness', () => {
  const ind = landlordItemsFor('individual');
  const atEntryProperty = PROPERTY_ITEMS.filter((i) => i.due === 'at_entry').map((i) => i.id);
  const part2NonConditional = PROPERTY_ITEMS.filter((i) => i.due === 'within_28_days' && !i.conditional).map((i) => i.id);

  it('starts at 0% and excludes conditional N/A items from the total', () => {
    const c = propertyCompleteness('individual', {}, {});
    // individual: 5 applicable (3 rep items are conditional N/A); property: 7 + 9 non-conditional Part 2 rows
    expect(c.atEntry).toEqual({ done: 0, applicable: 5 + 7, percent: 0 });
    expect(c.within28.applicable).toBe(part2NonConditional.length);
    expect(c.within28.applicable).toBe(9);
    expect(c.overall.applicable).toBe(21);
    expect(c.overall.percent).toBe(0);
    expect(c.readyToRegister).toBe(false);
  });

  it('counts "Have it" and "Delegated to agent" as done, and ignores N/A', () => {
    const states: ItemStates = { ...mark(['t_rent'], 'have_it'), ...mark(['t_rent_bills'], 'agent'), ...mark(['t_furnished'], 'na') };
    const c = completenessOf(itemsInSection('tenancy', null), states);
    expect(c).toEqual({ done: 2, applicable: 5, percent: 40 });
  });

  it('marking a conditional item as applicable adds it to the total', () => {
    const before = completenessOf(itemsInSection('safety', null), {});
    const after = completenessOf(itemsInSection('safety', null), mark(['t_gas_copy'], 'not_started'));
    expect(after.applicable).toBe(before.applicable + 1);
  });

  it('is "Ready to register" when all at-entry items are done, even with Part 2 outstanding', () => {
    const c = propertyCompleteness('individual', mark(ind.filter((i) => !i.conditional).map((i) => i.id), 'have_it'), mark(atEntryProperty, 'have_it'));
    expect(c.readyToRegister).toBe(true);
    expect(c.atEntry.percent).toBe(100);
    expect(c.within28.percent).toBe(0);
    expect(c.overall.percent).toBe(Math.floor((12 / 21) * 100));
  });

  it('reaches 100% overall when everything applicable is done', () => {
    const c = propertyCompleteness(
      'individual',
      mark(ind.filter((i) => !i.conditional).map((i) => i.id), 'have_it'),
      { ...mark(atEntryProperty, 'have_it'), ...mark(part2NonConditional, 'agent') },
    );
    expect(c.overall).toEqual({ done: 21, applicable: 21, percent: 100 });
    for (const s of SECTIONS) expect(c.sections[s.id].percent).toBe(100);
  });

  it('rounds the percentage down so 100% only means complete', () => {
    const items = itemsInSection('property', null);
    const states = mark(items.slice(0, items.length - 1).map((i) => i.id), 'have_it');
    expect(completenessOf(items, states).percent).toBe(80);
    const big = PROPERTY_ITEMS.filter((i) => !i.conditional);
    const almost = mark(big.slice(0, big.length - 1).map((i) => i.id), 'have_it');
    expect(completenessOf(big, almost).percent).toBeLessThan(100);
  });

  it('a section with every item N/A counts as complete', () => {
    expect(completenessOf(itemsInSection('ownership', null), mark(['p_ownership_type', 'p_freeholder_superior_manager'], 'na')).percent).toBe(100);
  });

  it('switching to organisation uses the organisation items', () => {
    const c = propertyCompleteness('organisation', {}, {});
    // 11 organisation items, 4 of them conditional
    expect(c.sections.landlord.applicable).toBe(7);
  });
});
