/**
 * The checklist app (vanilla TypeScript). Renders into #app on /app/.
 * Everything is stored in localStorage. The only network calls are the optional postcode lookup
 * (postcode only) to postcodes.io and anonymous feature counts (event name only, see lib/count.ts).
 * Every feature is free.
 */
import { ref } from '../lib/reference.ts';
import {
  ITEM_BY_ID, OTHER, SECTIONS, STATUS_LABELS, allowedStatuses, composeOther, isPlainNumber, readSelectValue, defaultStatus, displayLabel, getItemState, itemsInSection,
  propertyCompleteness, type ChecklistItem, type Completeness, type ItemState, type ItemStatus, type LandlordType,
  type Section, type SectionId,
} from '../lib/checklist.ts';
import { getRegionBySlug, regionTiming } from '../lib/regions.ts';
import { formatDate, todayIso } from '../lib/dates.ts';
import { lookupPostcode, type FetchLike } from '../lib/postcode.ts';
import {
  DATA_KEY, STORAGE_PREFIX, backupFilename, createBackup, emptyData, loadData, newProperty, parseBackup, propertyName,
  resolveStorage, saveData,
  type AppData, type Property, type StorageLike,
} from '../lib/store.ts';
import { CERT_STATUS_LABELS, certificateDashboard, worstCertStatus, type CertStatus } from '../lib/certificates.ts';
import { csvFilename, exportCsv } from '../lib/csv.ts';
import { count as countEvent, type CountEvent } from '../lib/count.ts';
import { citationLinkHtml } from '../lib/citations.ts';
import { esc } from '../site/html.ts';
import { PRIVACY_PROMISE } from '../site/notice.ts';
import { postcodeResultHtml, regionOptionsHtml, regionResultHtml, regionStatusHtml } from '../site/finder-ui.ts';
import { packHtml } from './pack.ts';

export const VIEW_IDS = ['checklist', 'properties', 'certificates', 'pack', 'settings'] as const;
export type View = (typeof VIEW_IDS)[number];
const VIEWS: { id: View; label: string }[] = [
  { id: 'checklist', label: 'Checklist' },
  { id: 'properties', label: 'Properties' },
  { id: 'certificates', label: 'Certificates' },
  { id: 'pack', label: 'Print pack and CSV' },
  { id: 'settings', label: 'Backup and settings' },
];

type Msg = { kind: 'success' | 'error' | 'info'; text: string };

const PART2_DAYS = ref.deadlines_after_registration.part2_within_days;

/** "1 property", "2 properties" */
function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export interface AppDeps {
  storage: StorageLike;
  fetch: FetchLike;
  now: () => Date;
  confirm: (message: string) => boolean;
  print: () => void;
  download: (filename: string, content: string, mime: string) => void;
  base: string;
  /** Counts one use of a feature, by name only. */
  count?: (name: CountEvent) => void;
  /** Set when localStorage is unavailable and an in-memory store is used instead. */
  storageWarning?: string;
}

export class App {
  data: AppData;
  view: View = 'checklist';
  private finderResult: string | null = null;
  private loadWarning: string | undefined;
  private msgs: Partial<Record<'backup' | 'property' | 'settings', Msg>> = {};
  private busy = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Open checklist sections per property id, remembered in memory for this visit only. */
  private openSections = new Map<string, Set<SectionId>>();
  /** Checklist items changed since the page loaded, only used to notice the fifth. */
  private changedItems = new Set<string>();

  constructor(private root: HTMLElement, private deps: AppDeps) {
    const loaded = loadData(deps.storage);
    this.data = loaded.data;
    this.loadWarning = deps.storageWarning ?? loaded.warning;
    root.addEventListener('click', (e) => void this.onClick(e));
    root.addEventListener('change', (e) => this.onChange(e));
    root.addEventListener('input', (e) => this.onInput(e));
  }

  get today(): string {
    return todayIso(this.deps.now());
  }

  get active(): Property {
    return this.data.properties.find((p) => p.id === this.data.activePropertyId) ?? this.data.properties[0]!;
  }

  /** Apply ?region=<slug> from the landing page / region pages to the current property, if it has none. */
  applyRegionParam(search: string): void {
    const slug = new URLSearchParams(search).get('region');
    const region = getRegionBySlug(slug);
    if (region && !this.active.regionSlug) {
      this.active.regionSlug = region.slug;
      this.save();
    }
  }

  setView(view: View): void {
    this.view = view;
    this.render();
  }

  /** Switch view from an in-app link: update the hash, render, and move focus to the view heading. */
  private goTo(view: View): void {
    history.replaceState(null, '', `#${view}`);
    this.setView(view);
    this.root.querySelector<HTMLElement>('#view-heading')?.focus();
  }

  save(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!saveData(this.deps.storage, this.data)) {
      this.loadWarning = 'Your browser did not let us save. Download a backup to keep your work.';
    }
  }

  private saveSoon(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 250);
  }

  /** Flush pending saves (e.g. on page hide). */
  flush(): void {
    if (this.saveTimer) this.save();
  }

  // ---------- events ----------

  /** The stored state for an item, created with its default status if missing. */
  private stateFor(item: ChecklistItem): ItemState {
    const states = item.scope === 'landlord' ? this.data.landlord.items : this.active.items;
    return (states[item.id] ??= { status: defaultStatus(item) });
  }

  private countItemChange(item: ChecklistItem): void {
    this.changedItems.add(item.scope === 'landlord' ? item.id : `${this.active.id}:${item.id}`);
    this.deps.count?.('checklist_item_updated');
    if (this.changedItems.size === 5) this.deps.count?.('checklist_5_items_updated');
  }

  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLTextAreaElement;
    const field = t.dataset.field;
    if (field === 'value' || field === 'other' || field === 'note') {
      const item = ITEM_BY_ID.get(t.dataset.item ?? '');
      if (!item) return;
      const st = this.stateFor(item);
      if (field === 'value') st.value = t.value;
      else if (field === 'other') st.value = composeOther(t.value);
      else if (t.value === '') delete st.note;
      else st.note = t.value;
      // No re-render while typing, so focus and caret stay put.
      this.saveSoon();
      this.countItemChange(item);
    } else if (field === 'nickname') {
      this.active.nickname = t.value;
      this.saveSoon();
    } else if (field === 'postcode') {
      this.active.postcode = t.value.slice(0, 20);
      this.saveSoon();
    }
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const field = t.dataset.field;
    const item = ITEM_BY_ID.get(t.dataset.item ?? '');
    switch (field) {
      case 'status': {
        if (!item) return;
        this.stateFor(item).status = t.value as ItemStatus;
        this.save();
        this.countItemChange(item);
        this.render(t.id);
        return;
      }
      case 'choice': {
        if (!item || item.input.kind !== 'select') return;
        const st = this.stateFor(item);
        const before = readSelectValue(item.input, st.value);
        // Free text saved before dropdowns existed moves into the note (if there is one) rather than being lost.
        if (before.legacy && item.note && !st.note?.trim() && t.value !== st.value) st.note = st.value;
        if (t.value === '') delete st.value;
        else if (t.value === OTHER) st.value = before.choice === OTHER ? st.value! : OTHER;
        else st.value = t.value;
        this.save();
        this.countItemChange(item);
        // Re-render to show or hide the "Specify other" box; focus returns to the dropdown.
        this.render(t.id);
        return;
      }
      case 'date': {
        if (!item) return;
        const st = this.stateFor(item);
        if (t.value) st.date = t.value;
        else delete st.date;
        this.save();
        this.countItemChange(item);
        return;
      }
      case 'dateKind': {
        if (!item) return;
        const st = this.stateFor(item);
        if (t.value === 'eicr_expiry' || t.value === 'eic_issue') st.dateKind = t.value;
        else delete st.dateKind;
        this.save();
        this.countItemChange(item);
        return;
      }
      case 'landlordType': {
        this.data.landlord.type = t.value as LandlordType;
        this.save();
        this.deps.count?.('landlord_type_chosen');
        this.render(t.id);
        return;
      }
      case 'nickname':
        this.save();
        this.render(t.id);
        return;
      case 'region': {
        this.active.regionSlug = getRegionBySlug(t.value)?.slug ?? null;
        this.finderResult = null;
        this.save();
        if (this.active.regionSlug) this.deps.count?.('app_region_selected');
        this.render(t.id);
        return;
      }
      case 'switchProperty': {
        if (this.data.properties.some((p) => p.id === t.value)) {
          this.data.activePropertyId = t.value;
          this.finderResult = null;
          this.save();
          this.render(t.id);
        }
        return;
      }
      case 'restore': {
        const file = (t as HTMLInputElement).files?.[0];
        if (file) void this.restoreFromFile(file, t as HTMLInputElement);
        return;
      }
    }
  }

  private async onClick(e: Event): Promise<void> {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el || !this.root.contains(el)) return;
    const action = el.dataset.action;
    switch (action) {
      case 'nav': {
        e.preventDefault();
        this.goTo(el.dataset.view as View);
        return;
      }
      case 'add-property':
        this.addProperty();
        this.deps.count?.('property_added');
        return;
      case 'open-property': {
        const id = el.dataset.id;
        if (id && this.data.properties.some((p) => p.id === id)) {
          this.data.activePropertyId = id;
          this.save();
          this.goTo('checklist');
        }
        return;
      }
      case 'delete-property':
        this.deleteProperty(el.dataset.id ?? '');
        return;
      case 'toggle-section': {
        const open = this.openSet();
        const id = el.dataset.section as SectionId;
        if (!open.delete(id)) open.add(id);
        this.render(el.id);
        return;
      }
      case 'toggle-all-sections': {
        const open = this.openSet();
        const allOpen = open.size === SECTIONS.length;
        open.clear();
        if (!allOpen) for (const s of SECTIONS) open.add(s.id);
        this.render(el.id);
        return;
      }
      case 'go-section':
        this.goToSection(el.dataset.section as SectionId);
        return;
      case 'find-region':
        await this.findRegion();
        return;
      case 'download-backup':
        this.deps.download(backupFilename(this.deps.now()), createBackup(this.data, this.deps.now()), 'application/json');
        this.deps.count?.('backup_downloaded');
        this.msgs.backup = { kind: 'success', text: 'Backup downloaded. Keep the file somewhere safe.' };
        this.render();
        return;
      case 'download-csv':
        this.deps.download(csvFilename(this.deps.now()), exportCsv(this.data), 'text/csv;charset=utf-8');
        this.deps.count?.('csv_downloaded');
        return;
      case 'print-pack':
        this.deps.count?.('pack_printed');
        this.deps.print();
        return;
      case 'clear-all':
        if (!this.deps.confirm('Delete all checklist data from this browser? Download a backup first if you want to keep it. This cannot be undone.')) return;
        this.deps.storage.removeItem(DATA_KEY);
        this.data = emptyData();
        this.openSections.clear();
        this.save();
        this.msgs.settings = { kind: 'success', text: 'All checklist data was deleted from this browser.' };
        this.render();
        return;
    }
  }

  // ---------- actions ----------

  addProperty(): void {
    const p = newProperty(`Property ${this.data.properties.length + 1}`);
    this.data.properties.push(p);
    this.data.activePropertyId = p.id;
    this.finderResult = null;
    this.save();
    this.msgs.property = { kind: 'success', text: `${p.nickname} added. Your landlord details are shared with all properties.` };
    if (this.view !== 'checklist') history.replaceState(null, '', '#checklist');
    this.view = 'checklist';
    this.render('prop-nickname');
  }

  deleteProperty(id: string): void {
    const p = this.data.properties.find((x) => x.id === id);
    if (!p) return;
    if (!this.deps.confirm(`Delete "${p.nickname || 'this property'}" and its checklist? This cannot be undone.`)) return;
    this.data.properties = this.data.properties.filter((x) => x.id !== id);
    if (this.data.properties.length === 0) this.data.properties.push(newProperty('Property 1'));
    if (!this.data.properties.some((x) => x.id === this.data.activePropertyId)) {
      this.data.activePropertyId = this.data.properties[0]!.id;
    }
    this.save();
    this.render();
  }

  /**
   * The active property's open sections. The first time a property is shown this visit, only its
   * first incomplete section is open (or the first section if all are complete).
   */
  private openSet(): Set<SectionId> {
    const p = this.active;
    let open = this.openSections.get(p.id);
    if (!open) {
      const c = propertyCompleteness(this.data.landlord.type, this.data.landlord.items, p.items);
      const first = SECTIONS.find((s) => c.sections[s.id].done < c.sections[s.id].applicable) ?? SECTIONS[0]!;
      open = new Set([first.id]);
      this.openSections.set(p.id, open);
    }
    return open;
  }

  /** Open a section and scroll it into view (from the Completeness sidebar). */
  private goToSection(id: SectionId): void {
    this.openSet().add(id);
    this.render();
    const section = this.root.querySelector<HTMLElement>(`#section-${id}`);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    section?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    this.root.querySelector<HTMLElement>(`#sec-toggle-${id}`)?.focus({ preventScroll: true });
  }

  async findRegion(): Promise<void> {
    const postcode = this.active.postcode.trim();
    if (!postcode) {
      this.finderResult = '<div class="result-card result-warn" role="status"><p>Enter the property postcode first, or choose the region from the list.</p></div>';
      this.render('prop-postcode');
      return;
    }
    this.busy = true;
    this.render('find-region');
    const result = await lookupPostcode(postcode, this.deps.fetch);
    this.busy = false;
    this.deps.count?.('app_postcode_lookup');
    this.active.postcode = result.postcode;
    if (result.kind === 'england') this.active.regionSlug = result.region.slug;
    this.save();
    this.finderResult = result.kind === 'england' ? null : postcodeResultHtml(result, this.today, { base: this.deps.base });
    this.render(result.kind === 'england' ? 'find-region' : 'prop-region');
  }

  async restoreFromFile(file: File, input: HTMLInputElement): Promise<void> {
    const text = await file.text();
    input.value = '';
    this.restoreFromText(text);
  }

  restoreFromText(text: string): void {
    const result = parseBackup(text);
    if (!result.ok) {
      this.msgs.backup = { kind: 'error', text: `${result.error} Nothing has been changed.` };
      this.render();
      return;
    }
    const n = result.data.properties.length;
    if (!this.deps.confirm(`Restore this backup (${count(n, 'property', 'properties')})? It will replace everything currently saved in this browser.`)) {
      this.msgs.backup = { kind: 'info', text: 'Restore cancelled. Nothing has been changed.' };
      this.render();
      return;
    }
    this.data = result.data;
    this.openSections.clear();
    this.save();
    this.deps.count?.('backup_restored');
    this.msgs.backup = {
      kind: 'success',
      text: `Backup restored: ${count(n, 'property', 'properties')}.`,
    };
    this.render();
  }

  // ---------- rendering ----------

  render(focusId?: string): void {
    const activeId = focusId ?? (document.activeElement as HTMLElement | null)?.id;
    document.body.classList.toggle('view-pack', this.view === 'pack');
    this.root.classList.remove('app-loading');
    this.root.innerHTML = `
      ${this.headerHtml()}
      ${this.tabsHtml()}
      <div class="view">${this.viewHtml()}</div>`;
    if (activeId) {
      const el = this.root.querySelector<HTMLElement>(`#${CSS.escape(activeId)}`);
      el?.focus();
    }
  }

  private headerHtml(): string {
    const warn = this.loadWarning ? `<div class="callout callout-error" role="alert"><p>${esc(this.loadWarning)}</p></div>` : '';
    return `<div class="app-header no-print">
        <h1 class="h1">Your registration checklist</h1>
        <div class="callout callout-privacy" role="note"><p><strong>Private by design.</strong> ${esc(PRIVACY_PROMISE)} Changes save automatically.</p></div>
        ${warn}
      </div>`;
  }

  private tabsHtml(): string {
    return `<nav class="tabs no-print" aria-label="Checklist sections"><ul>${VIEWS.map((v) => {
      const cur = this.view === v.id ? ' aria-current="page"' : '';
      return `<li><a href="#${v.id}" class="tab" data-action="nav" data-view="${v.id}"${cur}>${esc(v.label)}</a></li>`;
    }).join('')}</ul></nav>`;
  }

  private viewHtml(): string {
    switch (this.view) {
      case 'checklist': return this.checklistHtml();
      case 'properties': return this.propertiesHtml();
      case 'certificates': return this.certificatesHtml();
      case 'pack': return this.packViewHtml();
      case 'settings': return this.settingsHtml();
    }
  }

  private msgHtml(m: Msg | undefined): string {
    if (!m) return '';
    const role = m.kind === 'error' ? 'alert' : 'status';
    return `<div class="callout callout-${m.kind}" role="${role}"><p>${esc(m.text)}</p></div>`;
  }

  // ----- checklist -----

  private checklistHtml(): string {
    const p = this.active;
    const d = this.data;
    const c = propertyCompleteness(d.landlord.type, d.landlord.items, p.items);
    const multi = d.properties.length > 1;
    const switcher = multi
      ? `<div class="field"><label class="label" for="prop-switch">Property</label>
          <select class="input" id="prop-switch" data-field="switchProperty">${d.properties.map((x, i) => `<option value="${esc(x.id)}"${x.id === p.id ? ' selected' : ''}>${esc(propertyName(x, i))}</option>`).join('')}</select></div>`
      : '';
    const region = getRegionBySlug(p.regionSlug);
    const regionOpts = `<option value="">Choose a region</option>${regionOptionsHtml(p.regionSlug)}`;
    const remainingAtEntry = c.atEntry.applicable - c.atEntry.done;
    const open = this.openSet();
    const allOpen = open.size === SECTIONS.length;
    const ready = c.readyToRegister
      ? `<p class="ready ready-yes" role="status"><span aria-hidden="true">✓</span> <strong>Ready to register.</strong> Everything needed at registration is done. Tenancy and safety details can follow within ${PART2_DAYS} days.</p>`
      : `<p class="ready ready-no" role="status"><span aria-hidden="true">○</span> <strong>Not ready yet:</strong> ${count(remainingAtEntry, 'item')} needed at registration still to do.</p>`;

    return `<h2 class="h2" id="view-heading" tabindex="-1">Checklist${multi ? `: ${esc(p.nickname || 'Untitled property')}` : ''}</h2>
      ${this.msgHtml(this.msgs.property)}
      <div class="app-grid">
        <div class="app-main">
          <section class="card" aria-labelledby="prop-heading">
            <h3 class="h3" id="prop-heading">This property</h3>
            ${switcher}
            <div class="field"><label class="label" for="prop-nickname">Property name (for your reference)</label>
              <input class="input" id="prop-nickname" type="text" data-field="nickname" value="${esc(p.nickname)}" maxlength="200" /></div>
            <div class="field">
              <label class="label" for="prop-postcode">Property postcode</label>
              <p class="hint" id="prop-postcode-hint">Used to look up the region. Only the postcode is sent to postcodes.io.</p>
              <div class="finder-row">
                <input class="input" id="prop-postcode" type="text" data-field="postcode" value="${esc(p.postcode)}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="10" aria-describedby="prop-postcode-hint" />
                <button type="button" class="btn btn-secondary" id="find-region" data-action="find-region"${this.busy ? ' disabled' : ''}>${this.busy ? 'Looking up…' : 'Find region'}</button>
              </div>
            </div>
            <div class="field"><label class="label" for="prop-region">Region (works offline)</label>
              <select class="input" id="prop-region" data-field="region">${regionOpts}</select></div>
            <div aria-live="polite">${this.finderResult ?? ''}${region ? regionResultHtml(region, this.today, { base: this.deps.base }) : this.finderResult ? '' : '<p class="small muted">Choose the region to see this property\'s deadline.</p>'}</div>
            <div class="cta-row"><button type="button" class="btn btn-secondary" data-action="add-property">Add another property</button></div>
          </section>
          ${this.landlordTypeHtml()}
          <div class="sections-toolbar no-print">
            <button type="button" class="btn btn-small btn-secondary" id="toggle-all-sections" data-action="toggle-all-sections">${allOpen ? 'Collapse all' : 'Expand all'}<span class="sr-only"> checklist sections</span></button>
          </div>
          ${SECTIONS.map((s) => this.sectionHtml(s, c.sections[s.id], open.has(s.id))).join('')}
        </div>
        <aside class="app-side" aria-labelledby="meter-heading">
          <div class="card meter-card">
            <h3 class="h3" id="meter-heading">Completeness</h3>
            ${meterHtml('Overall', c.overall, 'meter-overall', true)}
            ${ready}
            ${meterHtml('Needed at registration', c.atEntry, 'meter-entry')}
            ${meterHtml(`Can follow within ${PART2_DAYS} days`, c.within28, 'meter-28')}
            <h4 class="h4">By section</h4>
            ${SECTIONS.map((s) => meterHtml(s.title, c.sections[s.id], `meter-${s.id}`, false, s.id)).join('')}
            <p class="small muted">Items marked "Not applicable" are not counted. "Delegated to agent" counts as done.</p>
          </div>
        </aside>
      </div>`;
  }

  private landlordTypeHtml(): string {
    const t = this.data.landlord.type;
    const radio = (v: LandlordType, label: string) =>
      `<label class="radio"><input type="radio" name="landlord-type" id="lt-${v}" value="${v}" data-field="landlordType"${t === v ? ' checked' : ''} /> ${esc(label)}</label>`;
    return `<section class="card" aria-labelledby="lt-heading">
        <fieldset>
          <legend class="h3" id="lt-heading">Are you registering as an individual or for an organisation?</legend>
          <p class="hint">We only show the questions that apply. Your landlord details are entered once and shared by all your properties.</p>
          <div class="radio-row">${radio('individual', 'An individual landlord')}${radio('organisation', 'An organisation (company, LLP, charity, trust…)')}</div>
          ${t ? '' : '<p class="small muted">Until you choose, the individual landlord questions are shown.</p>'}
        </fieldset>
      </section>`;
  }

  private sectionHtml(s: Section, comp: Completeness, open: boolean): string {
    const id = s.id;
    const items = itemsInSection(id, this.data.landlord.type);
    const states = s.scope === 'landlord' ? this.data.landlord.items : this.active.items;
    const due = s.due === 'within_28_days'
      ? `<span class="badge badge-info">Can follow within ${PART2_DAYS} days</span>`
      : '<span class="badge badge-neutral">Needed at registration</span>';
    const scopeNote = s.scope === 'landlord' ? '<p class="hint">Entered once for you as the landlord, shared by all properties.</p>' : '';
    const title = s.id === 'landlord'
      ? `Your details (${this.data.landlord.type === 'organisation' ? 'organisation' : 'individual'})`
      : s.title;
    return `<section class="card checklist-section" id="section-${id}" aria-labelledby="sec-title-${id}">
        <h3 class="h3 section-heading" id="sec-${id}">
          <button type="button" class="section-toggle" id="sec-toggle-${id}" data-action="toggle-section" data-section="${id}" aria-expanded="${open}" aria-controls="sec-panel-${id}">
            <span class="section-toggle-text">
              <span class="section-title" id="sec-title-${id}">${esc(title)}</span>
              ${due}
              <span class="section-progress">${comp.done} of ${comp.applicable} done (${comp.percent}%)</span>
            </span>
            <span class="chevron" aria-hidden="true"></span>
          </button>
        </h3>
        <div class="section-panel" id="sec-panel-${id}"${open ? '' : ' hidden'}>
          ${scopeNote}
          <ol class="items">${items.map((i) => `<li>${this.itemHtml(i, getItemState(states, i))}</li>`).join('')}</ol>
        </div>
      </section>`;
  }

  /** The value control: a dropdown (with optional "Other" box), a number box, or free text. */
  private valueFieldHtml(item: ChecklistItem, st: ItemState, base: string): string {
    const spec = item.input;
    const attrs = `id="val-${base}" data-item="${item.id}"`;
    const value = st.value ?? '';
    if (spec.kind === 'select') {
      const r = readSelectValue(spec, value);
      const opt = (v: string, text: string) => `<option value="${esc(v)}"${r.choice === v ? ' selected' : ''}>${esc(text)}</option>`;
      const options = [
        opt('', 'Select…'),
        ...spec.options.map((o) => opt(o, o)),
        // Text saved before this became a dropdown stays visible and selectable.
        ...(r.legacy && r.choice !== OTHER ? [opt(r.choice, `${r.choice} (saved earlier)`)] : []),
      ].join('');
      const other = r.choice === OTHER
        ? `<label class="label-sm" for="oth-${base}">Specify other (optional)</label>
           <input class="input input-sm" type="text" id="oth-${base}" data-field="other" data-item="${item.id}" value="${esc(r.detail)}" maxlength="4990" autocomplete="off" />`
        : '';
      return `<div class="item-value"><label class="label-sm" for="val-${base}">${esc(spec.label)}</label>
          <select class="input input-sm input-select" ${attrs} data-field="choice">${options}</select>${other}</div>`;
    }
    if (spec.kind === 'number') {
      const label = spec.money ? `${spec.label} (£ per month)` : spec.label;
      if (value.trim() !== '' && !isPlainNumber(spec, value)) {
        // Older free text (e.g. "£950 monthly") stays as editable text so nothing is lost.
        return `<div class="item-value"><label class="label-sm" for="val-${base}">${esc(label)}</label>
            <input class="input input-sm" type="text" ${attrs} data-field="value" value="${esc(value)}" maxlength="5000" autocomplete="off" aria-describedby="valhint-${base}" />
            <p class="hint hint-sm" id="valhint-${base}">Saved as text by an earlier version. Replace it with a number to use the number box.</p></div>`;
      }
      const input = `<input class="input input-sm input-number" type="number" min="0" step="1" inputmode="${spec.money ? 'decimal' : 'numeric'}" ${attrs} data-field="value" value="${esc(value.trim())}"${spec.money ? ` aria-describedby="valhint-${base}"` : ''} />`;
      return spec.money
        ? `<div class="item-value"><label class="label-sm" for="val-${base}">${esc(label)}</label>
            <div class="input-affix"><span class="affix-prefix" aria-hidden="true">£</span>${input}<span class="affix-suffix" id="valhint-${base}">per month</span></div></div>`
        : `<div class="item-value"><label class="label-sm" for="val-${base}">${esc(label)}</label>${input}</div>`;
    }
    const label = item.sensitive ? 'Type it anyway (optional)' : spec.label ?? 'Value or note (optional)';
    return `<div class="item-value"><label class="label-sm" for="val-${base}">${esc(label)}</label>
        <input class="input input-sm" type="text" ${attrs} data-field="value" value="${esc(value)}" maxlength="5000" autocomplete="off" /></div>`;
  }

  private noteFieldHtml(item: ChecklistItem, st: ItemState, base: string): string {
    if (!item.note) return '';
    return `<div class="item-note"><label class="label-sm" for="note-${base}">${esc(item.note.label)}</label>
        <input class="input input-sm" type="text" id="note-${base}" data-field="note" data-item="${item.id}" value="${esc(st.note ?? '')}" maxlength="5000" autocomplete="off" /></div>`;
  }

  private itemHtml(item: ChecklistItem, st: ItemState): string {
    const scope = item.scope === 'landlord' ? 'l' : 'p';
    const base = `${scope}-${item.id}`;
    const radios = allowedStatuses(item).map((s) =>
      `<label class="status-option status-opt-${s}"><input type="radio" name="st-${base}" id="st-${base}-${s}" value="${s}" data-field="status" data-item="${item.id}"${st.status === s ? ' checked' : ''} /> ${esc(STATUS_LABELS[s])}</label>`,
    ).join('');
    const label = displayLabel(item);
    const regWording = item.govukWording ? `<p class="small muted">Regulation wording: ${esc(item.label)} (${citationLinkHtml(item.ref)})</p>` : `<p class="small muted">${citationLinkHtml(item.ref)}</p>`;
    const badges = [
      item.conditional ? '<span class="badge badge-neutral">Only if it applies</span>' : '',
      item.sensitive ? '<span class="badge badge-warn">Sensitive</span>' : '',
      item.due === 'within_28_days' ? `<span class="badge badge-info">Within ${PART2_DAYS} days</span>` : '',
    ].join(' ');
    const conditionalNote = item.conditional && st.status === 'na'
      ? '<p class="small">Marked "Not applicable" until you say it applies. Choose another status if it does.</p>'
      : '';
    const valueInput = this.valueFieldHtml(item, st, base);
    const value = item.sensitive
      ? `<div><p class="nudge">This is sensitive. We suggest ticking "Have it" rather than typing it here. Values are never required.</p>
         <details class="sensitive-details"${st.value ? ' open' : ''}><summary>Add a value anyway</summary>${valueInput}</details></div>`
      : valueInput;
    let date = '';
    if (item.date) {
      const kindSelect = item.date.role === 'electrical'
        ? `<label class="label-sm" for="dk-${base}">Which document?</label>
           <select class="input input-sm" id="dk-${base}" data-field="dateKind" data-item="${item.id}">
             <option value="">Choose</option>
             <option value="eicr_expiry"${st.dateKind === 'eicr_expiry' ? ' selected' : ''}>EICR: expiry date</option>
             <option value="eic_issue"${st.dateKind === 'eic_issue' ? ' selected' : ''}>EIC: issue date</option>
           </select>`
        : '';
      date = `<div class="item-date">${kindSelect}<label class="label-sm" for="date-${base}">${esc(item.date.label)}</label>
          <input class="input input-sm input-date" type="date" id="date-${base}" data-field="date" data-item="${item.id}" value="${esc(st.date ?? '')}" /></div>`;
    }
    return `<div class="item item-${st.status}" id="item-${base}">
        <fieldset>
          <legend class="item-label">${esc(label)}</legend>
          <div class="item-badges">${badges}</div>
          ${item.help ? `<p class="item-help">${esc(item.help)}</p>` : ''}
          ${regWording}
          <div class="status-group">${radios}</div>
        </fieldset>
        ${conditionalNote}
        <div class="item-fields">${value}${this.noteFieldHtml(item, st, base)}${date}</div>
      </div>`;
  }

  // ----- properties overview -----

  private propertiesHtml(): string {
    const d = this.data;
    const rows = d.properties.map((p, i) => {
      const region = getRegionBySlug(p.regionSlug);
      const t = region ? regionTiming(region, this.today) : null;
      const c = propertyCompleteness(d.landlord.type, d.landlord.items, p.items);
      const cert = worstCertStatus(p, this.today);
      const name = propertyName(p, i);
      return `<tr>
          <th scope="row">${esc(name)}${p.id === d.activePropertyId ? ' <span class="small muted">(current)</span>' : ''}</th>
          <td>${region ? esc(region.name) : '<span class="muted">Not chosen</span>'}</td>
          <td>${region ? esc(formatDate(region.deadline)) : '–'}${t ? `<br><span class="small">${regionStatusHtml(t)}</span>` : ''}</td>
          <td>${c.overall.percent}%${c.readyToRegister ? '<br><span class="small">✓ Ready to register</span>' : ''}</td>
          <td>${cert ? certBadge(cert) : '<span class="muted">None recorded</span>'}</td>
          <td class="actions">
            <button type="button" class="btn btn-small btn-secondary" data-action="open-property" data-id="${esc(p.id)}">Open<span class="sr-only"> ${esc(name)}</span></button>
            <button type="button" class="btn btn-small btn-danger" data-action="delete-property" data-id="${esc(p.id)}">Delete<span class="sr-only"> ${esc(name)}</span></button>
          </td>
        </tr>`;
    }).join('');
    return `<h2 class="h2" id="view-heading" tabindex="-1">Properties</h2>
      ${this.msgHtml(this.msgs.property)}
      <div class="table-wrap"><table class="table">
        <caption class="sr-only">Your properties with region, deadline, completeness and certificate status</caption>
        <thead><tr><th scope="col">Property</th><th scope="col">Region</th><th scope="col">Deadline</th><th scope="col">Complete</th><th scope="col">Certificates</th><th scope="col">Actions</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div class="cta-row"><button type="button" class="btn btn-primary" data-action="add-property">Add property</button></div>`;
  }

  // ----- certificates -----

  private certificatesHtml(): string {
    const entries = certificateDashboard(this.data.properties, this.today);
    const rows = entries.map((e) => `<tr>
        <th scope="row">${esc(e.propertyName)}</th>
        <td>${esc(e.title)}</td>
        <td>${e.enteredDate ? `${esc(e.enteredDateLabel)}: ${esc(formatDate(e.enteredDate))}` : '<span class="muted">No date entered</span>'}</td>
        <td>${e.dueDate ? `${esc(formatDate(e.dueDate))}<br><span class="small muted">${esc(e.dueDateLabel ?? '')}</span>` : '–'}</td>
        <td>${certBadge(e.status)}${e.daysUntilDue !== undefined ? `<br><span class="small">${e.daysUntilDue >= 0 ? `in ${count(e.daysUntilDue, 'day')}` : `${count(-e.daysUntilDue, 'day')} ago`}</span>` : ''}</td>
      </tr>`).join('');
    return `<h2 class="h2" id="view-heading" tabindex="-1">Certificates</h2>
      <div class="callout callout-info" role="note"><p><strong>Reminder:</strong> ${esc(ref.deadlines_after_registration.updates_rule)}</p></div>
      ${entries.length === 0
        ? '<p>No certificates yet. Add issue and expiry dates in the "Safety and certificates" section of each property\'s checklist.</p>'
        : `<div class="table-wrap"><table class="table">
        <caption class="sr-only">Certificates sorted by soonest due date</caption>
        <thead><tr><th scope="col">Property</th><th scope="col">Certificate</th><th scope="col">Date entered</th><th scope="col">Due</th><th scope="col">Status</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`}
      <p class="small muted">Sorted by soonest. The gas safety "next check" date is a suggestion: 12 months after the issue date you entered. Licence expiry appears once you enter a date on the licensing item. Status: Expired, Due within 30 days, Due within 90 days, or OK.</p>`;
  }

  // ----- pack + CSV -----

  private packViewHtml(): string {
    return `<h2 class="h2 no-print" id="view-heading" tabindex="-1">Print pack and CSV</h2>
      <div class="card no-print">
        <p>The pack has a landlord-details page and one page per property, in the order GOV.UK asks for the information. Use your browser's print dialogue to print or save as PDF.</p>
        <div class="cta-row">
          <button type="button" class="btn btn-primary" data-action="print-pack">Print pack</button>
          <button type="button" class="btn btn-secondary" data-action="download-csv">Download CSV</button>
        </div>
        <p class="small muted">The CSV has one row per property and status, value and date columns for every checklist item. It opens in Excel and Google Sheets.</p>
      </div>
      <h3 class="h3 no-print">Preview</h3>
      <div class="pack-preview">${packHtml(this.data, this.today)}</div>`;
  }

  // ----- settings -----

  private settingsHtml(): string {
    return `<h2 class="h2" id="view-heading" tabindex="-1">Backup and settings</h2>
      <section class="card" aria-labelledby="backup-heading">
        <h3 class="h3" id="backup-heading">Backup and restore</h3>
        <p>Your checklist is saved only in this browser. Download a backup to keep a copy or move to another device.</p>
        ${this.msgHtml(this.msgs.backup)}
        <div class="cta-row">
          <button type="button" class="btn btn-primary" data-action="download-backup">Download backup</button>
          <label class="btn btn-secondary file-label" for="restore-file">Restore backup</label>
          <input class="sr-only" type="file" id="restore-file" accept="application/json,.json" data-field="restore" />
        </div>
        <p class="small muted">We check the file before restoring and ask before replacing anything.</p>
      </section>
      <section class="card" aria-labelledby="delete-heading">
        <h3 class="h3" id="delete-heading">Delete your data</h3>
        ${this.msgHtml(this.msgs.settings)}
        <p>Removes every checklist detail saved in this browser (keys starting <code>${esc(STORAGE_PREFIX)}</code>).</p>
        <button type="button" class="btn btn-danger" data-action="clear-all">Delete all checklist data</button>
      </section>`;
  }
}

/** A labelled progress bar. With `section`, the label is a button that opens and scrolls to that checklist section. */
function meterHtml(label: string, c: Completeness, id: string, large = false, section?: SectionId): string {
  const name = section
    ? `<button type="button" class="meter-link" id="${id}-label" data-action="go-section" data-section="${section}">${esc(label)}</button>`
    : `<span id="${id}-label">${esc(label)}</span>`;
  return `<div class="meter${large ? ' meter-lg' : ''}" id="${id}">
      <div class="meter-head">${name}<span class="meter-value">${c.percent}% <span class="small muted">(${c.done} of ${c.applicable})</span></span></div>
      <div class="meter-bar" role="progressbar" aria-labelledby="${id}-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.percent}" aria-valuetext="${c.percent}%, ${c.done} of ${c.applicable} done"><span style="width:${c.percent}%"></span></div>
    </div>`;
}

const CERT_ICONS: Record<CertStatus, string> = { expired: '✕', due30: '!', due90: '◷', ok: '✓', no_date: '–', info: 'i' };

function certBadge(status: CertStatus): string {
  return `<span class="cert cert-${status}"><span aria-hidden="true">${CERT_ICONS[status]}</span> ${esc(CERT_STATUS_LABELS[status])}</span>`;
}

// ---------- bootstrap ----------

export function browserDeps(base: string): AppDeps {
  const { storage, warning } = resolveStorage(() => window.localStorage);
  return {
    storage,
    storageWarning: warning,
    fetch: (i, init) => window.fetch(i, init),
    now: () => new Date(),
    confirm: (m) => window.confirm(m),
    print: () => window.print(),
    download: (filename, content, mime) => {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    base,
    count: countEvent,
  };
}

function viewFromHash(hash: string): View {
  const v = hash.replace(/^#/, '');
  return VIEW_IDS.find((x) => x === v) ?? 'checklist';
}

export function mountApp(root: HTMLElement, deps: AppDeps, location: { search: string; hash: string }): App {
  const app = new App(root, deps);
  app.applyRegionParam(location.search);
  app.view = viewFromHash(location.hash);
  app.render();
  return app;
}

export function startBrowserApp(root: HTMLElement): App {
  const deps = browserDeps(root.dataset.base ?? import.meta.env.BASE_URL);
  const app = mountApp(root, deps, window.location);
  if (new URLSearchParams(window.location.search).has('region')) {
    history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  }
  deps.count?.('app_opened');
  window.addEventListener('hashchange', () => {
    app.setView(viewFromHash(window.location.hash));
  });
  window.addEventListener('pagehide', () => app.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') app.flush();
  });
  // Keep data in sync if the app is open in two tabs.
  window.addEventListener('storage', (e) => {
    if (e.key === DATA_KEY && e.newValue) {
      const fresh = loadData(deps.storage);
      app.data = fresh.data;
      app.render();
    }
  });
  return app;
}
