/**
 * Certificate expiry dashboard logic.
 */
import { ITEM_BY_ID, getItemState } from './checklist.ts';
import { addMonths, daysBetween } from './dates.ts';
import type { Property } from './store.ts';

export type CertStatus = 'expired' | 'due30' | 'due90' | 'ok' | 'no_date' | 'info';

export const CERT_STATUS_LABELS: Record<CertStatus, string> = {
  expired: 'Expired',
  due30: 'Due within 30 days',
  due90: 'Due within 90 days',
  ok: 'OK',
  no_date: 'No date entered',
  info: 'Issue date recorded',
};

export interface CertEntry {
  propertyName: string;
  kind: 'gas' | 'electrical' | 'epc' | 'licence';
  title: string;
  /** Date the user entered (issue or expiry). */
  enteredDate?: string;
  enteredDateLabel: string;
  /** Date the status is measured against (expiry, or suggested next check). */
  dueDate?: string;
  dueDateLabel?: string;
  /** True when the due date is a suggestion, not an official expiry. */
  suggested: boolean;
  status: CertStatus;
  daysUntilDue?: number;
}

export function certStatusFor(dueDate: string, today: string): { status: CertStatus; days: number } {
  const days = daysBetween(today, dueDate);
  if (days < 0) return { status: 'expired', days };
  if (days <= 30) return { status: 'due30', days };
  if (days <= 90) return { status: 'due90', days };
  return { status: 'ok', days };
}

function item(id: string) {
  const i = ITEM_BY_ID.get(id);
  if (!i) throw new Error(`Unknown checklist item ${id}`);
  return i;
}

const GAS_ISSUE = item('t_gas_issue');
const GAS_COPY = item('t_gas_copy');
const ELECTRICAL = item('t_eicr_date');
const EPC = item('t_epc');
const LICENCE = item('t_licence');

type Undated = Omit<CertEntry, 'status' | 'daysUntilDue'>;

export function certificatesForProperty(p: Property, today: string): CertEntry[] {
  const out: CertEntry[] = [];
  const propertyName = p.nickname || 'Untitled property';
  const withDue = (e: Undated): CertEntry => {
    if (!e.dueDate) return { ...e, status: 'no_date' };
    const { status, days } = certStatusFor(e.dueDate, today);
    return { ...e, status, daysUntilDue: days };
  };
  /** A certificate whose entered date is its expiry date. */
  const expiry = (kind: CertEntry['kind'], title: string, date: string | undefined): CertEntry =>
    withDue({
      propertyName, kind, title, enteredDateLabel: 'Expiry date', dueDateLabel: 'Expiry date', suggested: false,
      ...(date ? { enteredDate: date, dueDate: date } : {}),
    });

  // Gas: only if the gas items apply (they are conditional and default to N/A).
  const gasIssue = getItemState(p.items, GAS_ISSUE);
  const gasCopy = getItemState(p.items, GAS_COPY);
  if (gasIssue.status !== 'na' || gasCopy.status !== 'na') {
    out.push(withDue({
      propertyName, kind: 'gas', title: 'Gas safety record', enteredDateLabel: 'Issue date', suggested: true,
      dueDateLabel: 'Suggested next check: 12 months after issue',
      ...(gasIssue.date ? { enteredDate: gasIssue.date, dueDate: addMonths(gasIssue.date, 12) } : {}),
    }));
  }

  const elec = getItemState(p.items, ELECTRICAL);
  if (elec.status !== 'na') {
    if (elec.dateKind === 'eic_issue') {
      out.push({
        propertyName, kind: 'electrical', title: 'Electrical Installation Certificate (EIC)', enteredDateLabel: 'Issue date',
        suggested: false, status: elec.date ? 'info' : 'no_date',
        ...(elec.date ? { enteredDate: elec.date } : {}),
      });
    } else {
      out.push(expiry('electrical', 'Electrical Installation Condition Report (EICR)', elec.date));
    }
  }

  const epc = getItemState(p.items, EPC);
  if (epc.status !== 'na') out.push(expiry('epc', 'Energy performance certificate (EPC)', epc.date));

  // Licence: only shown when the user has entered an expiry date.
  const lic = getItemState(p.items, LICENCE);
  if (lic.status !== 'na' && lic.date) out.push(expiry('licence', 'Property licence (HMO, additional or selective)', lic.date));
  return out;
}

const STATUS_ORDER: Record<CertStatus, number> = { expired: 0, due30: 1, due90: 2, ok: 3, info: 4, no_date: 5 };

/** All certificates across properties, sorted by soonest due date (undated entries last). */
export function certificateDashboard(properties: readonly Property[], today: string): CertEntry[] {
  return properties
    .flatMap((p) => certificatesForProperty(p, today))
    .sort((a, b) => {
      if (a.dueDate && b.dueDate) return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0;
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    });
}

/** Worst certificate status for a property (for the portfolio overview). */
export function worstCertStatus(p: Property, today: string): CertStatus | null {
  const entries = certificatesForProperty(p, today);
  if (entries.length === 0) return null;
  return entries.reduce<CertStatus>((w, e) => (STATUS_ORDER[e.status] < STATUS_ORDER[w] ? e.status : w), 'no_date');
}
