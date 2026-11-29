import { describe, expect, it } from 'vitest';
import he from './he.json';

function collect(node: unknown, key: string, out: string[]): void {
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string' && k === key) out.push(v);
      else collect(v, key, out);
    }
  }
}

function find(key: string): string[] {
  const out: string[] = [];
  collect(he, key, out);
  return out;
}

describe('Hebrew "continue" buttons on sign-in and setup speak to everyone', () => {
  it('use the plural imperative', () => {
    expect(find('signInWithGoogle')).toEqual(['המשיכו עם Google']);
    expect(find('sourceContinueButton')).toEqual(['המשיכו']);
    expect(find('sourceContinueWithoutDataButton')).toEqual(['המשיכו ללא נתונים']);
    for (const v of [...find('cardContinueSetup'), ...find('globalContinue')]) {
      expect(v).toBe('המשיכו בהגדרה');
    }
  });
});
