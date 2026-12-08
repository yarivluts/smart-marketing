import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('new project "name required" copy', () => {
  it('tells a newcomer what to type, with an example, like the organization form', () => {
    expect(en.NewProjectPage.nameRequired).toMatch(/for example/i);
    expect(en.NewProjectPage.nameRequired).not.toMatch(/could not|error|failed/i);
  });

  it('has its own Hebrew wording', () => {
    expect(he.NewProjectPage.nameRequired).toBeTruthy();
    expect(he.NewProjectPage.nameRequired).not.toBe(en.NewProjectPage.nameRequired);
  });
});
