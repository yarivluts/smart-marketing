import { describe, expect, it } from 'vitest';
import he from './he.json';

describe('Hebrew "continue" buttons on sign-in and setup speak to everyone', () => {
  it('use the plural imperative', () => {
    expect(he.Auth.signInWithGoogle).toBe('המשיכו עם Google');
    const onboarding = Object.values(he).filter(
      (v): v is Record<string, unknown> => typeof v === 'object' && v !== null,
    );
    const all = onboarding.flatMap((section) => Object.entries(section));
    const find = (key: string) => all.filter(([k]) => k === key).map(([, v]) => v);
    expect(find('sourceContinueButton')).toEqual(['המשיכו']);
    expect(find('sourceContinueWithoutDataButton')).toEqual(['המשיכו ללא נתונים']);
    for (const v of [...find('cardContinueSetup'), ...find('globalContinue')]) {
      expect(v).toBe('המשיכו בהגדרה');
    }
  });
});
