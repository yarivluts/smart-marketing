import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('a failed sync run, TV settings save or install check says what state things are in', () => {
  it('en: says nothing changed / what is still in use, and offers a retry', () => {
    expect(en.ProjectPlugins.sourceRunError).toMatch(/did not start, so nothing was changed/);
    expect(en.TvPairing.editSettingsError).toMatch(/not saved .* previous ones/);
    expect(en.Installation.checkError).toMatch(/did not run, so nothing was changed/);
    for (const t of [en.ProjectPlugins.sourceRunError, en.TvPairing.editSettingsError, en.Installation.checkError]) {
      expect(t).toMatch(/try again/i);
    }
  });

  it('he: says nothing changed and offers a retry', () => {
    expect(he.ProjectPlugins.sourceRunError).toContain('שום דבר לא השתנה');
    expect(he.TvPairing.editSettingsError).toContain('בהגדרות הקודמות');
    expect(he.Installation.checkError).toContain('שום דבר באתר שלכם לא השתנה');
    for (const t of [he.ProjectPlugins.sourceRunError, he.TvPairing.editSettingsError, he.Installation.checkError]) {
      expect(t).toContain('נסו שוב');
    }
  });
});
