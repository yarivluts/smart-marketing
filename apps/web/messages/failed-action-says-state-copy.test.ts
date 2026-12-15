import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const CASES = [
  ['ApiKeys', 'originsSaveError'],
  ['SchemaRegistry', 'syncMartsError'],
  ['IngestHealth', 'replayError'],
  ['IngestHealth', 'dismissError'],
  ['IngestHealth', 'reexportError'],
  ['IngestHealth', 'orchestrationTriggerError'],
] as const;

type Bundle = Record<string, Record<string, string>>;

describe('failed actions say what state things were left in', () => {
  it('English says nothing changed / is as it was, and still offers a retry', () => {
    for (const [ns, key] of CASES) {
      const text = (en as unknown as Bundle)[ns][key];
      expect(text, `${ns}.${key}`).toMatch(
        /nothing was (changed|sent)|as it was|still (waiting|listed)/i,
      );
      expect(text, `${ns}.${key}`).toMatch(/try again/i);
    }
  });

  it('Hebrew says the same in Hebrew only, and still offers a retry', () => {
    for (const [ns, key] of CASES) {
      const text = (he as unknown as Bundle)[ns][key];
      expect(text, `${ns}.${key}`).toMatch(/[֐-׿]/);
      expect(text, `${ns}.${key}`).not.toMatch(/[A-Za-z]/);
      expect(text, `${ns}.${key}`).toMatch(/השתנה|נשלח|כפי שהייתה|עדיין/);
      expect(text, `${ns}.${key}`).toMatch(/נסו שוב/);
    }
  });
});
