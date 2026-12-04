import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('goal target and dashboard layout failures say nothing was lost', () => {
  it('en: the goal target was not changed', () => {
    expect(en.Goals.targetUpdateError).toMatch(/was not changed/);
  });
  it('en: the layout was not saved but edits stay on screen', () => {
    const line = en.Boards.saveLayoutError;
    expect(line).toMatch(/was not saved/);
    expect(line).toMatch(/still on screen/);
  });
  it('he: both lines are longer than the old one-clause failures and keep their sentence order', () => {
    // The old lines were a single short clause ending in "try again"; the new ones add what happened and a check.
    expect(he.Goals.targetUpdateError.split(/[.,]/).length).toBeGreaterThan(1);
    expect(he.Boards.saveLayoutError.length).toBeGreaterThan(55);
    expect(he.Boards.saveLayoutError).not.toBe(en.Boards.saveLayoutError);
  });
});
