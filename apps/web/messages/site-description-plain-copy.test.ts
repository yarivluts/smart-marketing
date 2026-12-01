import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const load = (locale: string) =>
  JSON.parse(readFileSync(path.join(__dirname, `${locale}.json`), 'utf8')) as {
    Metadata: { description: string };
  };

describe('site-wide description (shown in search results and link previews)', () => {
  it('says in plain words what GrowthOS does, not "analytics platform"', () => {
    const en = load('en').Metadata.description;
    expect(en).not.toMatch(/multi-vertical|analytics platform/i);
    expect(en).toMatch(/You only approve/);
  });

  it('is plain in Hebrew too', () => {
    const he = load('he').Metadata.description;
    expect(he).not.toMatch(/רב-תחומית|אנליטיקת/);
    expect(he).toMatch(/אתם רק מאשרים/);
  });
});
