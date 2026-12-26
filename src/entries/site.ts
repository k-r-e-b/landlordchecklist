import '../styles/main.css';
import { registerServiceWorker } from '../lib/register-sw.ts';
import { REGIONS } from '../lib/reference.ts';
import { getRegionBySlug, regionTiming } from '../lib/regions.ts';
import { lookupPostcode } from '../lib/postcode.ts';
import { count } from '../lib/count.ts';
import { formatDate, isIsoDate, todayIso } from '../lib/dates.ts';
import { formatGbp, proRataFee } from '../lib/fees.ts';
import { timelineAxis, todayPosition } from '../lib/timeline.ts';
import { postcodeResultHtml, regionResultHtml, regionStatusHtml } from '../site/finder-ui.ts';
import { esc } from '../site/html.ts';

const base = import.meta.env.BASE_URL;

/** Compact status labels for the timeline rows and region cards. */
const SHORT_STATUS = { open: 'Open now', upcoming: 'Upcoming', passed: 'Closed' } as const;

function initCountdowns(): void {
  const today = todayIso();
  for (const r of REGIONS) {
    const t = regionTiming(r, today);
    document.querySelectorAll<HTMLElement>(`[data-status="${r.slug}"]`).forEach((el) => {
      el.innerHTML = regionStatusHtml(t);
    });
    document.querySelectorAll<HTMLElement>(`[data-status-short="${r.slug}"]`).forEach((el) => {
      el.textContent = SHORT_STATUS[t.status];
      el.classList.toggle('tag-later', t.status === 'open');
    });
    document.querySelectorAll<HTMLElement>(`[data-countdown="${r.slug}"]`).forEach((el) => {
      el.textContent = t.countdownLabel;
    });
  }
}

/** Gantt timeline: mark open/closed rows (with text, not colour alone) and place the "Today" marker. */
function initTimeline(): void {
  const root = document.querySelector<HTMLElement>('[data-timeline]');
  if (!root) return;
  const today = todayIso();
  for (const r of REGIONS) {
    const row = root.querySelector<HTMLElement>(`[data-tl-row="${r.slug}"]`);
    if (!row) continue;
    const { status } = regionTiming(r, today);
    row.classList.toggle('is-open', status === 'open');
    row.classList.toggle('is-passed', status === 'passed');
    const label = row.querySelector<HTMLElement>('[data-tl-status]');
    if (label) label.textContent = status === 'upcoming' ? '' : SHORT_STATUS[status];
  }
  const marker = root.querySelector<HTMLElement>('[data-tl-today]');
  const pos = todayPosition(timelineAxis(), today);
  if (marker && pos !== null) {
    marker.style.setProperty('--tl-pos', String(pos));
    marker.hidden = false;
  }
}

function initFinder(): void {
  const root = document.querySelector<HTMLElement>('[data-finder]');
  if (!root) return;
  const form = root.querySelector<HTMLFormElement>('[data-finder-form]');
  const input = root.querySelector<HTMLInputElement>('#finder-postcode');
  const select = root.querySelector<HTMLSelectElement>('[data-finder-region]');
  const out = root.querySelector<HTMLElement>('[data-finder-result]');
  if (!form || !input || !select || !out) return;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!input.value.trim()) {
      out.innerHTML = '<div class="result-card result-warn" role="status"><p>Enter a postcode, or choose your region from the list.</p></div>';
      input.focus();
      return;
    }
    out.innerHTML = '<p class="small" role="status">Looking up the postcode…</p>';
    if (button) button.disabled = true;
    const result = await lookupPostcode(input.value);
    count('finder_postcode_lookup');
    if (button) button.disabled = false;
    input.value = result.postcode;
    out.innerHTML = postcodeResultHtml(result, todayIso(), { base, links: true });
    if (result.kind === 'england') {
      select.value = result.region.slug;
    } else if (result.kind !== 'other-nation' && result.kind !== 'outside-scope') {
      select.focus();
    }
  });

  select.addEventListener('change', () => {
    const region = getRegionBySlug(select.value);
    out.innerHTML = region ? regionResultHtml(region, todayIso(), { base, links: true }) : '';
    if (region) count('finder_region_selected');
  });
}

function initFeeCalc(): void {
  const root = document.querySelector<HTMLElement>('[data-fee-calc]');
  if (!root) return;
  const input = root.querySelector<HTMLInputElement>('#fee-date');
  const out = root.querySelector<HTMLElement>('[data-fee-result]');
  if (!input || !out) return;
  const update = () => {
    const d = input.value;
    if (!isIsoDate(d)) {
      out.innerHTML = '<p>Enter a valid date.</p>';
      return;
    }
    const f = proRataFee(d);
    out.innerHTML = `<p><strong>${esc(formatGbp(f.gbp))}</strong> for a first property registered on ${esc(formatDate(d))}.</p>
      <p class="small muted">Renewal date ${esc(formatDate(f.renewalDate))}. Year length ${f.yearLength} days, ${f.remainingDays} days until renewal, ${f.freeDays} free days, so ${f.remainingDays - f.freeDays} chargeable days.</p>`;
  };
  const today = todayIso();
  if (today > input.min) input.value = today;
  input.addEventListener('input', () => {
    update();
    if (isIsoDate(input.value)) count('fee_calculated');
  });
  update();
}

initCountdowns();
initTimeline();
initFinder();
initFeeCalc();
registerServiceWorker();
