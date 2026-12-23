/**
 * Geometry for the Gantt-style region timeline: a 12-month axis from the first day of the month the
 * rollout starts to the first day of the month after the last deadline. Positions are fractions (0–1).
 */
import { REGIONS, type Region } from './reference.ts';
import { MONTHS, addMonths, daysBetween } from './dates.ts';

export interface TimelineAxis {
  start: string;
  /** Exclusive end: first day of the month after the last deadline. */
  end: string;
  /** Month labels in order, e.g. ["Dec", "Jan", …]. */
  months: string[];
}

function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function timelineAxis(regions: readonly Region[] = REGIONS): TimelineAxis {
  const start = monthStart(regions[0]!.registration_opens);
  const end = addMonths(monthStart(regions[regions.length - 1]!.deadline), 1);
  const months: string[] = [];
  for (let d = start; d < end; d = addMonths(d, 1)) months.push(MONTHS[Number(d.slice(5, 7)) - 1]!.slice(0, 3));
  return { start, end, months };
}

/** Fraction of the axis at the start of the given day, clamped to 0–1. */
export function axisPosition(axis: TimelineAxis, iso: string): number {
  const f = daysBetween(axis.start, iso) / daysBetween(axis.start, axis.end);
  return Math.min(1, Math.max(0, f));
}

/** Left offset and width of a region's bar. The deadline day is included (open until midnight). */
export function barGeometry(axis: TimelineAxis, region: Region): { left: number; width: number } {
  const totalDays = daysBetween(axis.start, axis.end);
  const left = axisPosition(axis, region.registration_opens);
  const right = Math.min(1, (daysBetween(axis.start, region.deadline) + 1) / totalDays);
  return { left, width: right - left };
}

/** Where "Today" sits on the axis, or null when today is outside the rollout timeline. */
export function todayPosition(axis: TimelineAxis, today: string): number | null {
  if (today < axis.start || today >= axis.end) return null;
  return axisPosition(axis, today);
}
