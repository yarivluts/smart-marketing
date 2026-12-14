import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KEYS = ['renderAllCost', 'renderAllOverLimit', 'instructionsHintCost', 'instructionsHintOverLimit'] as const;

function tr(locale: 'en' | 'he') {
  const t = createTranslator({ locale, messages: locale === 'en' ? en : he, namespace: 'AdStudio.video' });
  return (key: (typeof KEYS)[number], values: Record<string, number>) => t(key, values);
}

describe('Ad Studio video-seconds sentences use words and proper plurals', () => {
  const tEn = tr('en');
  const tHe = tr('he');

  it('English spells out seconds and handles one second', () => {
    expect(tEn('renderAllCost', { seconds: 1, left: 20 })).toBe('Uses 1 second of the 20 seconds of video left today.');
    expect(tEn('renderAllOverLimit', { seconds: 13, left: 1 })).toBe('Needs 13 seconds of video, but only 1 second is left today.');
    expect(tEn('instructionsHintCost', { count: 1, seconds: 8, left: 1 })).toBe(
      'Saves and makes 1 scene (8 seconds of 1 second left today).',
    );
  });

  it('Hebrew uses full words with singular and dual forms, no abbreviation', () => {
    expect(tHe('renderAllCost', { seconds: 1, left: 2 })).toBe('ינצלו שנייה אחת מתוך שתי שניות של הווידאו שנותרו היום.');
    expect(tHe('renderAllOverLimit', { seconds: 13, left: 6 })).toBe('נדרשות 13 שניות של וידאו, אבל נותרו היום רק 6 שניות.');
    for (const k of KEYS) expect(tHe(k, { count: 2, seconds: 8, left: 5 })).not.toContain('שנ׳');
  });

  it('never prints a bare "Ns" in the English sentences', () => {
    for (const k of KEYS) expect(tEn(k, { count: 2, seconds: 8, left: 5 })).not.toMatch(/\d+s\b/);
  });
});
