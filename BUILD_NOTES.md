# BUILD_NOTES: Landlord Register-Ready MVP

Built 21 December 2026 from SPEC.md and data/prs-reference.json (checked_date 19 December 2026).
Nothing has been deployed, published, purchased or connected to a payment account.

## Production domain (23 December 2026)

The production domain is https://landlordchecklist.uk. It is the fallback origin in `vite.config.ts` and is set, with `BASE_PATH=/`,
in the committed `.env.production`. That file takes precedence over `.env.local` in production builds, so override a single build
with shell variables, e.g. `BASE_PATH=/some-path/ npm run build`. Nothing has been deployed.

## Anonymous usage counts (26 December 2026)

- **What:** `src/lib/count.ts` sends an event name to `/api/count`; `public/_worker.js` keeps a daily total per event in D1.
  README.md ("Usage counts") has the event list, endpoints and dashboard setup. The owner must do the setup; nothing has been deployed.
- **Not in SPEC.md:** the owner asked for this later. It replaces the "no server, no analytics" statements in SPEC.md and in the older notes below.
- **Referrer:** counts are sent with `referrerPolicy: 'strict-origin'`, because the page path can name a region or council.
- **Worker exports:** only the default export, as the Workers runtime may reject other values. Tests read the event list from the source.
- **Wording:** the privacy promise, landing page callout and `/privacy/` were updated to match.

## Council pages, 404 page and SEO fixes (24 December 2026)

- **Council and city pages:** `/councils/` lists 60 pages at `/councils/<slug>/`, grouped by region. They cover every council
  area in the West Midlands, East of England and East Midlands, and the main cities and some of the larger London boroughs elsewhere.
- **Data:** `data/councils.json` holds every council area in Schedule 1 to SI 2026/1246, taken from the saved copy in
  `../sources/`, plus one row per page. It holds no dates or fees: those come from `prs-reference.json` through the region.
  `src/lib/councils.ts` throws at build time if a row names an unknown area, and tests compare the areas with `council_areas_summary`.
- **Cities:** Cambridge, Chelmsford, Norwich and Oxford are not in the Schedule by name. Their pages say which county council area they are in.
- **Not from the Schedule:** which areas are "nearby", which county each of the four cities is in, and mentions of areas the
  Schedule does not list (such as Greater Manchester) are general geography, written by hand.
- **404:** `public/404.html` is copied to `dist/` and the build then adds the hashed stylesheet, base path and CSP. Its header
  and footer are a copy of the ones in `src/site/layout.ts`; a test fails if they drift. It is `noindex`, and is not in the sitemap or precache.
- **Sitemap:** `<lastmod>` is `SITE_UPDATED` in `src/config.ts`. Change it when page content changes. The "Information last
  checked" date is separate and still comes from `checked_date`.
- **Also:** IndexNow key file in `public/`, new home page title and description, BreadcrumbList data on the two guide pages,
  and a source code link in the footer.
- **Fee page:** the "First-property fee by region" table shows the estimated fee on each region's opening date and deadline, using `proRataFee`.
- **Who must register page:** `/do-i-need-to-register/` (`whoPage` in `src/site/pages.ts`) covers joint landlords, partnerships,
  companies and landlords abroad, HMOs, empty properties, the exception and other nations, all from `prs-reference.json`.
  It replaces the list on `/what-information-do-i-need/`, which keeps `id="who"` for old links. The home, region and council
  pages link to it. It leaves out lodgers, holiday lets and letting to family because the data does not cover them.
- **No more pages for now:** add none until Search Console shows impressions or indexing data.
- **Offline:** council pages are precached like the region pages, which adds about 350 KB (compressed) to the first visit.

## Statutory citation links (22 December 2026)

Every citation ("Sch 3 Pt 2 para 11(a)") links to that paragraph of SI 2026/1246 on legislation.gov.uk, in the checklist,
the pack and the tables on `/what-information-do-i-need/` (where the Schedule and Part names in the headings and intro are
linked too). The logic is in `src/lib/citations.ts`; the base URL comes from the data file's SI source.

- **Paragraph:** `https://www.legislation.gov.uk/uksi/2026/1246/schedule/<S>/paragraph/<N>/made`
- **Sub-paragraph:** the same URL plus `#schedule-<S>-paragraph-<N>-<letter>`
- **Schedule or Part:** `/schedule/<S>/made`, `/schedule/3/part/<P>/made`
- Schedule 3 paragraphs are numbered continuously (Part 1 is 1 to 7, Part 2 is 8 to 17), so paragraph URLs leave out the Part.
- The owner supplied these formats after checking all 39 citations live. The automated tests check the URLs' form, not the live site.
- Text that isn't a recognised citation, or names a paragraph outside those ranges, is shown as plain text and not linked.
- Links open in a new tab with `rel="noopener noreferrer"`. The site makes no request to legislation.gov.uk unless one is clicked.
- In print, citations are plain dark grey text. They are exempt from the print rule that adds URLs after external links.

Tests are in `tests/citations.test.ts`.

## Structured checklist inputs (21 December 2026)

Fixed-choice fields are now dropdowns, counts and rent are number boxes, and dates keep their native pickers. Input metadata lives in `INPUTS` / `NOTES` in `src/lib/checklist.ts`.

- **Dropdowns** (blank "Select…" first): l_org_type, l_rep_capacity, p_ownership_type, p_dwelling_type, p_let, t_licence, t_epc, t_mees, t_rent_bills, t_furnished. The chosen option text is stored in `ItemState.value`.
- **Other**: on the four dropdowns with Other, a "Specify other (optional)" box appears. Stored as `value: "Other"` or `"Other: <detail>"`, so CSV, pack and backups need no extra field.
- **Older free text** is never rewritten on load. With Other: shown as Other with the text in the box. Without Other: shown as an extra selected option "<text> (saved earlier)". For t_licence, t_rent_bills and t_epc, choosing a preset moves the old text into the note if the note is empty.
- **Notes**: new optional `ItemState.note` (validated in backups; schema version unchanged because the field is additive) for t_licence ("Licence number or note"), t_rent_bills ("Which bills?") and t_epc ("EPC certificate number", added because the GOV.UK item asks for the EPC number). The CSV has an extra note column for these three items.
- **Numbers**: p_bedrooms, t_occupants, t_households (whole numbers) and t_rent (£ prefix, "per month"; pence allowed). A saved value that is not a plain number (e.g. "£950 monthly") is shown in a text box with a hint until it is replaced. The CSV and pack show rent as "£950 per month".
- **Dates**: t_gas_issue, t_eicr_date and t_tenancy_start were already native date inputs and still feed the certificate dashboard. Their text box is relabelled "Note (optional)".
- Tests: `tests/inputs.test.ts` and `tests/inputs.dom.test.ts`. happy-dom misreports `select.value` for options parsed with `selected`, so the DOM tests read `option[selected]`.

## Redesign: "Quiet warm editorial / paper" (21 December 2026)

The owner picked Concept 1 (`../design-concepts/concept-1.html`), with every terracotta accent swapped for forest green.

- **Design system** (`src/styles/main.css`, Tailwind `@theme` tokens): warm paper `#F6F2EA` with a faint 48px grid, cards
  `#FCFAF6`, ink `#1C1B19`, muted stone `#6B655D`, accent forest `#1E4D3B` / `#2A634D`, sage tint `#EBF2EE`. Local serif
  display stack ("Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia) and a system sans stack. There are
  no web fonts and no external requests, and the CSP is unchanged. Pill buttons and tabs, 16px-radius cards, `<details>` FAQs with +/–.
- **No orange anywhere:** focus ring, favicon, brand mark, badges and print are all forest/ink/stone. Warnings
  (postcode not found, "Not ready yet", "Sensitive", certificates due in 30/90 days) use a stone tint, a firm outline and
  an icon or text label ("!", "◷"), so colour is never the only cue. Errors and expired certificates use a deep red with "✕"/"!".
- **Landing page** cut to: centred hero with the live postcode finder and the offline region dropdown; a **Gantt
  timeline** of the 9 regions (md and up) with month axis, region links, "Open now"/"Closed" labels and a JS-placed
  "Today" marker (`src/lib/timeline.ts`); stacked region cards with a short status tag on phones; a checklist preview card
  (the app's 5 sections and when each is due) and a £65 fee card; 6 collapsible "Good to know" items; a CTA with the
  free feature list as chips; and the sources in a collapsed `<details>`. "How it works", the long intro and the GOV.UK
  group lists were removed from the landing page (they still appear on the region and information pages).
- **Region pages:** a large-type facts card, council and fee cards side by side, the GOV.UK groups as collapsible items,
  the same timeline (current region outlined, `aria-current`) instead of the old table, and previous/next region links.
- **Header/footer:** a slim header with a pill "Open the checklist" button, and a compact footer. The legal note, the
  independence statement, both GOV.UK links and "Information last checked: 19 December 2026" are unchanged on every page and pack page.
- **App:** markup unchanged apart from the shared classes; it picks up the new tokens (pill tabs, paper cards, forest meters).
- **Print:** black on white with no grid. The timeline is replaced by region cards (3 per row) and the pack is unchanged (checked: 2 A4 pages for 1 property).
- **Tests:** `tests/dist.test.ts` now checks the timeline + cards, the landing `<details>` FAQs and the fee card;
  new `tests/design.test.ts` fails on any orange/amber/yellow utility, the concept's terracotta hex values or the old
  amber focus colour in `src/`, the favicon or the built CSS/HTML, and on external fonts; new `tests/timeline.test.ts`.
  `scripts/smoke-e2e.mjs` now expects the timeline instead of the table and expands the collapsed sections before ticking items.
- **Results:** `npm run typecheck` 0 errors; `npm test` **14 files, 183 tests passing**; `npm run build` with no warnings,
  and all 9 `dist/regions/<slug>/index.html` pages present. In headless Chrome every page has 0px horizontal overflow
  at 360–430px and 1280px, and all smoke checks pass against the live postcodes.io.

## Redesign: "Plain service" (23 December 2026)

The owner replaced the "quiet warm editorial / paper" look above with a plainer one, so the site reads as a
straightforward public-information page. Nothing the site does has changed: same pages, same finder, same checklist,
same data, same storage.

- **Design system** (`src/styles/main.css`): white page, ink `#111111`, body grey `#333333`, one accent (forest
  `#1E4D3B`, unchanged) and a pale grey `#F3F3F3` for panels and the footer. One typeface, **Atkinson Hyperlegible Next**
  (made for low-vision readers, OFL-1.1), bundled from the `@fontsource-variable/atkinson-hyperlegible-next` dev
  dependency and served from `/assets/`; nothing is fetched from a font CDN and the CSP is unchanged. Body text is 18px
  (`html { font-size: 112.5% }`). Sections are separated by a 3px rule instead of cards; buttons and inputs have 4px
  corners and 2px borders; labels such as "Needed at registration" are plain text, not pills.
- **Removed:** the paper grid, the serif display type with an italic accent word, the centred hero, the uppercase
  line above headings, pill buttons and tabs, the tick chips, decorative arrows on links, the coloured left border on
  done items (now a tick before the label) and the padlock emoji in the sensitive-item note.
- **Landing page:** left-aligned. The heading is now "Find your landlord registration deadline"; the postcode box has a
  visible label and the hint sits above it (no placeholder). FAQs are one column of native `<details>`. The closing
  section is "Get your details together before you register" with the free feature list as a two-column bullet list.
- **Service worker:** the Latin font file is precached with the pages; the Latin Extended subset is cached on first use.
- **Tailwind note:** Tailwind generates its own `container` utility for that class name, and utilities beat the
  components layer, so the page width is set by an unlayered `.container` rule at the end of the components.
- **Tests:** no test changed. `tests/design.test.ts` still guards the forest accent, the ban on orange/amber and the ban
  on external fonts.

## v1 is free (changes made 21 December 2026)

The owner decided to launch v1 **completely free** to test traffic and traction before adding any paid tier.
The £17 "Register-Ready Plus" tier and Lemon Squeezy licensing have been removed:

- **All features are unlocked by default:** unlimited properties and the portfolio overview, the certificate expiry
  dashboard, the printable GOV.UK-aligned pack, CSV export and JSON backup/restore.
- **Removed UI:** the "Free and paid" pricing comparison on the landing page (replaced by an "Everything is free"
  feature list), Plus/Free badges, "(Plus)" tab labels, locked views, the upgrade panel, the Buy / "Coming soon" button,
  the licence-key form, "Move licence to another device" and the demo unlock toggle. The `#upgrade` view no longer exists
  (old links fall back to the checklist). "How it works" step 3 no longer says "Paid users can print a pack".
- **Removed code and config:** `src/lib/licence.ts` and `tests/licence.test.ts` are deleted. `src/config.ts` now only has
  `APP_NAME` (no `PRICE_GBP`, Lemon Squeezy IDs/URL, licence instance name, `FREE_PROPERTY_LIMIT` or demo flag).
  `VITE_DEMO_UNLOCK` is gone from `.env.example` and `src/vite-env.d.ts`. `AppDeps` no longer has `demoEnabled` or `checkoutUrl`.
  `AppData.settings` (which only held `demoUnlock`) was removed; older saved data and backups that still contain it load fine
  (the field is ignored). The `lrr_licence` key is no longer read or written.
- **Privacy:** `/privacy/` now says the only thing that leaves the browser is the optional postcode lookup to postcodes.io.
  There are no Lemon Squeezy calls, no accounts, no payments, no cookies and no analytics. The CSP `connect-src` is now
  `'self' https://api.postcodes.io` (api.lemonsqueezy.com removed). The service worker comment no longer mentions licensing.
- **JSON-LD** `WebApplication` offer is £0, "Free to use, with no account".
- Unchanged: the not-legal-advice note, the independent-tool statement, both GOV.UK links and "Information last checked:
  19 December 2026" on every page and every printed pack page. `data/prs-reference.json` is untouched.

## Collapsible checklist sections and blocked-storage fix (21 December 2026)

- **Collapsible sections** (`src/app/app.ts`): each section header is an `<h3>` containing a `<button>` with
  `aria-expanded`/`aria-controls`, the title, the timing badge, "X of Y done (Z%)" and a chevron. The panel uses the
  `hidden` attribute. An "Expand all / Collapse all" toggle sits above the sections. Each section name in the
  Completeness sidebar is now a button that opens that section, scrolls to it (smooth unless
  `prefers-reduced-motion: reduce`) and moves focus to its header button.
- **Default and remembered state:** the first time a property is shown in a visit, only its first incomplete section
  is open (N/A counts as done; the first section if all are complete). Open/closed state is then kept **in memory per
  property for the session** (not saved to localStorage), so ticking a status, typing a note or switching away and back
  keeps it. A new visit, restoring a backup or deleting all data starts from the default again. Re-renders already
  restore focus by element id.
- **Print:** collapsed panels print expanded (a print rule in the base layer, because Tailwind's preflight
  `[hidden] { display: none !important }` would otherwise win); the chevron and toolbar are hidden. The pack is unchanged.
  Checked in headless Chrome: 0px overflow at 360px and 1280px, and every panel visible under print media.
- **Blocked localStorage:** `resolveStorage()` in `src/lib/store.ts` reads `window.localStorage` and writes/removes a probe
  key inside one `try`. If any step throws it returns an in-memory store and the "Your browser is blocking local storage"
  warning, passed to the app as `AppDeps.storageWarning`. Previously the fallback swapped in memory storage before
  `loadData` could see the error, so the warning never showed (and a throwing `localStorage` getter crashed `browserDeps`).
- **Tests:** `tests/sections.dom.test.ts` (13 tests) covers default state, toggling, expand/collapse all, the sidebar
  link, state surviving inputs and re-renders, per-property state, the print rule, and the warning when the
  localStorage getter or `setItem` throws. Results: typecheck 0 errors, **12 files, 175 tests passing**, build with no warnings.

## Local-only privacy callout on the landing page (21 December 2026)

The owner asked for the landing page to say that everything stays local. A **trust bar** now sits in the hero, directly
below the postcode finder and region dropdown (above the fold at 1440×900). It is a sage, forest-bordered pill (a
rounded box on phones) with an inline SVG lock icon (no external assets) and reads:

> **100% local in your browser: no cloud, no servers, no account.** Your checklist and details never leave this device. How privacy works

"How privacy works" links to `/privacy/`. The wording lives in `LOCAL_ONLY_LEAD` / `LOCAL_ONLY_DETAIL` in
`src/site/notice.ts`; markup is `localOnlyCallout()` in `src/site/pages.ts`; styles are `.trust-bar` / `.trust-icon` in
`src/styles/main.css`. It deliberately says the *checklist and details* never leave the device, so it stays consistent
with the finder caption ("Only the postcode is sent, to postcodes.io, to look up the region.") and with `/privacy/`.
The old duplicate privacy line under "Ready in an evening" was removed so "How privacy works" appears once on the page.
A colon is used rather than an em dash, matching the rest of the UI copy. New test in `tests/dist.test.ts` checks the
callout text, icon, `/privacy/` link and placement. Headless Chrome at 1440, 360 and 320px: 0px horizontal overflow.

## Mobile fix: "Registration deadlines by region"

On phones the four-column table was cramped. `regionTable()` in `src/site/pages.ts` (used on the landing page and every
region page) now renders the same data twice: a list of **stacked cards** (region link as a heading, then Opens /
Deadline side by side and Status below, as a `<dl>`) shown below the `md` breakpoint, and the **full table** from `md`
(768px) up. Only one is displayed at a time, and the other is `display: none`, so screen readers don't hear it twice.
Dates in the table don't wrap (`nowrap`). Print always uses the table. Status text is filled in by the same
`[data-status]` script for both. In headless Chrome at 360, 375, 390 and 430px the landing page has **0px horizontal
overflow**, and at 768px and 1280px the table shows cleanly.

## How to run

Requires Node 20+ (built and tested on Node 24).

```bash
npm install
npm run dev          # development server
npm run typecheck    # tsc --noEmit (strict)
npm test             # Vitest: unit, DOM and dist/ checks (builds dist/ first if it is stale)
npm run build        # typecheck + production build to dist/
npm run preview      # serve dist/ locally
npm run check:dist   # just the dist/ assertions
```

Optional real-browser smoke test: `scripts/smoke-e2e.mjs` (see the header comment; serve `dist/` on port 4174, then
`npm i --no-save puppeteer-core` and point it at a local Chrome). It sends only the SPEC's sample postcodes to api.postcodes.io,
and also checks the landing page for horizontal overflow at 360/390/430px.

### Environment variables (see `.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SITE_URL` | `https://landlordchecklist.uk` | Public origin for canonical URLs, Open Graph and sitemap.xml. Set in `.env.production`. |
| `BASE_PATH` | `/` | Vite base path, e.g. `/landlord-register-ready/` for a GitHub Pages project site. |

## What was built

**Stack:** Vite 8 + TypeScript 7 (strict, plus `noUncheckedIndexedAccess`) + Tailwind CSS 4, vanilla TS, no runtime dependencies.
Static output in `dist/`, suitable for Cloudflare Pages or GitHub Pages. No backend, accounts, cookies, analytics, CDN scripts or web fonts.

**Facts:** every date, fee, penalty, rule, required-information item, source and postcode note is imported from
`data/prs-reference.json` through `src/lib/reference.ts` (typed, checked against an interface at compile time). The data file is unchanged.

### Public pages (prerendered static HTML)
`src/site/pages.ts` renders each page to HTML at build time. A small Vite plugin in `vite.config.ts` writes them as
multi-page entries, so `dist/` holds complete HTML that needs no JavaScript to read:

- `/` landing: postcode finder + region dropdown, all 9 regions with live status (cards on phones, a table from md up), how it works, "Everything is free" feature list, FAQ, sources.
- `/regions/<slug>/` ×9: unique title/description ("<Region> landlord registration deadline: <date>"), dates, client-side countdown, status, council areas, the GOV.UK-grouped checklist, fee examples for that region, FAQ, links to neighbouring regions and GOV.UK.
- `/what-information-do-i-need/`: GOV.UK groupings and every regulation item (Schedules 2 and 3) with references.
- `/do-i-need-to-register/`: who must register, the exception and the penalties (added 24 December 2026).
- `/landlord-database-fee/`: £65 fee, pro-rata formula, GOV.UK's official examples next to our calculator's results, and an interactive calculator.
- `/councils/` and `/councils/<slug>/` ×60: council and city deadline pages (added 24 December 2026).
- `/privacy/`: local-only storage and the one optional external call (postcode lookup).
- `/app/`: the checklist app.
- `sitemap.xml` (all 76 pages), `robots.txt`, canonical tags, Open Graph tags, FAQPage / WebApplication / BreadcrumbList JSON-LD.
- Every page footer has the "not legal advice" note, the independent-tool statement, both GOV.UK links and "Information last checked: 19 December 2026".

### Features (all free)
- **Deadline finder** (`src/lib/postcode.ts`, `src/lib/regions.ts`): normalises input, GETs postcodes.io, matches regions case-insensitively against name, postcodes.io name and `name_aliases` (also `&` = "and"). Handles 404/terminated postcodes, Scotland/Wales/NI (with each nation's scheme link), other non-England postcodes, invalid input and network failure. The region dropdown always works offline. The result card shows opening date, deadline (before midnight), days remaining from the user's local date and status (Opens on … (you can register early) / Open now / Deadline passed), plus the early-registration note.
- **Guided checklist** (`src/lib/checklist.ts`): 39 rows built from `regulation_items` (19 landlord + 7 at entry + 13 within 28 days), in sections Your details / Property details / Ownership and management / Tenancy and occupancy / Safety and certificates. GOV.UK wording is shown where the data has it, with the regulation wording and reference underneath. Statuses: Not started / Have it / Not applicable / Delegated to agent (the last only where `agent_can_provide`). Conditional items default to Not applicable. Individual vs organisation is asked once and the other set is hidden. Landlord details are entered once and shared by all properties. Sensitive items (date of birth, home address) nudge the user to tick rather than type. Values are never required.
- **Completeness meter:** overall, needed-at-registration, within-28-days and per-section, ignoring N/A; "Delegated to agent" counts as done; "Ready to register" when every applicable at-entry item is done.
- **Storage** (`src/lib/store.ts`): localStorage key `lrr_data` with `schemaVersion` and a migration hook; autosaves on change. Unreadable data is kept under a separate key rather than deleted.
- **JSON backup/restore:** validated (app id, schema version, statuses, dates, regions, ids, sizes), with a confirmation before overwriting. Invalid files are rejected with a message and nothing changes.
- Unlimited properties and a portfolio overview (region, deadline, status, completeness, worst certificate status).
- Certificate expiry dashboard (`src/lib/certificates.ts`): gas (issue date plus a suggested next check 12 months later, labelled as a suggestion), EICR expiry or EIC issue date, EPC expiry, licence expiry. Statuses Expired / Due within 30 days / Due within 90 days / OK, sorted soonest first, with the 28-day update reminder.
- Printable pack (`src/app/pack.ts` + `@media print`): a landlord page plus one A4 page per property in GOV.UK's groups and order, with the region deadline, fee note, 28-day note, not-legal-advice note, independent statement and last-checked date. Printing hides navigation and buttons, prints black on white, and shows URLs after links. Verified in headless Chrome: 2 properties gave exactly 3 pages.
- CSV export (`src/lib/csv.ts`): one row per property, and status / value / date columns for every checklist item. UTF-8 BOM, RFC 4180 quoting, CRLF line endings.

### Privacy and security
- The only outbound request is the optional postcode lookup to api.postcodes.io, sent with `credentials: 'omit'` and no referrer.
- A Content-Security-Policy meta tag in production limits `connect-src` to `'self'` and api.postcodes.io. `public/_headers` adds security headers on Cloudflare Pages.

## Test results (final run, free v1, 21 December 2026)

- Latest run (after the local-only callout): `npm run typecheck` 0 errors; `npm test` **14 files, 184 tests, all passing**; `npm run build` succeeds with all 9 region pages in `dist/regions/`. (The figures below are from the earlier free-v1 run.)

- `npm run typecheck` (`tsc --noEmit`): **0 errors**.
- `npm test`: **11 files, 161 tests, all passing**. (Down from 183: the licence, paywall and demo tests were removed with the feature, and new free-v1 tests were added.) They cover:
  - all 9 region windows against the SPEC table, and case-insensitive and alias matching ("Yorkshire and The Humber")
  - status and days remaining before opening, on the opening day, during the window, the day before the deadline, on the deadline, after it, and across a clock change
  - postcode handling for every verified sample, B1 1AA, EH1 1YZ, CF10 1EP and BT1 5GS (mocked fetch)
  - pro-rata fees of £5.34 and £39.60 and every official example in the data
  - checklist counts and completeness, including N/A and the agent status
  - CSV escaping, checked by round-tripping through a parser
  - backup/restore round trip and 11 kinds of invalid file
  - certificate statuses
  - config holds no price, payment or licence settings
  - static source checks: only the postcode module makes requests, no API hosts are hard-coded, and there is no Lemon Squeezy, licence-key, `PRICE_GBP`, demo-unlock or "Register-Ready Plus" code
  - happy-dom tests of the app, **all unlocked by default**: multiple properties and the portfolio overview, the certificate dashboard, the print pack (legal notes on every page), CSV download, a multi-property restore, legacy saved data that still has a `settings.demoUnlock` field, no paid-tier wording or licence UI in any view, meter, reload persistence, no checklist data in requests, no duplicate ids, labelled controls
  - dist/ checks: all 14 pages present; unique titles, descriptions and canonicals; sitemap; the legal notes on every page; a CSP of `connect-src 'self' https://api.postcodes.io` only; the region cards and table on the landing and region pages; **no "Plus", "£17", "licence key", "lemonsqueezy", "upgrade" or "coming soon" in any built page, asset, `sw.js`, `sitemap.xml` or `_headers`**; the service worker; and a build with a non-root base path
- `npm run build`: **succeeds with no warnings**. `dist/` contains `index.html`, `app/index.html`, `regions/<slug>/index.html` for all 9 slugs, the two answer pages, `privacy/`, `sitemap.xml`, `robots.txt`, `sw.js`. A grep of `dist/` for paid-tier wording finds nothing.
- **Real browser (headless Chrome, production build served on port 4174):** all 27 smoke checks in `scripts/smoke-e2e.mjs` pass against the live postcodes.io:
  - B1 1BB gives West Midlands, opens 15 December 2026, deadline 14 March 2027
  - LS1 4AP gives Yorkshire and the Humber
  - B1 1AA gives the not-found message and focus moves to the dropdown
  - the three other-nation postcodes show the right scheme links
  - the dropdown works offline, and a network failure falls back to it
  - at 360, 390 and 430px the region cards show, the table is hidden and there is 0px horizontal overflow; at 1280px the table shows
  - data persists across a reload
  - a second property can be added for free
  - the certificates, pack and settings views are unlocked with no paid-tier wording
  - the only external origin contacted is api.postcodes.io
  - the app and region pages reload offline after the first visit
- Lighthouse was not re-run for v1 (earlier MVP run: 100 across the board on the landing page).

## Deviations and judgement calls

1. **Offline support uses a service worker** (`sw.js`, generated at build time with a precache list), so "works offline after first load" holds even on a reload. It only handles same-origin GET requests; postcode lookups always go to the network.
2. **v1 is free:** there is no licence, so nothing about payment is stored. A JSON backup is all a user needs to move to another device.
3. **One landlord per browser.** A family member helping several relatives would need a separate browser profile, or a backup per landlord.
4. **Responsive region table:** the region data is rendered as both cards (phones) and a table (md and up), and CSS shows one of them. This duplicates about 3 KB of HTML per page, but it avoids a CSS-only "table as cards" hack that can strip table semantics in some screen readers.
5. **"Delegated to agent"** is only offered on items marked `agent_can_provide` (all Part 2 items except the two conditional EPC items), matching the GOV.UK agent guidance in the data.
6. **CSV formula-injection guard:** values starting with `=`, `@`, a tab or a carriage return, or `+`/`-` followed by non-numeric text, are prefixed with `'`. Phone numbers like `+44 …` and plain negative numbers are left alone.
7. **Fee estimates** (region pages, pack, calculator) assume a *first* property, because GOV.UK ties renewal to your first registration. The page says this. `proRataFee()` accepts a first-registration date for later properties.
8. **JSON-LD `WebApplication` advertises a single free offer (£0).**
9. **Region countdowns** are filled in by JavaScript from the visitor's local date. The static HTML already contains both dates, so content is complete without JavaScript.
10. **Help text** for each checklist item is UI copy I wrote, deliberately free of new facts (see `HELP` in `src/lib/checklist.ts`). Worth a quick read by the owner.
11. **Section placement** of dwelling items (e.g. EPC and MEES under "Safety and certificates") is a presentation choice in `src/lib/checklist.ts`. The pack uses the GOV.UK group titles from the data.
12. **Generated HTML entries.** The prerender plugin writes the page HTML into the project root (`index.html`, `app/`, `regions/`, …) because Vite multi-page builds need the entries on disk. They are regenerated on every dev/build run and are git-ignored. Edit `src/site/`, not those files.
13. **Build mode gotcha:** a `vite build` run with `NODE_ENV` set to anything other than `production` (for example from inside Vitest) produces a development build with no service worker. `npm run build` is unaffected. The dist tests force `NODE_ENV=production` and assert the output is a production build.
14. **TypeScript 7** (the current stable `typescript` package) is used. If tooling needs TS 5.x, the code has no TS-7-specific syntax.

## Data file

`data/prs-reference.json` was not modified. I found no inconsistencies: the counts (19 + 7 + 10 = 36 items as 39 rows), the official fee examples (independently reproduced: £5.34 and £39.60), and the dates all match SPEC.md section 3. The postcodes.io response shapes in `postcode_lookup` also matched the live API for B1 1BB, B1 1AA (404 with `terminated`), LS1 4AP, EH1 1YZ and BT1 5GS on 21 December 2026.

## What the owner must supply or decide (nothing here has been done)

1. **No payment setup is needed for v1.** If a paid tier is added later, it will need new code: the old licence module was removed rather than left dormant.
2. **Hosting:** choose Cloudflare Pages (build command `npm run build`, output `dist`; `_headers` is honoured) or GitHub Pages (set `BASE_PATH=/<repo>/` if it's a project site).
3. **Domain:** `VITE_SITE_URL` is set to https://landlordchecklist.uk. The owner still needs to point the domain at the chosen host.
4. **Content review:** check the help text and FAQ wording, and re-check facts against GOV.UK before launch (`checked_date` drives every "last checked" line).
5. Optional: an Open Graph image and a support contact address.

## File map

```
data/prs-reference.json      facts (unchanged)
src/config.ts                site configuration (app name and feedback email; v1 is free)
src/lib/                     pure logic: reference, dates, regions, postcode, fees, checklist, store, csv, certificates, sw-template, register-sw
src/site/                    prerendered page templates, layout, footer notice, finder result cards
src/app/                     checklist app (app.ts) and printable pack (pack.ts)
src/entries/                 site.ts (public pages) and app.ts (/app/) browser entries
src/styles/main.css          Tailwind + component classes + print CSS
vite.config.ts               multi-page prerender plugin, sitemap/robots, CSP, service worker
tests/                       Vitest suites (unit, DOM via happy-dom, dist/)
scripts/smoke-e2e.mjs        optional real-browser smoke test
```
