# CLAUDE.md: Landlord Register-Ready

You are building **Landlord Register-Ready**, a static, client-side web app for private landlords in England preparing for the PRS Database ("Register your rental property").

## Read first
1. SPEC.md: the full MVP specification, acceptance criteria and checks. Follow it.
2. data/prs-reference.json: the only source of facts (regions, dates, fees, penalties, required information, postcodes.io notes). Import it; do not retype facts into components. Do not change its values unless asked; if you believe something is wrong, note it in BUILD_NOTES.md.

## Rules
- British English in all UI text and content. Dates like "14 March 2027".
- Every page and the printed pack carry the "not legal advice" note, the statement that this is an independent tool not affiliated with GOV.UK or MHCLG, links to https://www.gov.uk/register-your-rental-property and https://www.gov.uk/guidance/register-your-rental-property-service-guidance-for-landlords, and "Information last checked: 19 December 2026" (from checked_date).
- Privacy: store everything in localStorage. The only outbound calls allowed are the postcode to https://api.postcodes.io and licence keys to https://api.lemonsqueezy.com. No analytics with cookies, no third-party scripts or fonts loaded from CDNs unless self-hosted.
- Stack: Vite + TypeScript (strict) + Tailwind CSS. Static output for Cloudflare Pages or GitHub Pages. Support a configurable base path.
- Public pages must be prerendered static HTML (Vite multi-page or a prerender plugin): landing, 9 region pages, two answer pages, privacy, app.
- Payments: Lemon Squeezy licence keys checked client-side as described in SPEC.md section 5.2. Keep checkout URL and IDs as empty placeholders in src/config.ts. Never add secrets. Keep the demo unlock on in development only.
- Price comes from config (default £17).
- Postcode handling: normalise input; match regions case-insensitively including name_aliases; handle 404/terminated postcodes and non-England postcodes; always offer the region dropdown fallback. Note that B1 1AA is a retired postcode; use B1 1BB for West Midlands tests.
- Spend nothing, create no accounts, deploy nowhere, and post nothing. Deployment and payment setup are for the owner to approve later.

## Workflow
1. Scaffold the project in this folder (keep SPEC.md, CLAUDE.md and data/ untouched apart from imports).
2. Build in this order: data + region logic and tests; postcode finder; checklist + meter + storage + backup; paid features + licence/demo unlock; prerendered SEO pages; print CSS; polish and accessibility.
3. Write Vitest tests for the logic named in SPEC.md section 7.
4. Before finishing run: npm run build, npm test, and check the dist/ pages exist for all 9 regions.
5. Write BUILD_NOTES.md: what was built, how to run it, test results, any deviations, and what the owner must supply (Lemon Squeezy checkout URL, store/product IDs, hosting choice).
