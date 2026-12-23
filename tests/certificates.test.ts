import { describe, expect, it } from 'vitest';
import { certStatusFor, certificateDashboard, certificatesForProperty, worstCertStatus } from '../src/lib/certificates.ts';
import { newProperty } from '../src/lib/store.ts';

const today = '2026-12-21';

describe('certificate status', () => {
  it.each([
    ['2026-12-20', 'expired'],
    ['2026-12-21', 'due30'],
    ['2027-01-20', 'due30'],
    ['2027-01-21', 'due90'],
    ['2027-03-21', 'due90'],
    ['2027-03-22', 'ok'],
  ])('due %s -> %s', (due, status) => {
    expect(certStatusFor(due, today).status).toBe(status);
  });
});

describe('certificate dashboard', () => {
  it('suggests a gas check 12 months after issue, labelled as a suggestion', () => {
    const p = newProperty('A');
    p.items.t_gas_issue = { status: 'have_it', date: '2026-01-10' };
    const [gas] = certificatesForProperty(p, today).filter((e) => e.kind === 'gas');
    expect(gas!.dueDate).toBe('2027-01-10');
    expect(gas!.suggested).toBe(true);
    expect(gas!.status).toBe('due30');
  });

  it('skips gas while it is Not applicable (no gas supply)', () => {
    expect(certificatesForProperty(newProperty('A'), today).some((e) => e.kind === 'gas')).toBe(false);
  });

  it('handles EICR expiry and EIC issue dates', () => {
    const p = newProperty('A');
    p.items.t_eicr_date = { status: 'have_it', date: '2026-11-01', dateKind: 'eicr_expiry' };
    expect(certificatesForProperty(p, today).find((e) => e.kind === 'electrical')!.status).toBe('expired');
    p.items.t_eicr_date = { status: 'have_it', date: '2025-01-01', dateKind: 'eic_issue' };
    const eic = certificatesForProperty(p, today).find((e) => e.kind === 'electrical')!;
    expect(eic.status).toBe('info');
    expect(eic.dueDate).toBeUndefined();
  });

  it('includes a licence only when an expiry date is entered', () => {
    const p = newProperty('A');
    expect(certificatesForProperty(p, today).some((e) => e.kind === 'licence')).toBe(false);
    p.items.t_licence = { status: 'have_it', date: '2027-02-01' };
    expect(certificatesForProperty(p, today).find((e) => e.kind === 'licence')!.status).toBe('due90');
  });

  it('sorts by soonest across properties, undated last', () => {
    const a = newProperty('A');
    a.items.t_epc = { status: 'have_it', date: '2030-01-01' };
    const b = newProperty('B');
    b.items.t_eicr_date = { status: 'have_it', date: '2026-12-01', dateKind: 'eicr_expiry' };
    b.items.t_licence = { status: 'have_it', date: '2027-06-01' };
    const list = certificateDashboard([a, b], today);
    expect(list.map((e) => `${e.propertyName}:${e.kind}`)).toEqual(['B:electrical', 'B:licence', 'A:epc', 'A:electrical', 'B:epc']);
    expect(worstCertStatus(b, today)).toBe('expired');
  });
});
