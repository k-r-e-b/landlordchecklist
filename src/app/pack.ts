/**
 * Printable registration pack: a landlord-details page plus one page per property, in GOV.UK's
 * grouping and order. Printed with window.print() and the @media print rules in main.css.
 */
import { ref } from '../lib/reference.ts';
import {
  PROPERTY_ITEMS, STATUS_LABELS, displayLabel, displayValue, getItemState, noteHeading, landlordItemsFor, propertyCompleteness,
  type ChecklistItem, type ItemStates, type ItemStatus,
} from '../lib/checklist.ts';
import { citationLinkHtml } from '../lib/citations.ts';
import { getRegionBySlug, regionTiming } from '../lib/regions.ts';
import { formatDate } from '../lib/dates.ts';
import { feeSummaryText, formatGbp, proRataFee, type FeeEstimate } from '../lib/fees.ts';
import { propertyName, type AppData, type Property } from '../lib/store.ts';
import { APP_NAME } from '../config.ts';
import { esc } from '../site/html.ts';
import { printNoticeHtml } from '../site/notice.ts';

const STATUS_MARK: Record<ItemStatus, string> = { have_it: '☑', agent: '☑', na: '–', not_started: '☐' };

function groupTitle(id: string): string {
  return ref.required_information.govuk_groups.find((g) => g.id === id)?.title ?? '';
}

function itemsTable(items: readonly ChecklistItem[], states: ItemStates): string {
  const rows = items.map((item) => {
    const st = getItemState(states, item);
    const parts: string[] = [];
    const value = displayValue(item, st);
    if (value) parts.push(esc(value));
    if (st.note?.trim()) parts.push(`${esc(noteHeading(item))}: ${esc(st.note)}`);
    if (st.date) {
      const kind = item.id === 't_eicr_date' && st.dateKind
        ? (st.dateKind === 'eic_issue' ? 'EIC issue date' : 'EICR expiry date')
        : item.date?.label.replace(' (optional)', '') ?? 'Date';
      parts.push(`${esc(kind)}: ${esc(formatDate(st.date))}`);
    }
    return `<tr class="status-${st.status}">
        <td class="pack-mark" aria-hidden="true">${STATUS_MARK[st.status]}</td>
        <td>${esc(displayLabel(item))} <span class="pack-ref">${citationLinkHtml(item.ref)}</span></td>
        <td class="nowrap">${esc(STATUS_LABELS[st.status])}</td>
        <td class="pack-value">${parts.join('<br>')}</td>
      </tr>`;
  }).join('');
  return `<table class="pack-table">
      <colgroup><col class="pack-col-mark"><col><col class="pack-col-status"><col class="pack-col-details"></colgroup>
      <thead><tr><th scope="col"><span class="sr-only">Done</span></th><th scope="col">Information</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function packHeader(title: string, today: string): string {
  return `<header class="pack-header">
      <p class="pack-kicker">${esc(APP_NAME)}: registration pack · prepared ${esc(formatDate(today))}</p>
      <h2 class="pack-title">${esc(title)}</h2>
    </header>`;
}

export function landlordPageHtml(data: AppData, today: string): string {
  const type = data.landlord.type ?? 'individual';
  const items = landlordItemsFor(data.landlord.type);
  const main = items.filter((i) => i.appliesTo !== 'representative');
  const rep = items.filter((i) => i.appliesTo === 'representative');
  return `<section class="pack-page" aria-label="Landlord details">
      ${packHeader('Landlord details', today)}
      <p>Registering as: <strong>${type === 'organisation' ? 'an organisation' : 'an individual landlord'}</strong>. You give these details once; they apply to all your properties.</p>
      <h3 class="pack-h3">${esc(groupTitle(type === 'organisation' ? 'landlord_organisation' : 'landlord_individual'))}</h3>
      ${itemsTable(main, data.landlord.items)}
      <h3 class="pack-h3">If registering in a representative capacity</h3>
      ${itemsTable(rep, data.landlord.items)}
      <p class="small">${esc(ref.access.login)} Official service: <a href="${esc(ref.access.service_url)}">${esc(ref.access.service_url)}</a></p>
      ${printNoticeHtml()}
    </section>`;
}

const PART2 = ref.deadlines_after_registration;

export function propertyPageHtml(data: AppData, p: Property, today: string, index: number, fee: FeeEstimate = proRataFee(today)): string {
  const region = getRegionBySlug(p.regionSlug);
  const c = propertyCompleteness(data.landlord.type, data.landlord.items, p.items);
  const regionRows = region
    ? `<div><dt>Region</dt><dd>${esc(region.name)}</dd></div>
       <div><dt>Registration opens</dt><dd>${esc(formatDate(region.registration_opens))}</dd></div>
       <div><dt>Deadline (before midnight)</dt><dd>${esc(formatDate(region.deadline))}</dd></div>
       <div><dt>Status today</dt><dd>${esc(regionTiming(region, today).statusLabel)}</dd></div>`
    : `<div><dt>Region</dt><dd>Not chosen yet</dd></div>`;
  const by = (sections: string[]) => PROPERTY_ITEMS.filter((i) => sections.includes(i.section));
  const name = propertyName(p, index);
  return `<section class="pack-page" aria-label="${esc(name)}">
      ${packHeader(`Property ${index + 1}: ${name}`, today)}
      <dl class="pack-facts">
        ${p.postcode ? `<div><dt>Postcode</dt><dd>${esc(p.postcode)}</dd></div>` : ''}
        ${regionRows}
        <div><dt>Completeness</dt><dd>${c.overall.percent}% (${c.overall.done} of ${c.overall.applicable})${c.readyToRegister ? ' · Ready to register' : ''}</dd></div>
      </dl>
      <h3 class="pack-h3">${esc(groupTitle('property_must_give'))}</h3>
      ${itemsTable(by(['property']), p.items)}
      <h3 class="pack-h3">${esc(groupTitle('ownership_management'))}</h3>
      ${itemsTable(by(['ownership']), p.items)}
      <h3 class="pack-h3">${esc(groupTitle('tenancy_safety'))} <span class="pack-due">(can follow within ${PART2.part2_within_days} days)</span></h3>
      ${itemsTable(by(['tenancy', 'safety']), p.items)}
      <div class="pack-notes">
        <p><strong>Fee:</strong> ${esc(feeSummaryText())} Estimated fee if this is your first property and you register on ${esc(formatDate(today))}: ${esc(formatGbp(fee.gbp))}.</p>
        <p><strong>${PART2.part2_within_days}-day rule:</strong> ${esc(PART2.part2_rule)} ${esc(PART2.updates_rule)}</p>
      </div>
      ${printNoticeHtml()}
    </section>`;
}

export function packHtml(data: AppData, today: string): string {
  const fee = proRataFee(today);
  return `<div class="print-pack" id="print-pack">
    ${landlordPageHtml(data, today)}
    ${data.properties.map((p, i) => propertyPageHtml(data, p, today, i, fee)).join('\n')}
  </div>`;
}
