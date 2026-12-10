import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from './en.json';
import he from './he.json';

const tr = (locale: 'en' | 'he') =>
  createTranslator({ locale, messages: locale === 'en' ? en : he, namespace: 'BillingOpsFeed' } as never) as unknown as (
    key: string,
    values: Record<string, number>,
  ) => string;

describe('recovered-payments durations use words, not abbreviations', () => {
  it('English: one and many, no "h"/"d" shorthand', () => {
    const t = tr('en');
    expect(t('recoveryDurationHours', { hours: 1 })).toBe('1 hour');
    expect(t('recoveryDurationHours', { hours: 5 })).toBe('5 hours');
    expect(t('recoveryDurationDays', { days: 1 })).toBe('1 day');
    expect(t('recoveryDurationDays', { days: 3 })).toBe('3 days');
  });

  it('Hebrew: one, two and many forms, no abbreviation', () => {
    const t = tr('he');
    expect(t('recoveryDurationHours', { hours: 1 })).toBe(he.BillingOpsFeed.recoveryDurationHours.match(/one \{([^}]+)\}/)![1]);
    expect(t('recoveryDurationHours', { hours: 5 })).toContain('5');
    expect(t('recoveryDurationHours', { hours: 5 })).not.toContain('׳');
    expect(t('recoveryDurationDays', { days: 2 })).not.toMatch(/\d/);
    expect(t('recoveryDurationDays', { days: 4 })).toContain('4');
  });
});
