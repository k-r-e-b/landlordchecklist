/**
 * Anonymous feature counts. Sends only an event name to this site's own /api/count (public/_worker.js),
 * at most once per page load. Nothing the user enters is included and nothing is stored in the browser.
 */

/** Keep in step with EVENTS in public/_worker.js (tests/worker.test.ts checks this). */
export const COUNT_EVENTS = [
  'finder_postcode_lookup',
  'finder_region_selected',
  'fee_calculated',
  'app_opened',
  'app_postcode_lookup',
  'app_region_selected',
  'landlord_type_chosen',
  'checklist_item_updated',
  'checklist_5_items_updated',
  'property_added',
  'pack_printed',
  'csv_downloaded',
  'backup_downloaded',
  'backup_restored',
] as const;
export type CountEvent = (typeof COUNT_EVENTS)[number];

const LIVE_HOSTS = ['landlordchecklist.uk', 'www.landlordchecklist.uk'];
const sent = new Set<CountEvent>();

/** Count one use of a feature. Silent away from the live site and when Global Privacy Control is on. Never throws. */
export function count(name: CountEvent): void {
  try {
    if (sent.has(name) || !LIVE_HOSTS.includes(location.hostname)) return;
    if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) return;
    sent.add(name);
    // 'strict-origin' keeps the page path (which can name a region or council) out of the Referer header.
    fetch('/api/count', { method: 'POST', body: name, keepalive: true, credentials: 'omit', referrerPolicy: 'strict-origin' }).catch(() => {});
  } catch {
    // Counting must never affect the page.
  }
}
