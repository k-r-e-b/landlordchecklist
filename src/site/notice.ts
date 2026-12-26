/**
 * The "not legal advice" note, independence statement and last-checked date.
 * Used in the footer of every page and on every page of the printed pack.
 */
import { CHECKED_DATE, GOVUK_GUIDANCE_URL, GOVUK_START_URL } from '../lib/reference.ts';
import { formatDate } from '../lib/dates.ts';
import { esc, extLink } from './html.ts';

export const LAST_CHECKED_TEXT = `Information last checked: ${formatDate(CHECKED_DATE)}`;

export const INDEPENDENT_TEXT =
  'Landlord Register-Ready is an independent tool. It is not a government service, is not affiliated with GOV.UK or MHCLG, and does not submit anything to GOV.UK.';

export function legalNoticeHtml(): string {
  return `<p>This tool helps you organise information. It is not legal advice and is not affiliated with GOV.UK or MHCLG. Rules and dates can change. Always check the official guidance: ${extLink(GOVUK_START_URL, 'Register your rental property')} and ${extLink(GOVUK_GUIDANCE_URL, 'guidance for landlords')}. ${esc(LAST_CHECKED_TEXT)}.</p>`;
}

/** Compact block used on printed pack pages. */
export function printNoticeHtml(): string {
  return `<div class="pack-notice">${legalNoticeHtml()}<p>${esc(INDEPENDENT_TEXT)}</p></div>`;
}

export const PRIVACY_PROMISE =
  'Your checklist stays in your browser. There are no accounts, and we never receive what you type.';

/** Local-only callout shown under the landing-page finder. Consistent with /privacy/: the optional postcode lookup is the only thing entered that is sent. */
export const LOCAL_ONLY_LEAD = 'Stored only in your browser: no account, no cloud copy.';
export const LOCAL_ONLY_DETAIL = 'Your checklist and details never leave this device.';
