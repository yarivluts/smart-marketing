import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const keys = ['actionsHeading', 'searchAuditPlaceholder', 'auditEmptyNote'] as const;

describe('AI helper queue and history use plain words', () => {
  it.each(keys)('%s has no queue / audit jargon in English', (key) => {
    expect(en.Automation[key]).not.toMatch(/queue|audit|trail/i);
  });

  it('the empty history says what appears there and how to clear a search', () => {
    expect(en.Automation.auditEmptyNote).toMatch(/undo/i);
    expect(en.Automation.auditEmptyNote).toMatch(/clear/i);
  });

  it.each(keys)('%s is translated into Hebrew and differs from English', (key) => {
    expect(he.Automation[key]).toBeTruthy();
    expect(he.Automation[key]).not.toBe(en.Automation[key]);
  });

  it.each(keys)('%s has no leftover Hebrew jargon words', (key) => {
    expect(he.Automation[key]).not.toMatch(/ביקורת|יומן|תור/);
  });
});
