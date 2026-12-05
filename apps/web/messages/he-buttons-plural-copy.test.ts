import { describe, expect, it } from 'vitest';
import he from './he.json';

function collect(node: unknown, path: string, out: Array<[string, string]>): void {
  if (typeof node === 'string') out.push([path, node]);
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collect(v, `${path}.${k}`, out);
  }
}

describe('Hebrew buttons speak to everyone, like the rest of the app', () => {
  const all: Array<[string, string]> = [];
  collect(he, 'he', all);

  it('has no masculine-only singular save/create/add/delete/remove/edit buttons', () => {
    const bad = all.filter(
      ([key, text]) =>
        /(Button|Btn|Goal|Filter|Settings)$/.test(key) &&
        /^(שמור|צור|הוסף|מחק|הסר|ערוך) /.test(text),
    );
    expect(bad).toEqual([]);
  });

  it('uses the plural imperatives', () => {
    const texts = new Set(all.map(([, t]) => t));
    for (const t of ['שמרו הגדרות', 'צרו יעד', 'הוסיפו מסנן', 'מחקו יעד', 'ערכו פריסה']) {
      expect(texts.has(t)).toBe(true);
    }
  });
});

describe('Hebrew bare Delete / Save buttons on customer groups and win rules', () => {
  it('speaks to everyone', () => {
    const segments = he.Segments;
    const winRules = he.WinRules;
    expect(segments.deleteButton).toBe('מחקו');
    expect(segments.saveSegment).toBe('שמרו');
    expect(winRules.deleteRule).toBe('מחקו');
  });
});

describe('Hebrew remove / cancel / edit / send / close buttons', () => {
  const all: Array<[string, string]> = [];
  collect(he, 'he', all);

  it('are not bare masculine singular imperatives', () => {
    const bad = all.filter(([, text]) =>
      ['הסר', 'בטל', 'ערוך', 'שלח', 'סגור', 'בטל צימוד', 'המשך את האוטומציה'].includes(text),
    );
    expect(bad).toEqual([]);
  });

  it('use the plural forms', () => {
    const texts = new Set(all.map(([, t]) => t));
    for (const t of [
      'הסירו',
      'בטלו',
      'ערכו',
      'שלחו',
      'סגרו',
      'בטלו צימוד',
      'המשיכו את האוטומציה',
    ]) {
      expect(texts.has(t)).toBe(true);
    }
  });
});

describe('Hebrew customer search button', () => {
  it('speaks to everyone', () => {
    expect(he.Customers.searchButton).toBe('חפשו לקוחות');
  });
});
