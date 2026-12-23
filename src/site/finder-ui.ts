/** Result card rendering for the postcode / region finder (used on the landing page and in the app). */
import { REGIONS, ref, type Region } from '../lib/reference.ts';
import { formatDate } from '../lib/dates.ts';
import { regionTiming, type RegionTiming } from '../lib/regions.ts';
import type { PostcodeResult } from '../lib/postcode.ts';
import { esc, extLink } from './html.ts';
import { appPath, regionPath } from './routes.ts';

export const NOT_FOUND_MESSAGE = "We couldn't find that postcode. Check it or choose your region.";

export function statusIcon(status: 'upcoming' | 'open' | 'passed'): string {
  // Status is always given in text too; the icon is decorative.
  const icon = status === 'open' ? '●' : status === 'upcoming' ? '◷' : '✕';
  return `<span aria-hidden="true" class="status-icon status-${status}">${icon}</span>`;
}

/** Decorative icon plus the status in text. */
export function regionStatusHtml(t: RegionTiming): string {
  return `${statusIcon(t.status)} ${esc(t.statusLabel)}`;
}

/** One <option> per region, for the region dropdown fallback. */
export function regionOptionsHtml(selectedSlug?: string | null): string {
  return REGIONS.map((r) => `<option value="${esc(r.slug)}"${r.slug === selectedSlug ? ' selected' : ''}>${esc(r.name)}</option>`).join('');
}

export interface RegionCardOptions {
  base: string;
  /** Link to the region page and checklist CTA (landing page). */
  links?: boolean;
  postcode?: string;
}

export function regionResultHtml(region: Region, today: string, opts: RegionCardOptions): string {
  const t = regionTiming(region, today);
  const links = opts.links
    ? `<div class="cta-row">
        <a class="btn btn-primary" href="${esc(`${opts.base}${appPath(region.slug)}`)}">Start the free checklist</a>
        <a class="link" href="${esc(`${opts.base}${regionPath(region.slug)}`)}">${esc(region.name)} deadline and checklist</a>
      </div>`
    : '';
  return `<div class="result-card" data-result="england" data-region-slug="${esc(region.slug)}">
      <p class="result-title">${opts.postcode ? `${esc(opts.postcode)} is in ` : ''}<strong>${esc(region.name)}</strong></p>
      <dl class="facts-list">
        <div><dt>Registration opens</dt><dd>${esc(formatDate(region.registration_opens))}</dd></div>
        <div><dt>Deadline (before midnight)</dt><dd>${esc(formatDate(region.deadline))}</dd></div>
        <div><dt>Days remaining</dt><dd>${esc(t.countdownLabel)}</dd></div>
        <div><dt>Status</dt><dd>${regionStatusHtml(t)}</dd></div>
      </dl>
      <p class="small">GOV.UK says you can register before your region's start date.</p>
      ${links}
    </div>`;
}

export function postcodeResultHtml(result: PostcodeResult, today: string, opts: RegionCardOptions): string {
  switch (result.kind) {
    case 'england':
      return regionResultHtml(result.region, today, { ...opts, postcode: result.postcode });
    case 'other-nation':
      return warnCard(result.kind, `<p><strong>${esc(result.postcode)} is in ${esc(result.country)}.</strong> This database is for England only. ${esc(ref.jurisdiction)}</p>
          <p>${extLink(result.schemeUrl, `${result.country}: landlord registration scheme`)}</p>`);
    case 'outside-scope':
      return warnCard(result.kind, `<p><strong>${esc(result.postcode)} is not in England${result.country !== 'unknown' ? ` (${esc(result.country)})` : ''}.</strong> This database is for England only.</p>`);
    case 'not-found':
      return warnCard(result.kind, `<p>${esc(NOT_FOUND_MESSAGE)}</p>`);
    case 'invalid':
      return warnCard(result.kind, `<p>That doesn't look like a full UK postcode. Check it (for example B1 1BB) or choose your region.</p>`);
    case 'unmatched-region':
      return warnCard(result.kind, `<p>We found that postcode but couldn't match its region${result.regionName ? ` (${esc(result.regionName)})` : ''}. Please choose your region from the list.</p>`);
    case 'network-error':
      return warnCard(result.kind, `<p>We couldn't reach the postcode service. Choose your region from the list instead: it works offline.</p>`);
  }
}

function warnCard(kind: PostcodeResult['kind'], inner: string): string {
  return `<div class="result-card result-warn" data-result="${kind}" role="status">${inner}</div>`;
}
