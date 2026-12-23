import { describe, expect, it } from 'vitest';
import { REGIONS } from '../src/lib/reference.ts';
import { barGeometry, timelineAxis, todayPosition } from '../src/lib/timeline.ts';

describe('region timeline geometry', () => {
  const axis = timelineAxis();

  it('spans the 12 months from December 2026 to November 2027', () => {
    expect(axis.start).toBe('2026-12-01');
    expect(axis.end).toBe('2027-12-01');
    expect(axis.months).toEqual(['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']);
  });

  it('places every bar inside the axis, in rollout order, each about a quarter of the year', () => {
    let prev = -1;
    for (const r of REGIONS) {
      const { left, width } = barGeometry(axis, r);
      expect(left).toBeGreaterThan(prev);
      expect(left + width).toBeLessThanOrEqual(1);
      expect(width).toBeGreaterThan(0.24);
      expect(width).toBeLessThan(0.26);
      prev = left;
    }
  });

  it('puts "Today" on the axis only during the rollout year', () => {
    expect(todayPosition(axis, '2026-11-30')).toBeNull();
    expect(todayPosition(axis, '2026-12-01')).toBe(0);
    expect(todayPosition(axis, '2026-12-21')).toBeCloseTo(20 / 365, 5);
    expect(todayPosition(axis, '2027-12-01')).toBeNull();
  });
});
