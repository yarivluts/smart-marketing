import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from './en.json';
import he from './he.json';

type Bag = Record<string, any>;

function find(o: Bag, key: string): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string' && k === key) out.push(v);
    else if (v && typeof v === 'object') out.push(...find(v, key));
  }
  return out;
}

const keys = ['arrivalsHourly', 'arrivalsDaily', 'topValuesDescription'];

describe('record feed sentences read right for one record', () => {
  for (const [locale, bag] of [['en', en], ['he', he]] as const) {
    for (const key of keys) {
      it(`${locale} ${key} has no "1 records"`, () => {
        expect(find(bag as Bag, key).length).toBe(1);
        const section = Object.entries(bag as Bag).find(([, v]) => v && typeof v === 'object' && key in v)?.[0];
        expect(section).toBeTruthy();
        const t = createTranslator({ locale, messages: bag as any, namespace: section as any }) as any;
        const one = t(key, { count: 1 }) as string;
        const many = t(key, { count: 5 }) as string;
        expect(one).not.toMatch(/\b1\b/);
        expect(many).toContain('5');
      });
    }
  }
});
