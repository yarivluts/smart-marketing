import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Errors = Record<string, string>;
const errorsOf = (m: unknown) => (m as { MetaConnect: { errors: Errors } }).MetaConnect.errors;

describe('Facebook connect: unfinished login message', () => {
  it('en: says the login was not finished and what to do, without "has not returned"', () => {
    const line = errorsOf(en).not_authorized;
    expect(line).toMatch(/not finished/i);
    expect(line).toMatch(/start again/i);
    expect(line).not.toMatch(/returned/i);
  });

  it('he: says the login did not finish and to start again', () => {
    const line = errorsOf(he).not_authorized;
    expect(line).toContain('לא הסתיימה');
    expect(line).toContain('התחילו מחדש');
    expect(line).not.toContain('עוד לא החזיר');
  });
});
