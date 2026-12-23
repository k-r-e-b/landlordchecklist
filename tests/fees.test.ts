import { describe, expect, it } from 'vitest';
import { ref } from '../src/lib/reference.ts';
import { formatGbp, proRataFee } from '../src/lib/fees.ts';

describe('pro-rata fee', () => {
  it('matches GOV.UK: £5.34 when registering on 15 December 2026', () => {
    const f = proRataFee('2026-12-15');
    expect(f.yearLength).toBe(365);
    expect(f.remainingDays).toBe(365);
    expect(f.freeDays).toBe(335);
    expect(f.gbp).toBe(5.34);
    expect(formatGbp(f.gbp)).toBe('£5.34');
  });

  it('matches GOV.UK: £39.60 when registering on 25 June 2027 (leap year length 366)', () => {
    const f = proRataFee('2027-06-25');
    expect(f.yearLength).toBe(366);
    expect(f.remainingDays).toBe(366);
    expect(f.freeDays).toBe(143);
    expect(f.gbp).toBe(39.6);
    expect(formatGbp(f.gbp)).toBe('£39.60');
  });

  it.each(ref.fees.rollout_prorata.official_examples.map((e) => [e.registration_date, e.fee_gbp]))(
    'every official example in the data: %s gives £%s',
    (date, fee) => {
      expect(proRataFee(date).gbp).toBe(fee);
    },
  );

  it('always rounds down to the penny', () => {
    // 6500 * 30 / 365 = 534.2465… pence -> 534
    expect(proRataFee('2026-12-15').pence).toBe(534);
    // 6500 * 223 / 366 = 3960.38… pence -> 3960
    expect(proRataFee('2027-06-25').pence).toBe(3960);
  });

  it('charges the full £65 for a first property registered once charging has started', () => {
    const f = proRataFee('2027-11-15');
    expect(f.freeDays).toBe(0);
    expect(f.gbp).toBe(65);
    expect(formatGbp(f.gbp)).toBe('£65');
  });

  it('registering on 14 November 2027 leaves exactly 1 free day', () => {
    const f = proRataFee('2027-11-14');
    expect(f.freeDays).toBe(1);
    expect(f.pence).toBe(Math.floor((6500 * 365) / 366));
  });

  it('uses the first registration date as the renewal anchor for later properties', () => {
    // First property 15 Dec 2026 -> renewal 15 Dec 2027. Second property on 1 Mar 2027.
    const f = proRataFee('2027-03-01', '2026-12-15');
    expect(f.renewalDate).toBe('2027-12-15');
    expect(f.remainingDays).toBe(289);
    expect(f.freeDays).toBe(259);
    expect(f.pence).toBe(Math.floor((6500 * 30) / 365));
  });

  it('formats pounds British-style', () => {
    expect(formatGbp(17)).toBe('£17');
    expect(formatGbp(7000)).toBe('£7,000');
  });
});
