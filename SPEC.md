# Landlord Register-Ready: MVP specification

Status: spec only. No application code has been written yet. Claude Code builds the app from this file and from data/prs-reference.json.
Data checked: 19 December 2026 against GOV.UK, SI 2026/1246, Kamma and prsfee.co.uk.

## 1. Product in one line
A private, in-browser organiser that helps private landlords in England find their region's PRS Database ("Register your rental property") deadline, gather everything GOV.UK asks for, and print a registration pack.

## 2. Target user and positioning
- **Who:** private landlords in England, mostly with 1–5 properties, who keep certificates and tenancy details scattered across email, PDFs and folders. Secondary: small portfolio landlords and family members helping a relative.
- **Job to be done:** "When is my deadline, what do I need to gather, and what's still missing?"
- **Positioning:** "Get register-ready for the landlord database. Find your region's deadline, tick off everything GOV.UK asks for, and print a pack to take to the registration." Calm, practical, trustworthy.
- **Language:** British English throughout (organise, licence as noun, colour). Dates shown as "14 March 2027". Currency as "£17".
- **Not affiliated:** state clearly in the footer and on every page that this is an independent tool, not a government service, and does not submit anything to GOV.UK.
- **"Not legal advice" note** (footer of every page, and on the printed pack):
  > This tool helps you organise information. It is not legal advice and is not affiliated with GOV.UK or MHCLG. Rules and dates can change. Always check the official guidance: [Register your rental property](https://www.gov.uk/register-your-rental-property) and [guidance for landlords](https://www.gov.uk/guidance/register-your-rental-property-service-guidance-for-landlords). Information last checked: 19 December 2026.
- **Privacy promise** (prominent): "Your details stay in your browser. We have no accounts and no server, and nothing you type is sent to us." The only network calls are the postcode lookup (postcode only, to postcodes.io) and licence-key checks (licence key only, to Lemon Squeezy).

## 3. Verified facts the app must use
All figures come from data/prs-reference.json. Do not hard-code facts elsewhere; import that file.

| Region | Opens | Deadline (before midnight) |
|---|---|---|
| West Midlands | 15 Dec 2026 | 14 Mar 2027 |
| East of England | 15 Jan 2027 | 14 Apr 2027 |
| East Midlands | 15 Feb 2027 | 14 May 2027 |
| South East | 15 Mar 2027 | 14 Jun 2027 |
| Yorkshire and the Humber | 15 Apr 2027 | 14 Jul 2027 |
| North West | 15 May 2027 | 14 Aug 2027 |
| North East | 15 Jun 2027 | 14 Sep 2027 |
| London | 15 Jul 2027 | 14 Oct 2027 |
| South West | 15 Aug 2027 | 14 Nov 2027 |

- You can register before your region's start date, but not after its deadline.
- Fee: £65 per property per year, no VAT. Pro-rated during the rollout so days before 15 Nov 2027 are not charged (official examples: £5.34 if registering on 15 Dec 2026, £39.60 on 25 Jun 2027). No fee for landlord registration or for updates. No fee exemptions found.
- Penalties: up to £7,000 for not registering; up to £40,000 or prosecution for false or misleading information or repeated breaches.
- Tenancy and safety details (Schedule 3 Part 2) can follow within 28 days of registering the property.
- Exception: supported exempt accommodation tenancies (s12 Supported Housing (Regulatory Oversight) Act 2023) do not need to register.
- Required information: 36 regulation items (19 landlord + 7 property at entry + 10 tenancy/safety within 28 days), shown as 39 checklist rows.

## 4. Free tier
1. **Postcode / region deadline finder**
   - Input: property postcode, plus a "choose region instead" dropdown listing the 9 regions.
   - Lookup: GET https://api.postcodes.io/postcodes/{postcode} (free, no key, CORS *). Normalise input (trim, uppercase, collapse spaces). Use result.region and result.country.
   - Match region names case-insensitively against name and name_aliases (postcodes.io returns "Yorkshire and The Humber").
   - Result card: region, "Registration opens", "Deadline (before midnight)", days remaining until the deadline (computed from the user's local date), and a status: "Opens on <date> (you can register early)", "Open now", "Deadline passed".
   - Note under the result: GOV.UK says you can register before your region's start date.
   - Edge cases: 404 (unknown or retired postcode, e.g. B1 1AA) gives "We couldn't find that postcode. Check it or choose your region." Non-England postcodes (country is Scotland, Wales or Northern Ireland) get a short note that this database is for England, with links to that nation's scheme. Network failure falls back to the region dropdown.
   - Shows the region's checklist link and a CTA to start the free checklist.
2. **One-property guided checklist with completeness meter**
   - Sections follow GOV.UK groupings: Your details (individual or organisation), Property details, Ownership and management, Tenancy and occupancy, Safety and certificates. Build items from required_information.regulation_items; show GOV.UK wording where govuk_wording exists.
   - Each item: label, short help text, status (Not started / Have it / Not applicable / Delegated to agent, where the agent can provide it), optional value or note, and an optional date for certificates.
   - Conditional items (conditional: true) default to "Not applicable" until the user says they apply, and are excluded from the meter while N/A. Organisation vs individual: ask once; hide the other set.
   - Landlord details are entered once per landlord, property details per property.
   - Completeness meter: percentage of applicable items marked "Have it" or "Delegated to agent", shown overall and per section, plus "Ready to register" when all "at entry" items are done. Clearly label Part 2 items as "can follow within 28 days".
   - Sensitive-data nudge: for items marked sensitive (date of birth, home address), suggest ticking "Have it" rather than typing the value. Never require values.
3. **Local browser storage**: everything saved in localStorage (key prefix lrr_), with a schema version for future migrations. Autosave on change. Works offline after first load.
4. **JSON backup / restore**: "Download backup" exports all app data as a JSON file; "Restore backup" imports it after validating the schema and asking before overwriting. Free for everyone.
5. Free tier limit: 1 property. Trying to add a second shows the paid upgrade panel (see 5.5).

## 5. Paid tier (£17 one-time; configurable £15–£19)
Everything in Free, plus:
1. **Unlimited properties**, with a portfolio overview: each property's region, deadline, completeness and certificate status.
2. **Certificate expiry dashboard**: gas safety record (show issue date and a suggested next check 12 months after issue, labelled as a suggestion), EICR expiry / EIC issue date, EPC, and any licence expiry the user enters. Status: expired, due within 30 days, due within 90 days, OK. Sorted by soonest. Reminder text: GOV.UK says changes, including expired certificates, must be updated within 28 days.
3. **Printable GOV.UK-aligned registration pack**: one page per property (plus a landlord-details page), laid out in the same order and groupings as GOV.UK asks for them, with the region's deadline, the fee note, the 28-day note, the "not legal advice" note and "Information last checked". Implemented with window.print() and clean print CSS (@media print: hide navigation and buttons, A4 page size, page breaks between properties, black text on white, URLs shown for links). No PDF library needed.
4. **CSV export**: one row per property, one column per checklist item (status, value, date), UTF-8 with BOM so Excel opens it correctly, values escaped per RFC 4180.
5. **Upgrade panel**: lists paid features, shows the price from config, a "Buy" button linking to the Lemon Squeezy checkout URL from config, and "Already bought? Enter your licence key".

### 5.1 Pricing and payments config
Single config module (e.g. src/config.ts):
- PRICE_GBP = 17 (allowed range 15–19)
- LEMONSQUEEZY_CHECKOUT_URL = "" (placeholder until the user creates the product)
- LEMONSQUEEZY_STORE_ID = null, LEMONSQUEEZY_PRODUCT_ID = null (optional checks once known)
- DEMO_UNLOCK_ENABLED: true in development builds, false in production builds unless VITE_DEMO_UNLOCK=true
- While the checkout URL is empty, the Buy button is replaced by "Coming soon" and the demo unlock (if enabled) is the only way to test paid features.

### 5.2 Lemon Squeezy licence-key activation (client-side, no backend, no API secret)
Verified 19 Dec 2026: the licence endpoints send access-control-allow-origin: * and accept POST, so they can be called from a static site. Use Content-Type: application/x-www-form-urlencoded and Accept: application/json.
- **Activate:** POST https://api.lemonsqueezy.com/v1/licenses/activate with body license_key=<key>&instance_name=<browser label, e.g. "Landlord Register-Ready browser">. Success returns activated: true, instance.id, license_key.status, and meta.store_id / meta.product_id.
- **Validate on load:** POST https://api.lemonsqueezy.com/v1/licenses/validate with license_key and instance_id. If offline, keep the last known good state (grace), and re-check when online.
- **Deactivate ("Move licence to another device"):** POST https://api.lemonsqueezy.com/v1/licenses/deactivate with license_key and instance_id.
- Store in localStorage: licence key, instance id, last validated time, status. Never send the key anywhere except Lemon Squeezy.
- If store/product IDs are configured, reject keys whose meta doesn't match.
- Treat status "expired" or "disabled", or valid: false, as locked, with a clear message. Paid data already entered is never deleted when locked; it stays viewable but paid actions are locked.
- Errors: show friendly messages for invalid key, activation limit reached, and network failure.
- Honest limitation: client-side checks can be bypassed. That is acceptable for a £17 utility.

### 5.3 Demo unlock
When DEMO_UNLOCK_ENABLED, show a small "Demo: unlock paid features" toggle (clearly marked demo) in settings. It must not appear in production builds by default.

## 6. Pages and SEO structure
Static, prerendered HTML for every public page (so search engines see full content without running JavaScript). Use a Vite multi-page build (one HTML entry per page) or a prerender plugin.
- / : landing page with the postcode deadline finder, the checklist CTA, how it works, free vs paid comparison, FAQ, sources and "last checked" date.
- /regions/<slug>/ : one page per region, using the slugs in data/prs-reference.json (e.g. /regions/west-midlands/). Each has a unique title and meta description targeting "<Region> landlord registration deadline", the region's dates, countdown, council areas covered (council_areas_summary), the checklist, FAQ, and links to neighbouring regions and GOV.UK.
- /what-information-do-i-need/ : the GOV.UK-grouped list of required information.
- /landlord-database-fee/ : £65 fee, pro-rata explanation and official examples.
- /app/ : the checklist app (noindex not required, but keep it lightweight).
- /privacy/ : explains local-only storage and the two external calls.
- sitemap.xml, robots.txt, canonical tags, Open Graph tags, and FAQPage / WebApplication structured data where accurate.
- Each page shows "Information last checked: 19 December 2026" from checked_date.

## 7. Tech stack and hosting
- Vite + TypeScript (strict) + Tailwind CSS. Vanilla TS or a tiny framework is fine; no backend, no database, no accounts, no analytics that need cookies.
- Pure client-side. Data in localStorage.
- Tests: Vitest for logic (region matching, days remaining, completeness, CSV escaping, backup validation, licence state). Optional Playwright smoke test.
- Hosting: Cloudflare Pages or GitHub Pages free tier, $0. Build output is static dist/. For GitHub Pages project sites, support a configurable base path (Vite base).
- Accessibility: WCAG 2.2 AA targets. Labels on inputs, keyboard operable, visible focus, sufficient contrast, status not conveyed by colour alone.
- Mobile-first responsive layout.

## 8. Out of scope for the MVP
Accounts, server storage, email or SMS reminders, submitting to GOV.UK, document uploads, letter templates, Scotland/Wales/NI content beyond links.

## 9. Acceptance criteria
1. Entering B1 1BB shows West Midlands, opens 15 December 2026, deadline 14 March 2027. Each of the 9 regions resolves from a sample postcode listed in postcode_lookup.verified_samples, including LS1 4AP giving "Yorkshire and the Humber".
2. B1 1AA (retired) shows the not-found message and the region dropdown. EH1 1YZ, CF10 1EP and BT1 5GS show the non-England note with the correct link.
3. The region dropdown works without network access.
4. Days remaining and status are correct for dates before opening, during the window, on the deadline, and after it (unit-tested with fixed dates).
5. Free users can complete a checklist for one property; the completeness meter updates correctly and ignores N/A items; adding a second property shows the upgrade panel.
6. Data survives a page reload. Backup then restore on a cleared browser reproduces the data. Invalid backup files are rejected with a message and no data loss.
7. With demo unlock (dev) or a valid licence, paid features work: multiple properties, expiry dashboard, print pack, CSV export.
8. Licence activation, validation and deactivation behave as in 5.2, with mocked API responses in tests. With an empty checkout URL the Buy button shows "Coming soon".
9. Print preview of the pack is clean: no navigation, one property per page, notes and sources present.
10. CSV opens in Excel with correct columns and escaped commas, quotes and line breaks.
11. All 9 region pages plus the landing and answer pages are present in dist/ as static HTML with unique titles, descriptions and canonical URLs; sitemap.xml lists them.
12. The "not legal advice" note, the independent-tool statement, GOV.UK links and the last-checked date appear on every page and on the printed pack.
13. No request sends user-entered checklist data anywhere. Only postcodes go to postcodes.io and licence keys to Lemon Squeezy.
14. Lighthouse (mobile) on the landing page: Performance, Accessibility, Best Practices and SEO all 90 or above.

## 10. Build and test checks
- npm run build succeeds with no TypeScript errors.
- npm test passes.
- npm run preview serves the site; manually check criteria 1–3, 5–7, 9.
- A small script or test asserts dist/ contains index.html, app/index.html and regions/<slug>/index.html for all 9 slugs.
- Record any deviation from this spec in BUILD_NOTES.md.
