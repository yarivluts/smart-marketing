import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from './en.json';
import he from './he.json';

describe('Ad Studio image progress reads right for a one-image ad', () => {
  for (const [locale, bag] of [['en', en], ['he', he]] as const) {
    it(`${locale} stageImagesValue`, () => {
      const t = createTranslator({ locale, messages: bag as any, namespace: 'AdStudio' as any }) as any;
      const one = t('stageImagesValue', { current: 0, total: 1 }) as string;
      const many = t('stageImagesValue', { current: 2, total: 3 }) as string;
      expect(one).not.toMatch(/images|תמונות/);
      expect(one).toMatch(/1|אחת/);
      expect(many).toContain('3');
    });
  }
});
