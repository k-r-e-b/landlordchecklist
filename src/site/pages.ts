/**
 * Prerendered public pages. Rendered to static HTML at build time by the plugin in vite.config.ts.
 * All facts come from data/prs-reference.json via src/lib/reference.ts, and council areas from
 * data/councils.json via src/lib/councils.ts.
 */
import { APP_NAME, SITE_UPDATED } from '../config.ts';
import { GOVUK_GUIDANCE_URL, GOVUK_PRIVACY_NOTICE_URL, GOVUK_START_URL, REGIONS, SI_URL, ref, type Region } from '../lib/reference.ts';
import { formatDate, formatShortDate } from '../lib/dates.ts';
import { formatGbp, proRataFee } from '../lib/fees.ts';
import { SECTIONS, sentenceCase } from '../lib/checklist.ts';
import { citationLinkHtml, scheduleLinkHtml } from '../lib/citations.ts';
import { STORAGE_PREFIX } from '../lib/store.ts';
import { neighbouringRegions } from '../lib/regions.ts';
import { COUNCIL_AREAS_AS_AT, COUNCIL_PAGES, areaPhrase, councilAreasIn, councilPagesIn, hasCouncilPage, type CouncilArea, type CouncilPage } from '../lib/councils.ts';
import { barGeometry, timelineAxis } from '../lib/timeline.ts';
import { esc, extLink } from './html.ts';
import { canonical, href, renderPage, type PageMeta, type SiteContext } from './layout.ts';
import { FEATURES } from './content.ts';
import { regionOptionsHtml } from './finder-ui.ts';
import { COUNCILS_PATH, WHO_PATH, appPath, councilPath, regionPath } from './routes.ts';
import { LAST_CHECKED_TEXT, LOCAL_ONLY_DETAIL, LOCAL_ONLY_LEAD, PRIVACY_PROMISE } from './notice.ts';

export interface BuiltPage {
  /** Output path relative to the project root / dist, e.g. "regions/london/index.html". */
  file: string;
  /** URL path relative to base, e.g. "regions/london/". */
  path: string;
  title: string;
  description: string;
  html: string;
}

const fees = ref.fees;
const FEE = formatGbp(fees.annual_fee_per_property_gbp);
const part2Days = ref.deadlines_after_registration.part2_within_days;
const PENALTIES_TEXT = `${ref.penalties[0]!.text} ${ref.penalties[1]!.text}`;
const NOT_CHARGED_FOR = fees.not_charged_for.join(' or for ');
const firstRegion = REGIONS[0]!;
const lastRegion = REGIONS[REGIONS.length - 1]!;

// ---------- shared fragments ----------

interface Faq {
  q: string;
  a: string;
  aHtml?: string;
  /** Short visible summary label; defaults to the question. The full question is used in FAQPage data. */
  label?: string;
}

function faqHtml(items: Faq[], opts: { headingId?: string; title?: string } = {}): string {
  const id = opts.headingId ?? 'faq';
  return `<section class="section" aria-labelledby="${id}">
        <div class="sec-head"><h2 id="${id}" class="h2">${esc(opts.title ?? 'Questions')}</h2></div>
        <div class="faq">
          ${items
            .map((f) => `<details class="faq-item"><summary>${esc(f.label ?? f.q)}</summary><div class="faq-body"><p>${f.aHtml ?? esc(f.a)}</p></div></details>`)
            .join('\n          ')}
        </div>
      </section>`;
}

function faqSchema(items: Faq[]): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

function sectionHead(id: string, title: string, note?: string): string {
  return `<div class="sec-head"><h2 id="${id}" class="h2">${esc(title)}</h2>${note ? `<p class="sec-note">${esc(note)}</p>` : ''}</div>`;
}

/**
 * Registration windows for all regions: a Gantt-style timeline from md up, and stacked cards on
 * phones (and in print). Only one is displayed at a time; the other is display:none, so screen
 * readers do not hear it twice. Status text and the "Today" marker are filled in by
 * src/entries/site.ts from the visitor's local date.
 */
function regionWindows(ctx: SiteContext, highlight?: string): string {
  const axis = timelineAxis();
  const link = (r: Region, cls: string) => {
    const cur = r.slug === highlight ? ' aria-current="page"' : '';
    return `<a class="${cls}" href="${esc(href(ctx, regionPath(r.slug)))}"${cur}>${esc(r.name)}</a>`;
  };
  const rows = REGIONS.map((r) => {
    const { left, width } = barGeometry(axis, r);
    const pct = (f: number) => `${(f * 100).toFixed(3)}%`;
    return `<li class="tl-row${r.slug === highlight ? ' is-current' : ''}" data-tl-row="${esc(r.slug)}">
              <div class="tl-name">${link(r, 'tl-link')}<span class="sr-only">: opens ${esc(formatDate(r.registration_opens))}, deadline ${esc(formatDate(r.deadline))} (before midnight)</span><span class="tl-status" data-tl-status></span></div>
              <div class="tl-track" aria-hidden="true"><span class="tl-bar" style="left:${pct(left)};width:${pct(width)}">${esc(formatShortDate(r.registration_opens))} – ${esc(formatShortDate(r.deadline))}</span></div>
            </li>`;
  }).join('\n            ');
  const cards = REGIONS.map((r) => `<li class="region-card${r.slug === highlight ? ' row-current' : ''}">
              <div class="region-card-head"><h3 class="region-card-title">${link(r, '')}</h3><span class="tag" data-status-short="${esc(r.slug)}"></span></div>
              <dl class="region-card-dates">
                <div><dt>Opens</dt><dd>${esc(formatDate(r.registration_opens))}</dd></div>
                <div><dt>Deadline</dt><dd>${esc(formatDate(r.deadline))}</dd></div>
              </dl>
            </li>`).join('\n            ');
  return `<div class="timeline" data-timeline data-axis-start="${esc(axis.start)}" data-axis-end="${esc(axis.end)}">
          <div class="tl-head" aria-hidden="true"><span></span><div class="tl-months">${axis.months.map((m) => `<span>${esc(m)}</span>`).join('')}</div></div>
          <div class="tl-body">
            <ol class="tl-rows" aria-label="Registration windows for each region of England">
            ${rows}
            </ol>
            <div class="tl-today" data-tl-today hidden><span>Today</span></div>
          </div>
          <p class="tl-foot">${esc(ref.region_rules.window_length)} ${esc(ref.region_rules.deadline_time)} You can register early.</p>
        </div>
        <ul class="region-cards" aria-label="Registration windows for each region of England">
            ${cards}
        </ul>
        <p class="region-cards-note">${esc(ref.region_rules.window_length)} ${esc(ref.region_rules.deadline_time)}</p>`;
}

function finderHtml(): string {
  return `<div class="finder" id="finder" data-finder>
          <h2 class="sr-only" id="finder-heading">Find your deadline</h2>
          <form class="finder-form" data-finder-form novalidate aria-labelledby="finder-heading">
            <label class="finder-label" for="finder-postcode">Property postcode</label>
            <p class="finder-hint" id="finder-postcode-hint">For example, B1 1BB. Only the postcode is sent, to postcodes.io, to look up the region.</p>
            <div class="finder-bar">
              <input class="finder-input" id="finder-postcode" name="postcode" type="text" autocomplete="postal-code" autocapitalize="characters" spellcheck="false" aria-describedby="finder-postcode-hint" maxlength="10" />
              <button class="btn btn-primary" type="submit">Find my deadline</button>
            </div>
          </form>
          <div class="finder-alt">
            <label for="finder-region">Or choose your region</label>
            <select class="input" id="finder-region" data-finder-region>
              <option value="">Choose a region</option>
              ${regionOptionsHtml()}
            </select>
          </div>
          <div class="finder-result" data-finder-result aria-live="polite"></div>
          <noscript><p class="finder-hint mt-3">The postcode finder needs JavaScript. The regions are listed below.</p></noscript>
        </div>`;
}

/** GOV.UK's groups of required information. `collapsible` renders each group as a closed <details>. */
function govukGroupsHtml(opts: { collapsible?: boolean } = {}): string {
  return ref.required_information.govuk_groups
    .map((g) => {
      const due = g.due === 'at_entry'
        ? 'Needed when you register'
        : `Can be given when you register or within ${part2Days} days`;
      const badge = `<span class="badge ${g.due === 'at_entry' ? 'badge-neutral' : 'badge-info'}">${esc(due)}</span>`;
      const list = `<ul class="bullets">${g.items.map((i) => `<li>${esc(sentenceCase(i))}</li>`).join('')}</ul>`;
      return opts.collapsible
        ? `<details class="group faq-item group-details">
            <summary><span><span class="group-title">${esc(g.title)}</span> ${badge}</span></summary>
            <div class="faq-body">${list}</div>
          </details>`
        : `<div class="group">
            <h3 class="h3">${esc(g.title)}</h3>
            <p>${badge}</p>
            ${list}
          </div>`;
    })
    .join('\n');
}

function officialSection(): string {
  return `<section class="section" aria-labelledby="official">
        ${sectionHead('official', 'Official information')}
        <ul class="bullets">
          <li>${extLink(GOVUK_START_URL, 'GOV.UK: Register your rental property')}</li>
          <li>${extLink(GOVUK_GUIDANCE_URL, 'GOV.UK: guidance for landlords')}</li>
          <li>${extLink(ref.access.service_url, 'The official registration service (GOV.UK One Login)')}</li>
        </ul>
        ${lastChecked()}
      </section>`;
}

function sourcesHtml(): string {
  return `<details class="sources">
        <summary>Sources (${esc(LAST_CHECKED_TEXT)})</summary>
        <ul class="bullets">
          ${ref.sources.map((s) => `<li>${extLink(s.url, s.title)} <span class="muted">(checked ${esc(formatDate(s.checked))}${s.page_updated ? `; page updated ${esc(formatDate(s.page_updated))}` : ''})</span></li>`).join('\n          ')}
        </ul>
      </details>`;
}

function ctaApp(ctx: SiteContext, region?: Region): string {
  return `<a class="btn btn-primary btn-lg" href="${esc(href(ctx, appPath(region?.slug)))}">Start the free checklist</a>`;
}

const LOCK_ICON = '<svg class="trust-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

/** Landing-hero trust bar: everything stays local. Sits just below the postcode finder. */
function localOnlyCallout(ctx: SiteContext): string {
  return `<div class="trust-bar" role="note" data-local-only>
          ${LOCK_ICON}
          <p><strong>${esc(LOCAL_ONLY_LEAD)}</strong> ${esc(LOCAL_ONLY_DETAIL)} <a class="link" href="${esc(href(ctx, 'privacy/'))}">How privacy works</a></p>
        </div>`;
}

function privacyCallout(ctx: SiteContext): string {
  return `<div class="callout callout-privacy" role="note">
          <p><strong>Private by design.</strong> ${esc(PRIVACY_PROMISE)} <a class="link" href="${esc(href(ctx, 'privacy/'))}">How privacy works</a></p>
        </div>`;
}

function lastChecked(): string {
  return `<p class="muted small">${esc(LAST_CHECKED_TEXT)}.</p>`;
}

function breadcrumb(ctx: SiteContext, trail: { name: string; path?: string }[]): string {
  return `<nav aria-label="Breadcrumb" class="breadcrumb"><ol>${trail
    .map((t) => (t.path !== undefined ? `<li><a class="link" href="${esc(href(ctx, t.path))}">${esc(t.name)}</a></li>` : `<li aria-current="page">${esc(t.name)}</li>`))
    .join('')}</ol></nav>`;
}

function breadcrumbSchema(ctx: SiteContext, trail: { name: string; path: string }[]): unknown {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: canonical(ctx, t.path) })),
  };
}

// ---------- pages ----------

/** Checklist preview: the app's sections and when each is due. */
function checklistPreview(ctx: SiteContext): string {
  const rows = ref.required_information.regulation_items.counts.checklist_rows.total;
  return `<section class="card" aria-labelledby="checklist-preview">
          <h2 class="h2" id="checklist-preview">Your checklist</h2>
          <p class="muted small">${SECTIONS.length} sections, ${rows} items, in the order GOV.UK asks.</p>
          <ol class="cl">
            ${SECTIONS.map((sec, i) => `<li><span class="cl-num" aria-hidden="true">${i + 1}</span><span class="cl-t">${esc(sec.title)}</span>${sec.due === 'at_entry'
              ? '<span class="tag">At registration</span>'
              : `<span class="tag tag-later">Within ${part2Days} days</span>`}</li>`).join('\n            ')}
          </ol>
          <a class="link" href="${esc(href(ctx, 'what-information-do-i-need/'))}">See everything GOV.UK asks for</a>
        </section>`;
}

/** Fee summary card: annual fee, the first official pro-rata example and the VAT note. */
function feeSummary(ctx: SiteContext): string {
  const example = fees.rollout_prorata.official_examples[0]!;
  return `<section class="card" aria-labelledby="fee-summary">
          <h2 class="h2" id="fee-summary">The fee</h2>
          <p class="fee-big"><span class="cur">£</span>${esc(fees.annual_fee_per_property_gbp)}</p>
          <p class="fee-unit">per property, per year</p>
          <dl class="kv">
            <div><dt>Registered on ${esc(formatDate(example.registration_date))}</dt><dd>${esc(formatGbp(example.fee_gbp))}</dd></div>
            <div><dt>During the rollout</dt><dd>Pro-rata</dd></div>
            <div><dt>VAT</dt><dd>${esc(fees.vat.replace(/\.$/, ''))}</dd></div>
          </dl>
          <a class="link" href="${esc(href(ctx, 'landlord-database-fee/'))}">How the fee works</a>
        </section>`;
}

function landingPage(ctx: SiteContext): BuiltPage {
  const path = '';
  const title = 'Landlord register deadline checker for England: PRS Database dates';
  const description = `Check your PRS Database deadline by postcode. Regional landlord registration dates under the Renters' Rights Act, plus a free checklist of what GOV.UK asks for.`;
  const faqs: Faq[] = [
    { label: 'Who registers', q: 'Who has to register?', a: ref.who_must_register.rule, aHtml: `${esc(ref.who_must_register.rule)} <a class="link" href="${esc(href(ctx, WHO_PATH))}">Check if you need to register</a>` },
    { label: 'After you submit', q: 'Do I need tenancy and safety details straight away?', a: `${ref.deadlines_after_registration.part2_rule} ${ref.deadlines_after_registration.updates_rule}` },
    { label: 'Penalties', q: 'What happens if I do not register?', a: PENALTIES_TEXT },
    { label: 'Registering early', q: 'Can I register before my region opens?', a: ref.region_rules.early_registration_note },
    { label: 'Empty properties', q: 'Do I need to register an empty property?', a: ref.region_rules.occupied_only_during_rollout },
    { label: 'Does this register for me?', q: 'Does this tool register my property for me?', a: `No. ${APP_NAME} helps you organise what you need. You register yourself on the official GOV.UK service.` },
  ];
  const body = `
      <section class="hero">
        <div class="container">
          <h1 class="display">Find your landlord registration deadline</h1>
          <p class="hero-sub">Private landlords in England must register themselves and each let property on the new landlord database. This is the Private Rented Sector (PRS) Database, created under the Renters' Rights Act 2025. ${esc(ref.region_rules.window_length)}</p>
          ${finderHtml()}
          ${localOnlyCallout(ctx)}
        </div>
      </section>
      <div class="container">
      <section class="section" aria-labelledby="regions" id="regions-section">
        ${sectionHead('regions', 'Deadlines by region', `${REGIONS.length} regions · ${formatDate(firstRegion.registration_opens)} to ${formatDate(lastRegion.deadline)}`)}
        ${regionWindows(ctx)}
        <p class="mt-5">Know the council but not the region? See <a class="link" href="${esc(href(ctx, COUNCILS_PATH))}">deadlines by council area</a>.</p>
      </section>
      <div class="duo">
        ${checklistPreview(ctx)}
        ${feeSummary(ctx)}
      </div>
      ${faqHtml(faqs, { title: 'Good to know' })}
      <section class="cta-band" aria-labelledby="start">
        <h2 id="start" class="h2">Get your details together before you register</h2>
        <p class="lead">Work through everything GOV.UK asks for, one section at a time. It is free and there is no account.</p>
        <div class="cta-row">${ctaApp(ctx)}</div>
        <h3 class="h3 mt-9" id="features">Everything is free</h3>
        <ul class="features" aria-labelledby="features">${FEATURES.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      </section>
      ${sourcesHtml()}
      </div>`;
  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: APP_NAME,
      url: canonical(ctx, ''),
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Any (runs in your web browser)',
      inLanguage: 'en-GB',
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP', description: 'Free to use, with no account' },
    },
    faqSchema(faqs),
  ];
  return page(ctx, { path, title, description, entry: 'site', nav: 'home', structuredData }, body);
}

function regionPage(ctx: SiteContext, region: Region): BuiltPage {
  const path = regionPath(region.slug);
  const opens = formatDate(region.registration_opens);
  const deadline = formatDate(region.deadline);
  const title = `${region.name} landlord registration deadline: ${deadline} | ${APP_NAME}`;
  const description = `${region.name} landlord registration deadline: register your rental property between ${opens} and ${deadline} (before midnight). Council areas, the fee, a checklist and what to gather.`;
  const { previous, next } = neighbouringRegions(region);
  const feeOpen = proRataFee(region.registration_opens);
  const feeDeadline = proRataFee(region.deadline);
  const faqs: Faq[] = [
    { q: `When is the ${region.name} landlord registration deadline?`, a: `${deadline}. ${region.deadline_note}` },
    { q: `When does registration open in ${region.name}?`, a: `${opens}. ${ref.region_rules.early_registration_note}` },
    { q: `Which council areas are in ${region.name}?`, a: `${region.council_areas_summary}. ${ref.region_rules.region_lookup_hint}` },
    {
      q: `How much will it cost to register a property in ${region.name}?`,
      a: `The fee is ${FEE} per property per year. ${fees.rollout_prorata.applies} For a first property registered on ${opens} the pro-rata fee works out at ${formatGbp(feeOpen.gbp)}; on ${deadline} it would be ${formatGbp(feeDeadline.gbp)}.`,
    },
    { q: 'What happens if I miss the deadline?', a: PENALTIES_TEXT },
    { q: 'Do I need tenancy and safety details straight away?', a: ref.deadlines_after_registration.part2_rule },
  ];
  const trail = [
    { name: 'Home', path: '' },
    { name: 'Regions', path: '#regions' },
    { name: region.name },
  ];
  const pagerLink = (r: Region | undefined, dir: 'prev' | 'next') => r
    ? `<a class="link-arrow" href="${esc(href(ctx, regionPath(r.slug)))}">${dir === 'prev' ? '<span aria-hidden="true">←</span> ' : ''}${esc(r.name)}: ${esc(formatDate(r.deadline))}${dir === 'next' ? ' <span aria-hidden="true">→</span>' : ''}</a>`
    : '<span></span>';
  const body = `
      <div class="container">
      ${breadcrumb(ctx, trail)}
      <section class="section-tight">
        <h1 class="h1">${esc(region.name)} landlord registration deadline</h1>
        <p class="lead">Register on GOV.UK by <strong class="text-ink">${esc(deadline)}</strong> (before midnight).</p>
        <p class="eyebrow">Region ${REGIONS.indexOf(region) + 1} of ${REGIONS.length} in the rollout of Register your rental property.</p>
        <div class="card facts facts-big" data-region-card="${esc(region.slug)}">
          <dl class="facts-list">
            <div><dt>Registration opens</dt><dd>${esc(opens)}</dd></div>
            <div><dt>Deadline</dt><dd>${esc(deadline)}</dd></div>
            <div><dt>Status</dt><dd><span data-status="${esc(region.slug)}">See the dates</span></dd></div>
            <div><dt>Countdown</dt><dd><span data-countdown="${esc(region.slug)}">Counted from today when JavaScript is on</span></dd></div>
          </dl>
        </div>
        <p class="small muted">${esc(region.deadline_note)} GOV.UK says you can register before your region's start date.</p>
        <p>Not sure if this applies to you? <a class="link" href="${esc(href(ctx, WHO_PATH))}">Check if you need to register</a></p>
        <div class="cta-row">${ctaApp(ctx, region)}</div>
        ${privacyCallout(ctx)}
      </section>
      <div class="duo section">
        <section class="card" aria-labelledby="councils">
          <h2 id="councils" class="h2">Council areas covered</h2>
          <p>${esc(region.council_areas_summary)}.</p>
          <p class="small muted">${esc(ref.region_rules.region_lookup_hint)} You can also <a class="link" href="${esc(href(ctx, ''))}#finder">check a postcode</a>.</p>
        </section>
        <section class="card" aria-labelledby="fee">
          <h2 id="fee" class="h2">Fee for ${esc(region.name)} landlords</h2>
          <p class="fee-big"><span class="cur">£</span>${esc(fees.annual_fee_per_property_gbp)}</p>
          <p class="fee-unit">per property, per year, pro-rated during the rollout</p>
          <dl class="kv">
            <div><dt>First property on ${esc(opens)}</dt><dd>${esc(formatGbp(feeOpen.gbp))}</dd></div>
            <div><dt>First property on ${esc(deadline)}</dt><dd>${esc(formatGbp(feeDeadline.gbp))}</dd></div>
          </dl>
          <a class="link" href="${esc(href(ctx, 'landlord-database-fee/'))}">How the pro-rata fee works</a>
        </section>
      </div>
      <section class="section" aria-labelledby="council-pages">
        ${sectionHead('council-pages', `Council and city pages in the ${region.name} region`)}
        ${councilPageList(ctx, region)}
        <p class="mt-5">They all have the same ${esc(deadline)} deadline. See <a class="link" href="${esc(href(ctx, COUNCILS_PATH))}">all council and city pages</a>.</p>
      </section>
      <section class="section" aria-labelledby="checklist">
        ${sectionHead('checklist', `What to gather for ${region.name}`, 'The same in every region')}
        <div class="faq">${govukGroupsHtml({ collapsible: true })}</div>
        <p class="mt-5">Track it in the <a class="link" href="${esc(href(ctx, appPath(region.slug)))}">free interactive checklist</a>, or read <a class="link" href="${esc(href(ctx, 'what-information-do-i-need/'))}">what information you need</a> in full.</p>
      </section>
      ${faqHtml(faqs)}
      <section class="section" aria-labelledby="other-regions">
        ${sectionHead('other-regions', 'All regions in the rollout')}
        ${regionWindows(ctx, region.slug)}
        <nav class="pager" aria-label="Neighbouring regions">${pagerLink(previous, 'prev')}${pagerLink(next, 'next')}</nav>
      </section>
      ${officialSection()}
      </div>`;
  const structuredData = [
    faqSchema(faqs),
    breadcrumbSchema(ctx, [
      { name: 'Home', path: '' },
      { name: `${region.name} landlord registration deadline`, path },
    ]),
  ];
  return page(ctx, { path, title, description, entry: 'site', structuredData }, body);
}

// ---------- council and city pages ----------

/** Council areas as a list, linking the ones that have their own page. */
function councilAreaList(ctx: SiteContext, areas: readonly CouncilArea[], opts: { current?: string; dates?: boolean } = {}): string {
  return `<ul class="features">${areas.map((a) => {
    const name = a.slug === opts.current
      ? `<strong>${esc(a.name)}</strong> (this page)`
      : hasCouncilPage(a.slug) ? `<a class="link" href="${esc(href(ctx, councilPath(a.slug)))}">${esc(a.name)}</a>` : esc(a.name);
    const dates = opts.dates
      ? `: <a class="link" href="${esc(href(ctx, regionPath(a.region.slug)))}">${esc(a.region.name)}</a>, deadline ${esc(formatDate(a.region.deadline))}`
      : '';
    return `<li>${name}${dates}</li>`;
  }).join('')}</ul>`;
}

/** Links to a region's council and city pages. */
function councilPageList(ctx: SiteContext, region: Region): string {
  return `<ul class="features">${councilPagesIn(region)
    .map((p) => `<li><a class="link" href="${esc(href(ctx, councilPath(p.slug)))}">${esc(p.name)}</a>${p.isCity ? ` (in ${esc(p.area.name)})` : ''}</li>`)
    .join('')}</ul>`;
}

function councilPage(ctx: SiteContext, council: CouncilPage): BuiltPage {
  const { name, area, isCity } = council;
  const region = area.region;
  const path = councilPath(council.slug);
  const opens = formatDate(region.registration_opens);
  const deadline = formatDate(region.deadline);
  const asAt = formatDate(COUNCIL_AREAS_AS_AT);
  const title = `${name} landlord register deadline: ${deadline}`;
  const description = `Register a let property in ${name} on the PRS Database by ${deadline} (before midnight). Opening date, the ${FEE} fee, who must register and what to gather.`;
  const feeOpen = proRataFee(region.registration_opens);
  const feeDeadline = proRataFee(region.deadline);
  const areas = councilAreasIn(region);
  const place = isCity
    ? `${name} is in ${areaPhrase(area)}, which is in the ${region.name} region`
    : region.slug === 'london' ? `${name} is a London borough, in the London region` : `${name} is in the ${region.name} region`;
  const regionLink = `<a class="link" href="${esc(href(ctx, regionPath(region.slug)))}">${esc(region.name)} landlord registration deadline</a>`;
  const faqs: Faq[] = [
    { q: `When is the landlord register deadline in ${name}?`, a: `${deadline}. ${region.deadline_note} ${place}, and the deadline is the same across the region.` },
    { q: `When can I register a rental property in ${name}?`, a: `The registration period for the ${region.name} region opens on ${opens}. ${ref.region_rules.early_registration_note}` },
    { q: `Do I register with ${area.authority.replace(/^London borough of (.*)$/, '$1 council')}?`, a: `No. You register on the official GOV.UK service, not with the council. The council area only decides which region, and so which deadline, applies to the property. ${ref.access.paper}` },
    {
      q: `How much does it cost to register a property in ${name}?`,
      a: `The fee is ${FEE} per property per year, the same in every council area. ${fees.rollout_prorata.applies} For a first property registered on ${opens} the pro-rata fee works out at ${formatGbp(feeOpen.gbp)}; on ${deadline} it would be ${formatGbp(feeDeadline.gbp)}.`,
    },
    { q: `What happens if I miss the ${name} deadline?`, a: PENALTIES_TEXT },
  ];
  const body = `
      <div class="container">
      ${breadcrumb(ctx, [{ name: 'Home', path: '' }, { name: region.name, path: regionPath(region.slug) }, { name }])}
      <section class="section-tight">
        <h1 class="h1">${esc(title)}</h1>
        <p class="lead">If you let a property in ${esc(name)}, register it on GOV.UK by <strong class="text-ink">${esc(deadline)}</strong> (before midnight). ${esc(place)}.</p>
        <div class="card facts facts-big">
          <dl class="facts-list">
            <div><dt>Registration opens</dt><dd>${esc(opens)}</dd></div>
            <div><dt>Deadline</dt><dd>${esc(deadline)}</dd></div>
            <div><dt>Status</dt><dd><span data-status="${esc(region.slug)}">See the dates</span></dd></div>
            <div><dt>Countdown</dt><dd><span data-countdown="${esc(region.slug)}">Counted from today when JavaScript is on</span></dd></div>
          </dl>
        </div>
        <p class="small muted">${esc(region.deadline_note)} GOV.UK says you can register before your region's start date.</p>
        <div class="cta-row">${ctaApp(ctx, region)}<a class="link" href="${esc(href(ctx, ''))}#finder">Check a postcode</a></div>
      </section>
      <section class="section" aria-labelledby="area">
        ${sectionHead('area', `Which properties the ${name} date covers`)}
        <p>The deadline follows the region the property is in, not where you live. ${scheduleLinkHtml(1)} to ${extLink(SI_URL, 'SI 2026/1246')} lists the council areas in each region${isCity ? '' : `, and this page is about ${esc(areaPhrase(area))}`}. The Schedule uses council areas as they were on ${esc(asAt)}.</p>
        <p>${esc(council.note)}</p>
        <h3 class="h3 mt-5">Nearby in the ${esc(region.name)} region, with the same deadline</h3>
        ${councilAreaList(ctx, council.nearby)}
        ${council.otherRegion.length ? `<h3 class="h3 mt-5">Nearby in another region, with a different deadline</h3>
        ${councilAreaList(ctx, council.otherRegion, { dates: true })}` : ''}
      </section>
      <div class="duo section">
        <section class="card" aria-labelledby="who">
          <h2 id="who" class="h2">Who must register</h2>
          <p>${esc(ref.who_must_register.rule)}</p>
          <p>${esc(ref.who_must_register.joint_landlords)}</p>
          <p>${esc(ref.region_rules.occupied_only_during_rollout)}</p>
          <a class="link" href="${esc(href(ctx, WHO_PATH))}">Partnerships, HMOs and the exception</a>
        </section>
        <section class="card" aria-labelledby="fee">
          <h2 id="fee" class="h2">Fee for a ${esc(name)} property</h2>
          <p class="fee-big"><span class="cur">£</span>${esc(fees.annual_fee_per_property_gbp)}</p>
          <p class="fee-unit">per property, per year, pro-rated during the rollout</p>
          <dl class="kv">
            <div><dt>First property on ${esc(opens)}</dt><dd>${esc(formatGbp(feeOpen.gbp))}</dd></div>
            <div><dt>First property on ${esc(deadline)}</dt><dd>${esc(formatGbp(feeDeadline.gbp))}</dd></div>
          </dl>
          <p class="small">${esc(fees.rollout_prorata.applies)}</p>
          <a class="link" href="${esc(href(ctx, 'landlord-database-fee/'))}">How the pro-rata fee works</a>
        </section>
      </div>
      <section class="section" aria-labelledby="checklist">
        ${sectionHead('checklist', `What to gather for a property in ${name}`, 'The same in every council area')}
        <div class="faq">${govukGroupsHtml({ collapsible: true })}</div>
        <p class="mt-5">Track it in the <a class="link" href="${esc(href(ctx, appPath(region.slug)))}">free checklist with ${esc(region.name)} selected</a>, or read <a class="link" href="${esc(href(ctx, 'what-information-do-i-need/'))}">what information you need</a> in full.</p>
      </section>
      ${faqHtml(faqs)}
      <section class="section" aria-labelledby="same-region">
        ${sectionHead('same-region', `Council areas in the ${region.name} region`, `${areas.length} areas · ${opens} to ${deadline}`)}
        <p>Every council area in this list has the same registration period.</p>
        ${councilAreaList(ctx, areas, { current: isCity ? undefined : council.slug })}
        <p class="mt-5">See the ${regionLink} page, or <a class="link" href="${esc(href(ctx, COUNCILS_PATH))}">all council and city pages</a>.</p>
      </section>
      ${officialSection()}
      </div>`;
  const structuredData = [
    faqSchema(faqs),
    breadcrumbSchema(ctx, [
      { name: 'Home', path: '' },
      { name: `${region.name} landlord registration deadline`, path: regionPath(region.slug) },
      { name: title, path },
    ]),
  ];
  return page(ctx, { path, title, description, entry: 'site', structuredData }, body);
}

function councilsIndexPage(ctx: SiteContext): BuiltPage {
  const path = COUNCILS_PATH;
  const title = `Landlord register deadlines by council area in England | ${APP_NAME}`;
  const description = `Find the PRS Database registration deadline for your council area. ${COUNCIL_PAGES.length} council and city pages, grouped by region, from ${formatDate(firstRegion.deadline)} to ${formatDate(lastRegion.deadline)}.`;
  const body = `
      <div class="container">
      ${breadcrumb(ctx, [{ name: 'Home', path: '' }, { name: 'Deadlines by council' }])}
      <section class="section-tight">
        <h1 class="h1">Landlord register deadlines by council area</h1>
        <p class="lead">The deadline for the PRS Database depends on the region the property is in. Find the council area below to see its dates.</p>
        <p>Not every council area has its own page yet. If yours is not linked, <a class="link" href="${esc(href(ctx, ''))}#finder">check the property's postcode</a> or open the page for its region, which lists the council areas it covers.</p>
      </section>
      ${REGIONS.map((r) => `<section class="section" aria-labelledby="${esc(r.slug)}">
        ${sectionHead(r.slug, r.name, `Deadline ${formatDate(r.deadline)} (before midnight)`)}
        <p>Registration opens on ${esc(formatDate(r.registration_opens))}. See the <a class="link" href="${esc(href(ctx, regionPath(r.slug)))}">${esc(r.name)} landlord registration deadline</a>.</p>
        ${councilPageList(ctx, r)}
      </section>`).join('\n      ')}
      ${officialSection()}
      </div>`;
  const structuredData = [breadcrumbSchema(ctx, [{ name: 'Home', path: '' }, { name: 'Landlord register deadlines by council area', path }])];
  return page(ctx, { path, title, description, entry: 'site', structuredData }, body);
}

function whoPage(ctx: SiteContext): BuiltPage {
  const path = WHO_PATH;
  const title = 'Do I need to register as a landlord? PRS Database rules, England';
  const heading = 'Do I need to register my rental property?';
  const description = 'Who must register on the PRS Database in England: the rules for joint landlords, companies, overseas landlords, HMOs and empty properties, plus the exception.';
  const who = ref.who_must_register;
  const exception = who.exceptions[0]!;
  const groups = ref.required_information.govuk_groups;
  // The end of the rule names organisations and landlords abroad. Fail the build if the data is reworded.
  const alsoCovered = who.rule.split(', including ')[1];
  const organisation = groups.find((g) => g.id === 'landlord_organisation');
  const correspondence = groups.find((g) => g.id === 'property_must_give')?.items.find((i) => i.startsWith('correspondence address'));
  if (!alsoCovered || !organisation || !correspondence) throw new Error('Expected wording missing from data/prs-reference.json');
  const body = `
      <div class="container">
      ${breadcrumb(ctx, [{ name: 'Home', path: '' }, { name: 'Do I need to register?' }])}
      <section class="section-tight">
        <h1 class="h1">${esc(heading)}</h1>
        <p class="lead"><strong>Who must register:</strong> ${esc(who.rule)}</p>
      </section>
      <section class="section" aria-labelledby="joint">
        ${sectionHead('joint', 'Joint landlords')}
        <p>${esc(who.joint_landlords)}</p>
      </section>
      <section class="section" aria-labelledby="partnerships">
        ${sectionHead('partnerships', 'Partnerships and LLPs')}
        <p>${esc(who.partnerships)}</p>
      </section>
      <section class="section" aria-labelledby="companies">
        ${sectionHead('companies', 'Companies and landlords abroad')}
        <p>The rule includes ${esc(alsoCovered)}</p>
        <p>If you register on behalf of an organisation, GOV.UK asks for:</p>
        <ul class="bullets">${organisation.items.map((i) => `<li>${esc(sentenceCase(i))}</li>`).join('')}</ul>
        <p>For each property, you must also give a ${esc(correspondence)}.</p>
        <p>See <a class="link" href="${esc(href(ctx, 'what-information-do-i-need/'))}">what information you need</a> in full.</p>
      </section>
      <section class="section" aria-labelledby="hmo">
        ${sectionHead('hmo', 'Houses in multiple occupation (HMOs)')}
        <p>${esc(who.hmo)}</p>
      </section>
      <section class="section" aria-labelledby="empty">
        ${sectionHead('empty', 'Empty properties')}
        <p>${esc(ref.region_rules.occupied_only_during_rollout)}</p>
      </section>
      <section class="section" aria-labelledby="exception">
        ${sectionHead('exception', 'Exception: supported exempt accommodation')}
        <p>${esc(exception.text)}</p>
        <p>Source: ${extLink(exception.source, 'GOV.UK guidance for landlords')}. If you are not sure whether you need to register, check GOV.UK.</p>
      </section>
      <section class="section" aria-labelledby="outside-england">
        ${sectionHead('outside-england', 'Properties outside England')}
        <p>${esc(ref.jurisdiction)}</p>
        <ul class="bullets">${Object.entries(ref.postcode_lookup.other_nations_links).map(([nation, url]) => `<li>${extLink(url, `${nation}: landlord registration scheme`)}</li>`).join('')}</ul>
      </section>
      <section class="section" aria-labelledby="when">
        ${sectionHead('when', 'When to register, and what happens if you do not')}
        <p>Your deadline depends on the region the property is in. ${esc(ref.region_rules.window_length)} See the <a class="link" href="${esc(href(ctx, ''))}#regions">deadlines by region</a> or <a class="link" href="${esc(href(ctx, COUNCILS_PATH))}">by council area</a>.</p>
        <p>${esc(ref.region_rules.early_registration_note)}</p>
        <h3 class="h3 mt-5">Penalties</h3>
        <ul class="bullets">${ref.penalties.map((p) => `<li>${esc(p.text)}</li>`).join('')}</ul>
        <div class="cta-row">${ctaApp(ctx)}<a class="link" href="${esc(href(ctx, ''))}#finder">Find your deadline by postcode</a></div>
      </section>
      ${officialSection()}
      </div>`;
  return page(ctx, { path, title, description, entry: 'site', structuredData: [breadcrumbSchema(ctx, [{ name: 'Home', path: '' }, { name: heading, path }])] }, body);
}

function informationPage(ctx: SiteContext): BuiltPage {
  const path = 'what-information-do-i-need/';
  const title = `What information do I need to register my rental property? | ${APP_NAME}`;
  const description = `The full list of information GOV.UK asks for when you register a rental property on the PRS Database: landlord details, property details, ownership, tenancy and safety certificates.`;
  const items = ref.required_information.regulation_items;
  const counts = items.counts;
  const regTable = (titleHtml: string, list: typeof items.landlord_schedule_2) => `<h3 class="h3">${titleHtml}</h3>
        <div class="table-wrap"><table class="table">
          <thead><tr><th scope="col">Item</th><th scope="col">Reference</th></tr></thead>
          <tbody>${list.map((i) => `<tr><td>${esc(i.label)}${i.govuk_wording ? `<br><span class="small muted">GOV.UK: ${esc(i.govuk_wording)}</span>` : ''}</td><td class="nowrap">${citationLinkHtml(i.ref)}</td></tr>`).join('')}</tbody>
        </table></div>`;
  const faqs: Faq[] = [
    { q: 'How many items do I need to provide?', a: `The regulations list ${counts.landlord} landlord items and ${counts.dwelling_part_1 + counts.dwelling_part_2} property items (${counts.total} in total). Not all apply to everyone: some are only for organisations, representatives or properties with a gas supply.` },
    { q: 'Do I need tenancy and safety details straight away?', a: ref.deadlines_after_registration.part2_rule },
    { q: 'Can my letting agent provide some details?', a: 'Yes. GOV.UK says tenancy and health and safety information can be given by you or by your letting agent or property manager. Payment cannot be delegated to an agent.' },
    { q: 'What if something changes after I register?', a: ref.deadlines_after_registration.updates_rule },
  ];
  const body = `
      <div class="container">
      ${breadcrumb(ctx, [{ name: 'Home', path: '' }, { name: 'What information do I need?' }])}
      <section class="section-tight">
        <h1 class="h1">What information do I need to register my rental property?</h1>
        <p class="lead">GOV.UK asks for your details as a landlord, then details for each property. Tenancy and safety information can follow within ${part2Days} days of registering the property.</p>
        <div class="cta-row">${ctaApp(ctx)}</div>
      </section>
      <section class="section" aria-labelledby="govuk-groups">
        <h2 id="govuk-groups" class="h2">How GOV.UK groups the information</h2>
        <div class="groups">${govukGroupsHtml()}</div>
        <p class="small muted">${esc(ref.access.login)} ${esc(ref.access.paper)}</p>
      </section>
      <section class="section" aria-labelledby="regulations">
        <h2 id="regulations" class="h2">Every item in the regulations</h2>
        <p>${extLink(SI_URL, 'The Private Rented Sector Database Regulations 2026 (SI 2026/1246)')} list ${counts.total} items: ${counts.landlord} about the landlord (${scheduleLinkHtml(2)}) and ${counts.dwelling_part_1 + counts.dwelling_part_2} about each property (${scheduleLinkHtml(3)}). Our checklist shows them as ${counts.checklist_rows.total} rows. ${esc(counts.note)}</p>
        ${regTable(`Landlord details (${scheduleLinkHtml(2)}): ${counts.landlord} items`, items.landlord_schedule_2)}
        ${regTable(`Property details needed at registration (${scheduleLinkHtml(3, 1)}): ${counts.dwelling_part_1} items`, items.dwelling_schedule_3_part_1)}
        ${regTable(`Tenancy and safety details, can follow within ${part2Days} days (${scheduleLinkHtml(3, 2)}): ${counts.dwelling_part_2} items`, items.dwelling_schedule_3_part_2)}
      </section>
      <section class="section" aria-labelledby="who">
        <h2 id="who" class="h2">Who must register</h2>
        <p>${esc(ref.who_must_register.rule)} <a class="link" href="${esc(href(ctx, WHO_PATH))}">Check if you need to register</a></p>
      </section>
      ${faqHtml(faqs)}
      ${officialSection()}
      </div>`;
  return page(ctx, { path, title, description, entry: 'site', nav: 'info', structuredData: [faqSchema(faqs), breadcrumbSchema(ctx, [{ name: 'Home', path: '' }, { name: 'What information do I need?', path }])] }, body);
}

function feePage(ctx: SiteContext): BuiltPage {
  const path = 'landlord-database-fee/';
  const title = `Landlord database fee: ${FEE} a year, pro-rated during the rollout | ${APP_NAME}`;
  const description = `The PRS Database (Register your rental property) fee is ${FEE} per property per year with no VAT, pro-rated during the rollout. See the formula, GOV.UK's official examples and a calculator.`;
  const pr = fees.rollout_prorata;
  const examples = pr.official_examples.map((e) => {
    const calc = proRataFee(e.registration_date);
    return `<tr><td>${esc(formatDate(e.registration_date))}</td><td><code>${esc(e.calculation)}</code></td><td>${esc(formatGbp(e.fee_gbp))}</td><td>${esc(formatGbp(calc.gbp))}</td></tr>`;
  }).join('');
  const regionFees = REGIONS.map((r) => `<tr><th scope="row"><a class="link" href="${esc(href(ctx, regionPath(r.slug)))}">${esc(r.name)}</a></th><td>${esc(formatGbp(proRataFee(r.registration_opens).gbp))}</td><td>${esc(formatGbp(proRataFee(r.deadline).gbp))}</td></tr>`).join('');
  const faqs: Faq[] = [
    { q: 'How much is the landlord database fee?', a: `${FEE} per property per year. ${fees.vat} ${fees.basis}` },
    { q: 'Is there a fee for registering as a landlord?', a: `No. There is no fee for ${NOT_CHARGED_FOR}.` },
    { q: 'Why is my first fee less than the full amount?', a: `${pr.applies} ${pr.rounding}` },
    { q: 'Are there any fee exemptions?', a: fees.fee_exemptions },
    { q: 'Can my letting agent pay?', a: fees.agent_cannot_pay },
    { q: 'When do I renew?', a: fees.renewal },
  ];
  const body = `
      <div class="container">
      ${breadcrumb(ctx, [{ name: 'Home', path: '' }, { name: 'Landlord database fee' }])}
      <section class="section-tight">
        <h1 class="h1">Landlord database fee</h1>
        <p class="lead">The fee is <strong>${esc(FEE)} per property per year</strong>. ${esc(fees.vat)} ${esc(pr.applies)}</p>
        <ul class="bullets">
          <li>${esc(fees.basis)}</li>
          <li>No fee for ${esc(NOT_CHARGED_FOR)}.</li>
          <li>Payment by ${esc(fees.payment_methods.join(', '))}. ${esc(fees.agent_cannot_pay)}</li>
          <li>${esc(fees.tax_deductible)}</li>
          <li>${esc(fees.renewal)}</li>
          <li>Fee exemptions: ${esc(fees.fee_exemptions)}</li>
        </ul>
      </section>
      <section class="section" aria-labelledby="prorata">
        <h2 id="prorata" class="h2">How the pro-rata fee is worked out</h2>
        <p>GOV.UK's formula is <code>${esc(pr.formula)}</code>, where:</p>
        <ul class="bullets">
          ${Object.entries(pr.variables).map(([k, v]) => `<li><code>${esc(k)}</code>: ${esc(v)}</li>`).join('')}
        </ul>
        <p>Charging starts on ${esc(formatDate(pr.charging_starts))}. ${esc(pr.rounding)}</p>
        <h3 class="h3">GOV.UK's official examples</h3>
        <div class="table-wrap"><table class="table">
          <thead><tr><th scope="col">Registration date</th><th scope="col">Calculation</th><th scope="col">Official fee</th><th scope="col">Our calculator</th></tr></thead>
          <tbody>${examples}</tbody>
        </table></div>
        <h3 class="h3">First-property fee by region</h3>
        <p>These are estimates using GOV.UK's formula, for the first property you register. You can register before your region opens. The first fee is lower because it covers fewer chargeable days: renewal is 1 year from when you registered your first property, and days before ${esc(formatDate(pr.charging_starts))} are not charged.</p>
        <div class="table-wrap"><table class="table">
          <thead><tr><th scope="col">Region</th><th scope="col">Fee on the opening date</th><th scope="col">Fee on the deadline</th></tr></thead>
          <tbody>${regionFees}</tbody>
        </table></div>
      </section>
      <section class="section" aria-labelledby="calc">
        <h2 id="calc" class="h2">Fee calculator</h2>
        <div class="card" data-fee-calc>
          <p>Estimate the fee for your <strong>first</strong> property. Later properties share the renewal date set by your first registration, so their fee can differ.</p>
          <label class="label" for="fee-date">Registration date</label>
          <input class="input input-date" id="fee-date" type="date" min="${esc(ref.region_rules.rollout_period.start)}" value="${esc(ref.region_rules.rollout_period.start)}" />
          <div class="fee-result" data-fee-result aria-live="polite"><p>For a first property registered on ${esc(formatDate(ref.region_rules.rollout_period.start))}: ${esc(formatGbp(proRataFee(ref.region_rules.rollout_period.start).gbp))}.</p></div>
          <p class="small muted">An estimate using GOV.UK's published formula. GOV.UK shows the actual amount when you pay.</p>
        </div>
      </section>
      <section class="section" aria-labelledby="penalties">
        <h2 id="penalties" class="h2">Penalties</h2>
        <ul class="bullets">${ref.penalties.map((p) => `<li>${esc(p.text)}</li>`).join('')}</ul>
      </section>
      ${faqHtml(faqs)}
      ${officialSection()}
      </div>`;
  return page(ctx, { path, title, description, entry: 'site', nav: 'fee', structuredData: [faqSchema(faqs), breadcrumbSchema(ctx, [{ name: 'Home', path: '' }, { name: 'Landlord database fee', path }])] }, body);
}

function privacyPage(ctx: SiteContext): BuiltPage {
  const path = 'privacy/';
  const title = `Privacy: your details stay in your browser | ${APP_NAME}`;
  const description = `How ${APP_NAME} keeps your data private: everything is stored in your browser, there are no accounts, and the only thing you enter that is ever sent is a postcode you look up.`;
  const body = `
      <div class="container prose-width">
      ${breadcrumb(ctx, [{ name: 'Home', path: '' }, { name: 'Privacy' }])}
      <section class="section-tight">
        <h1 class="h1">Privacy</h1>
        <p class="lead">${esc(PRIVACY_PROMISE)}</p>
      </section>
      <section class="section" aria-labelledby="storage">
        <h2 id="storage" class="h2">Where your information is kept</h2>
        <p>Everything you enter in the checklist is saved in your browser's local storage on this device (under keys starting <code>${esc(STORAGE_PREFIX)}</code>). It is not sent to us or anyone else, apart from a postcode you choose to look up (see below). There are no accounts, and we keep no copy of your checklist.</p>
        <p>Because it lives in your browser, clearing your browser data deletes it. Use <strong>Download backup</strong> in the app to keep a copy as a file on your own device, and <strong>Restore backup</strong> to load it again. You can delete everything at any time from the app's "Backup and settings" tab.</p>
      </section>
      <section class="section" aria-labelledby="calls">
        <h2 id="calls" class="h2">The only thing you enter that leaves your browser</h2>
        <p><strong>Postcode lookup (optional).</strong> If you use the postcode finder, only the postcode is sent to ${extLink('https://postcodes.io/', 'postcodes.io')} to find its region. You can choose your region from a list instead, and your choice is not sent.</p>
        <p>That is the only external request the tool itself makes. No checklist details, names, addresses or dates are ever sent anywhere. There are no accounts, no payments and no sign-up.</p>
      </section>
      <section class="section" aria-labelledby="cookies">
        <h2 id="cookies" class="h2">Cookies and tracking</h2>
        <p>We use no cookies and no third-party fonts. To see how many people visit, we use Cloudflare Web Analytics, a cookie-free service that gives us anonymous, aggregate pageview counts. Its script is loaded from Cloudflare and reports page visits, such as the page address, the referring site and loading times.</p>
        <p>It does not receive your checklist or property details. Those stay in your browser.</p>
        <p>We also count, anonymously, how often features are used: for example, that the postcode checker was used, a checklist item was updated or a pack was printed. Your browser sends only the name of the feature to our own site (<code>landlordchecklist.uk/api/count</code>), at most once per feature each time you load a page. We store only a daily total per feature, in a Cloudflare database. These counts use no cookies or identifiers, and we do not store your IP address with them. They never include a postcode, a region or anything else you enter.</p>
        <p>If your browser sends the Global Privacy Control signal, we do not count your use of features.</p>
        <p>The website host may keep standard server logs (such as IP addresses) when it delivers the pages or receives a count.</p>
      </section>
      <section class="section" aria-labelledby="gov">
        <h2 id="gov" class="h2">Registering on GOV.UK</h2>
        <p>This tool does not submit anything to GOV.UK. When you register, you give your information to the official service directly. See the ${extLink(GOVUK_PRIVACY_NOTICE_URL, 'GOV.UK landlord privacy notice')}.</p>
        ${lastChecked()}
      </section>
      </div>`;
  return page(ctx, { path, title, description, entry: 'site', nav: 'privacy' }, body);
}

function appPage(ctx: SiteContext): BuiltPage {
  const path = 'app/';
  const title = `Checklist app | ${APP_NAME}`;
  const description = `Your private registration checklist for the landlord database: track what GOV.UK asks for, see your deadline and print a pack. Saved only in your browser.`;
  const body = `
      <div class="container">
        <div id="app" class="app-root app-loading" data-base="${esc(ctx.base)}">
          <h1 class="h1">Your registration checklist</h1>
          <p class="lead">Loading your checklist…</p>
          ${privacyCallout(ctx)}
          <noscript><p class="callout">The checklist app needs JavaScript. You can still read <a class="link" href="${esc(href(ctx, 'what-information-do-i-need/'))}">what information you need</a>.</p></noscript>
        </div>
      </div>`;
  return page(ctx, { path, title, description, entry: 'app', nav: 'app', bodyClass: 'app-page' }, body);
}

function page(ctx: SiteContext, meta: PageMeta, body: string): BuiltPage {
  return {
    file: meta.path ? `${meta.path}index.html` : 'index.html',
    path: meta.path,
    title: meta.title,
    description: meta.description,
    html: renderPage(ctx, meta, body),
  };
}

export function buildPages(ctx: SiteContext): BuiltPage[] {
  return [
    landingPage(ctx),
    ...REGIONS.map((r) => regionPage(ctx, r)),
    councilsIndexPage(ctx),
    ...COUNCIL_PAGES.map((c) => councilPage(ctx, c)),
    whoPage(ctx),
    informationPage(ctx),
    feePage(ctx),
    privacyPage(ctx),
    appPage(ctx),
  ];
}

export function buildSitemap(ctx: SiteContext, pages: BuiltPage[]): string {
  const urls = pages
    .map((p) => `  <url>\n    <loc>${esc(canonical(ctx, p.path))}</loc>\n    <lastmod>${SITE_UPDATED}</lastmod>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildRobots(ctx: SiteContext): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${canonical(ctx, 'sitemap.xml')}\n`;
}
