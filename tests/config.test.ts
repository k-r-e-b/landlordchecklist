import { describe, expect, it } from 'vitest';
import * as config from '../src/config.ts';

describe('config (free v1)', () => {
  it('has no price, payment or licence settings', () => {
    expect(Object.keys(config).sort()).toEqual(['APP_NAME', 'FEEDBACK_EMAIL', 'SITE_UPDATED', 'SOURCE_URL', 'feedbackMailto']);
    expect(config.APP_NAME).toBe('Landlord Register-Ready');
  });

  it('builds a percent-encoded feedback mailto link', () => {
    const url = config.feedbackMailto();
    expect(url).toBe(
      'mailto:feedback@landlordchecklist.uk?subject=Landlord%20Register-Ready%3A%20bug%20report%20or%20suggestion'
      + '&body=Page%3A%0AWhat%20went%20wrong%20or%20could%20be%20improved%3A',
    );
    const params = new URL(url).searchParams;
    expect(params.get('subject')).toBe('Landlord Register-Ready: bug report or suggestion');
    expect(params.get('body')).toBe('Page:\nWhat went wrong or could be improved:');
  });
});
