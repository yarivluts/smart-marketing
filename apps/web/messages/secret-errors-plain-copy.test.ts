import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KEYS = ['setSecretError', 'rotateSecretKeyError', 'clearSecretError'] as const;

describe('secret failure messages say what state things are in', () => {
  it('English says nothing was changed, or that the secret is still saved', () => {
    for (const key of KEYS) {
      expect(en.ResourceLibrary[key]).toMatch(/nothing was changed|still saved/i);
      expect(en.ResourceLibrary[key]).not.toMatch(/^Couldn't/);
    }
  });

  it('Hebrew says the same', () => {
    for (const key of KEYS) {
      expect(he.ResourceLibrary[key]).toMatch(/לא שונה דבר|עדיין שמור/);
    }
  });
});
