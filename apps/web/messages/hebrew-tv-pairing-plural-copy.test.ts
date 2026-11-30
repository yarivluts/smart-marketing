import { describe, expect, it } from 'vitest';
import he from './he.json';

// The pairing-code error was the one line that told a person "ask" in the singular while the rest of the app
// speaks to everyone in the plural. Written as escapes: Hebrew stays out of code files.
const SINGULAR_ASK = /(^|[\s.])בקש(?![א-ת])/;
const PLURAL_ASK = 'בקשו';

describe('TV pairing error speaks in the plural', () => {
  const text = (he as unknown as { TvPairing: Record<string, string> }).TvPairing.claimErrorInvalidCode;

  it('asks in the plural', () => {
    expect(text).toContain(PLURAL_ASK);
  });

  it('has no singular "ask"', () => {
    expect(SINGULAR_ASK.test(text)).toBe(false);
  });
});
