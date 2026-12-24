/**
 * Links from short statutory citations ("Sch 3 Pt 2 para 11(a)") to the provision on legislation.gov.uk.
 *
 * URL forms checked live: /schedule/<S>/paragraph/<N>/made returns 200, with sub-paragraphs as
 * #schedule-<S>-paragraph-<N>-<letter>. Schedule 3 numbers its paragraphs continuously across its
 * two Parts, so the Part is not in a paragraph's URL.
 */
import { SI_URL, ref as reference } from './reference.ts';
import { esc } from '../site/html.ts';

export type ScheduleNumber = 2 | 3;
export type PartNumber = 1 | 2;

export interface Citation {
  schedule: ScheduleNumber;
  /** Schedule 3 only. */
  part?: PartNumber;
  paragraph: number;
  /** Sub-paragraph letter, lower case. */
  letter?: string;
}

/** https://www.legislation.gov.uk/uksi/2026/1246 */
const SI_BASE = SI_URL.replace(/\/made\/?$/, '');

const CITATION_RE = /^\s*Sch\s*(?:(2)|(3)\s*Pt\s*([12]))\s*para\s*(\d+)\s*(?:\(\s*([a-z])\s*\))?\s*$/i;

/** Whether the paragraph exists in that Schedule or Part; other numbers are 404s on legislation.gov.uk. */
function paragraphExists(part: PartNumber | undefined, paragraph: number): boolean {
  const { landlord, dwelling_part_1: part1, dwelling_part_2: part2 } = reference.required_information.regulation_items.counts;
  if (part === undefined) return paragraph >= 1 && paragraph <= landlord;
  return part === 1
    ? paragraph >= 1 && paragraph <= part1
    : paragraph > part1 && paragraph <= part1 + part2;
}

/** Parse "Sch 2 para N" or "Sch 3 Pt P para N", optionally followed by "(a)". Null if not recognised. */
export function parseCitation(ref: string): Citation | null {
  const m = CITATION_RE.exec(ref);
  if (!m) return null;
  const schedule: ScheduleNumber = m[1] ? 2 : 3;
  const part = m[3] ? (Number(m[3]) as PartNumber) : undefined;
  const paragraph = Number(m[4]);
  if (!paragraphExists(part, paragraph)) return null;
  const citation: Citation = { schedule, paragraph };
  if (part) citation.part = part;
  if (m[5]) citation.letter = m[5].toLowerCase();
  return citation;
}

/** Direct (no redirect) URL of the cited paragraph, or null if the citation is not recognised. */
export function citationUrl(ref: string): string | null {
  const c = parseCitation(ref);
  if (!c) return null;
  const fragment = c.letter ? `#schedule-${c.schedule}-paragraph-${c.paragraph}-${c.letter}` : '';
  return `${SI_BASE}/schedule/${c.schedule}/paragraph/${c.paragraph}/made${fragment}`;
}

/** "Schedule 3, Part 2, paragraph 11(a)"; unrecognised text is returned unchanged. */
export function citationLabel(ref: string): string {
  const c = parseCitation(ref);
  if (!c) return ref;
  return `Schedule ${c.schedule}, ${c.part ? `Part ${c.part}, ` : ''}paragraph ${c.paragraph}${c.letter ? `(${c.letter})` : ''}`;
}

export function scheduleUrl(schedule: 1 | ScheduleNumber, part?: PartNumber): string {
  return `${SI_BASE}/schedule/${schedule}${part ? `/part/${part}` : ''}/made`;
}

function legislationLink(url: string, text: string, label: string, className?: string): string {
  const title = esc(`Read ${label} on legislation.gov.uk (opens in a new tab)`);
  const cls = esc(className ? `cite-link ${className}` : 'cite-link');
  return `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${title}" aria-label="${title}">${esc(text)}</a>`;
}

/** The citation as a link, keeping its original text. Unrecognised text comes back escaped, without a link. */
export function citationLinkHtml(ref: string, opts: { className?: string } = {}): string {
  const url = citationUrl(ref);
  return url ? legislationLink(url, ref, citationLabel(ref), opts.className) : esc(ref);
}

/** "Schedule 2" or "Schedule 3 Part 1" as a link to that Schedule or Part. */
export function scheduleLinkHtml(schedule: 1 | 2): string;
export function scheduleLinkHtml(schedule: 3, part?: PartNumber): string;
export function scheduleLinkHtml(schedule: 1 | ScheduleNumber, part?: PartNumber): string {
  const text = `Schedule ${schedule}${part ? ` Part ${part}` : ''}`;
  return legislationLink(scheduleUrl(schedule, part), text, part ? `Schedule ${schedule}, Part ${part}` : text);
}
