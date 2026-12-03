import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KEYS = [
  'rollbackManual',
  'rollbackGuardrail',
  'rollbackOther',
  'rollbackButton',
  'statusRolledBack',
  'rollbackSuccess',
  'rollbackError',
] as const;

describe('undoing an AI change is described in plain words', () => {
  it('English says "undo", never "roll back"', () => {
    for (const key of KEYS) expect(en.Automation[key], key).not.toMatch(/roll(ed)?\s?back/i);
  });

  it('Hebrew has no English word and speaks to everyone', () => {
    for (const key of KEYS) {
      expect(he.Automation[key].replace(/\{[^}]*\}/g, ""), key).not.toMatch(/[A-Za-z]/);
    }
    expect(he.Automation.rollbackError).toMatch(/נסו/);
  });

  it('never shows a raw reason code in the undone lines', () => {
    for (const key of ['rollbackManual', 'rollbackGuardrail', 'rollbackOther'] as const) {
      expect(en.Automation[key]).not.toContain('{reason}');
      expect(he.Automation[key]).not.toContain('{reason}');
    }
  });
});

describe('failed saves and undos say nothing was changed', () => {
  it('English says what state things are in', () => {
    expect(en.Automation.policySetError).toMatch(/nothing was saved/i);
    expect(en.Automation.rollbackError).toMatch(/still as it was/i);
  });

  it('Hebrew says it too', () => {
    expect(he.Automation.policySetError).toContain('שום דבר לא נשמר');
    expect(he.Automation.rollbackError).toContain('נשאר כפי שהיה');
  });
});
