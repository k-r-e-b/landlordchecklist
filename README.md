# Landlord Register-Ready

A free, private, browser-only checklist and deadline checker for private landlords in England preparing for the PRS Database ("Register your rental property").

Website: <https://landlordchecklist.uk>

> This is an independent tool. It is not legal advice and is not affiliated with GOV.UK or MHCLG, and it does not submit anything to GOV.UK. Always check the official guidance: [Register your rental property](https://www.gov.uk/register-your-rental-property) and [guidance for landlords](https://www.gov.uk/guidance/register-your-rental-property-service-guidance-for-landlords). Information last checked: 19 December 2026.

## What it does

- Finds your region's registration opening date and deadline from a postcode, or from a region list
- Has a deadline page for each region and for 60 council areas and cities, listed at `/councils/`
- Guides you through the information GOV.UK asks for, with a completeness meter
- Handles multiple properties, with a certificate expiry dashboard
- Prints a registration pack, exports CSV, and backs up and restores as JSON
- Works offline after the first visit

## Privacy

There are no accounts and no cookies. Checklist data stays in your browser's `localStorage`. The only thing you enter that leaves the browser is a postcode you choose to look up, which is sent to [postcodes.io](https://postcodes.io).

The live site uses cookie-free Cloudflare Web Analytics to count pageviews; Cloudflare injects its script at the edge, so it is not in this build. It also counts, anonymously, how often features are used. The browser sends only the name of the feature to the site's own `/api/count`, at most once per feature per page load, and only a daily total per feature is stored. There are no identifiers, and no IP address, postcode, region or anything entered is stored. Browsers sending Global Privacy Control are not counted.

## Usage counts

`src/lib/count.ts` sends event names from the live site only (not localhost or previews). `public/_worker.js`, a Cloudflare Pages Worker, handles two endpoints; `public/_routes.json` keeps it away from static files.

- `POST /api/count`: the body is one event name. It adds one to that day's total (Europe/London), up to 5,000 per event per day.
- `GET /api/stats?days=8`: daily totals as JSON, newest first (1 to 90 days). Needs the `STATS_TOKEN` secret.

Events: `finder_postcode_lookup`, `finder_region_selected`, `fee_calculated`, `app_opened`, `app_postcode_lookup`, `app_region_selected`, `landlord_type_chosen`, `checklist_item_updated`, `checklist_5_items_updated`, `property_added`, `pack_printed`, `csv_downloaded`, `backup_downloaded`, `backup_restored`. The list is in both `src/lib/count.ts` and `public/_worker.js`, and a test checks they match.

Totals are kept in one D1 table, which the Worker creates if it is missing:

```sql
CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, event)) WITHOUT ROWID;
```

Setup in the Cloudflare dashboard:

1. Create a D1 database called `landlordchecklist-counts`.
2. In the Pages project `landlordchecklist`, go to Settings > Bindings and add a D1 binding with the variable name `DB`.
3. In Settings > Variables and Secrets, add an encrypted secret `STATS_TOKEN` for Production, set to a long random value (for example from `openssl rand -hex 32`). Never commit it.
4. In Settings > Runtime, set Fail open / closed to Fail open.
5. Redeploy.

Until this is done, the site works as normal and nothing is counted. To read the totals:

```bash
curl -H "Authorization: Bearer $STATS_TOKEN" "https://landlordchecklist.uk/api/stats?days=8"
```

## Stack

Vite, TypeScript (strict) and Tailwind CSS, with no runtime dependencies. Public pages are prerendered to static HTML. Tests use Vitest and happy-dom.

## Development

Requires a current Node.js LTS release (built and tested on Node 24).

```bash
npm install
npm run dev        # development server
npm run typecheck  # TypeScript checks
npm test           # Vitest suite, including checks on the built site
npm run build      # typecheck and production build to dist/
```

## Project layout

```
data/prs-reference.json   Regions, dates, fees, penalties and required information
data/councils.json        Council areas per region (SI 2026/1246, Schedule 1) and the council pages
src/lib/                  Core logic (regions, postcodes, fees, checklist, storage, CSV)
src/site/                 Prerendered page templates
src/app/                  Checklist app and printable pack
src/entries/              Browser entry points
src/styles/               Tailwind and print CSS
public/                   Favicon, 404 page, IndexNow key, Cloudflare Pages headers and the usage-count Worker
tests/                    Unit, DOM and build-output tests
scripts/                  Optional real-browser smoke test
vite.config.ts            Prerendering, sitemap, CSP and service worker
```

The root `index.html`, `app/`, `regions/`, `councils/` and other page folders are generated by the build and git-ignored. Edit `src/site/` instead.

`SPEC.md` is the original specification, including a paid tier that was later dropped. `BUILD_NOTES.md` records what was built and where it differs.

## Deployment

The target is Cloudflare Pages: build command `npm run build`, output directory `dist`. The production origin and base path are set in `.env.production`; see `.env.example` for details.
