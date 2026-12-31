import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('setup journey description', () => {
  it('en says steps tick off by themselves and where a click leads', () => {
    const d = (en as unknown as Copy).Onboarding.journeyDescription;
    expect(d).toMatch(/ticked off automatically/);
    expect(d).toMatch(/go to the page where you do it/);
    expect(d).not.toMatch(/open where it is done/);
  });

  it('he is present, plain and free of Latin letters', () => {
    const d = (he as unknown as Copy).Onboarding.journeyDescription;
    expect(d).toMatch(/אוטומטית/);
    expect(d).not.toMatch(/[A-Za-z]/);
  });
});
