import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('the Ad Studio plan headings use plain words', () => {
  it('says what the ads will say and what people search for, not "angles" or "themes"', () => {
    expect(en.AdStudio.plan.anglesTitle).toBe('What the ads will say');
    expect(en.AdStudio.plan.themesTitle).toBe('What people search for');
    expect(en.AdStudio.plan.anglesTitle).not.toMatch(/angle|messaging/i);
    expect(en.AdStudio.plan.themesTitle).not.toMatch(/theme/i);
  });

  it('has the same plain headings in Hebrew', () => {
    expect(he.AdStudio.plan.anglesTitle).toBe('מה המודעות יגידו');
    expect(he.AdStudio.plan.themesTitle).toBe('מה אנשים מחפשים');
  });
});
