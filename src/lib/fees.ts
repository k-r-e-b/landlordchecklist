import { ref } from './reference.ts';
import { addYears, daysBetween, toDayNumber, isIsoDate } from './dates.ts';

export interface FeeEstimate {
  registrationDate: string;
  renewalDate: string;
  yearLength: number;
  remainingDays: number;
  freeDays: number;
  /** Fee in whole pence, rounded down as GOV.UK describes. */
  pence: number;
  gbp: number;
}

/**
 * Pro-rata fee per data/prs-reference.json fees.rollout_prorata:
 *   (fee / year_length) * (remaining_days - free_days), rounded down to the penny.
 * - year_length: 365 or 366, the length of the year starting on the renewal anchor date
 * - remaining_days: days from the registration date until the next renewal date
 * - free_days: days from the registration date until charging starts (zero once charging has started)
 *
 * The renewal date is 1 year after your first property registration. Pass `firstRegistrationDate`
 * if an earlier property has already been registered; otherwise this property is treated as the first.
 */
export function proRataFee(registrationDate: string, firstRegistrationDate?: string): FeeEstimate {
  if (!isIsoDate(registrationDate)) throw new Error(`Invalid date: ${registrationDate}`);
  const anchor = firstRegistrationDate && isIsoDate(firstRegistrationDate) ? firstRegistrationDate : registrationDate;
  const feePence = ref.fees.annual_fee_per_property_gbp * 100;
  const chargingStarts = ref.fees.rollout_prorata.charging_starts;

  // Next renewal date strictly after the registration date.
  let renewalDate = addYears(anchor, 1);
  while (toDayNumber(renewalDate) <= toDayNumber(registrationDate)) renewalDate = addYears(renewalDate, 1);
  const yearStart = addYears(renewalDate, -1);
  const yearLength = daysBetween(yearStart, renewalDate);

  const remainingDays = daysBetween(registrationDate, renewalDate);
  const freeDays = Math.min(remainingDays, Math.max(0, daysBetween(registrationDate, chargingStarts)));
  const chargeableDays = remainingDays - freeDays;
  // Integer arithmetic in pence avoids floating-point surprises when rounding down.
  const pence = Math.floor((feePence * chargeableDays) / yearLength);

  return { registrationDate, renewalDate, yearLength, remainingDays, freeDays, pence, gbp: pence / 100 };
}

/** "£5.34", "£65", "£39.60" */
export function formatGbp(amount: number): string {
  const pence = Math.round(amount * 100);
  if (pence % 100 === 0) return `£${(pence / 100).toLocaleString('en-GB')}`;
  return `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The annual fee, VAT note and rollout pro-rata note as one sentence. */
export function feeSummaryText(): string {
  const fees = ref.fees;
  return `${formatGbp(fees.annual_fee_per_property_gbp)} per property per year. ${fees.vat} ${fees.rollout_prorata.applies}`;
}
