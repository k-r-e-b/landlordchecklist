/**
 * Typed access to data/prs-reference.json: the only source of facts in this app.
 * Do not retype facts elsewhere; import them from here.
 */
import data from '../../data/prs-reference.json' with { type: 'json' };

export interface Source {
  url: string;
  title: string;
  page_updated?: string;
  checked: string;
  used_for: string[];
}

export interface Region {
  order: number;
  slug: string;
  name: string;
  postcodes_io_region: string;
  name_aliases: string[];
  registration_opens: string;
  deadline: string;
  deadline_note: string;
  council_areas_summary: string;
}

export interface RegulationItem {
  id: string;
  label: string;
  ref: string;
  applies_to?: string;
  sensitive?: boolean;
  conditional?: boolean;
  govuk_wording?: string;
  agent_can_provide?: boolean;
  certificate?: string;
}

export interface GovukGroup {
  id: string;
  title: string;
  due: string;
  items: string[];
}

export interface Penalty {
  text: string;
  amount_gbp_max?: number;
  source: string;
}

export interface VerifiedSample {
  postcode: string;
  status: number;
  region?: string | null;
  country?: string;
  note?: string;
}

export interface PrsReference {
  checked_date: string;
  service_name: string;
  jurisdiction: string;
  sources: Source[];
  regions: Region[];
  region_rules: {
    window_length: string;
    deadline_time: string;
    early_registration_allowed: boolean;
    early_registration_note: string;
    rollout_period: { start: string; end: string };
    occupied_only_during_rollout: string;
    region_lookup_hint: string;
  };
  who_must_register: {
    rule: string;
    joint_landlords: string;
    partnerships: string;
    exceptions: { text: string; source: string }[];
    hmo: string;
  };
  fees: {
    annual_fee_per_property_gbp: number;
    vat: string;
    basis: string;
    not_charged_for: string[];
    payment_methods: string[];
    agent_cannot_pay: string;
    tax_deductible: string;
    renewal: string;
    rollout_prorata: {
      applies: string;
      charging_starts: string;
      formula: string;
      variables: Record<string, string>;
      rounding: string;
      official_examples: { registration_date: string; calculation: string; fee_gbp: number }[];
    };
    fee_exemptions: string;
  };
  penalties: Penalty[];
  deadlines_after_registration: {
    part2_within_days: number;
    part2_rule: string;
    updates_within_days: number;
    updates_rule: string;
  };
  access: {
    login: string;
    paper: string;
    helpdesk: { phone: string; email: string; hours: string };
    service_url: string;
  };
  required_information: {
    note: string;
    govuk_groups: GovukGroup[];
    regulation_items: {
      landlord_schedule_2: RegulationItem[];
      dwelling_schedule_3_part_1: RegulationItem[];
      dwelling_schedule_3_part_2: RegulationItem[];
      counts: {
        landlord: number;
        dwelling_part_1: number;
        dwelling_part_2: number;
        total: number;
        checklist_rows: { landlord: number; dwelling_part_1: number; dwelling_part_2: number; total: number };
        note: string;
      };
    };
  };
  postcode_lookup: {
    provider: string;
    endpoint: string;
    region_field: string;
    country_field: string;
    region_name_mapping_note: string;
    terminated_postcodes: string;
    non_england: string;
    other_nations_links: Record<string, string>;
    verified_samples: VerifiedSample[];
    privacy_note: string;
  };
}

// Assignment (not a cast) so the compiler checks the JSON against the interface.
export const ref: PrsReference = data;

export const CHECKED_DATE = ref.checked_date;
export const REGIONS: readonly Region[] = [...ref.regions].sort((a, b) => a.order - b.order);

function sourceUrl(match: (url: string) => boolean): string {
  const s = ref.sources.find((src) => match(src.url));
  if (!s) throw new Error('Expected source missing from data/prs-reference.json');
  return s.url;
}

/** https://www.gov.uk/register-your-rental-property */
export const GOVUK_START_URL = sourceUrl((u) => u.endsWith('/register-your-rental-property'));
/** https://www.gov.uk/guidance/register-your-rental-property-service-guidance-for-landlords */
export const GOVUK_GUIDANCE_URL = sourceUrl((u) => u.endsWith('service-guidance-for-landlords'));
/** SI 2026/1246 on legislation.gov.uk */
export const SI_URL = sourceUrl((u) => u.includes('legislation.gov.uk'));
export const GOVUK_PRIVACY_NOTICE_URL = sourceUrl((u) => u.endsWith('landlord-privacy-notice'));
