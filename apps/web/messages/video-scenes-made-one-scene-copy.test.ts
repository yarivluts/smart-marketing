import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from './en.json';
import he from './he.json';

type Bag = Record<string, any>;

/** Dotted path of every object that holds `key` as a string. */
function holders(o: Bag, key: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') out.push(...holders(v, key, prefix ? `${prefix}.${k}` : k));
    else if (typeof v === 'string' && k === key) out.push(prefix);
  }
  return out;
}

const cases: Array<[string, string]> = [
  ['stageVideoValue', 'total'],
  ['progress', 'total'],
  ['videoScenes', 'scenes'],
];

describe('scenes-made sentences read right for a one-scene video', () => {
  for (const [locale, bag] of [['en', en], ['he', he]] as const) {
    for (const [key, totalName] of cases) {
      it(`${locale} ${key}`, () => {
        const ns = holders(bag as Bag, key).find((n) => {
          const t = createTranslator({ locale, messages: bag as any, namespace: n as any }) as any;
          return /scene|סצנ/.test(String(t.raw(key)));
        });
        expect(ns).toBeTruthy();
        const t = createTranslator({ locale, messages: bag as any, namespace: ns as any }) as any;
        const one = t(key, { rendered: 0, [totalName]: 1 }) as string;
        const many = t(key, { rendered: 2, [totalName]: 3 }) as string;
        expect(one).not.toMatch(/scenes|סצנות/);
        expect(many).toContain('3');
      });
    }
  }
});
