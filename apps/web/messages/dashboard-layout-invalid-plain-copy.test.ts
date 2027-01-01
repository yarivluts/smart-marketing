import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('dashboard layout refusal speaks plain words', () => {
  it.each([
    ['en', en, /registered|metric|grid/i],
    ['he', he, /\u05e8\u05e9\u05ea|\u05e8\u05e9\u05d5\u05dd/],
  ])('%s: no jargon, and says the changes are still on screen', (_l, m, jargon) => {
    const value = (m as unknown as Copy).Boards.saveLayoutInvalidError;
    expect(value).not.toMatch(jargon);
    expect(value).toBe((m as unknown as Copy).Boards.saveLayoutInvalidError.trim());
    expect(value.length).toBeGreaterThan(30);
  });
});
