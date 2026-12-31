import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from './en.json';
import he from './he.json';

describe('Ads on/off confirmation toast', () => {
  const enT = createTranslator({ locale: 'en', messages: en, namespace: 'Campaigns' });
  const heT = createTranslator({ locale: 'he', messages: he, namespace: 'Campaigns' });

  it('says the ad is on or paused instead of "status updated"', () => {
    expect(enT('actionSuccessToast', { name: 'Spring', status: 'enabled' })).toBe('Ad "Spring" is now on.');
    expect(enT('actionSuccessToast', { name: 'Spring', status: 'paused' })).toBe('Ad "Spring" is now paused.');
    expect(en.Campaigns.actionSuccessToast).not.toMatch(/status updated/i);
  });

  it('keeps the Hebrew wording in step', () => {
    const on = heT('actionSuccessToast', { name: 'x', status: 'enabled' });
    const off = heT('actionSuccessToast', { name: 'x', status: 'paused' });
    expect(on).not.toBe(off);
    expect(on).toContain('"x"');
    expect(he.Campaigns.actionSuccessToast).toContain('{status, select');
  });
});
