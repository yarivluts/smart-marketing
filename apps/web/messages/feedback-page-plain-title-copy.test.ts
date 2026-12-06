import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('Feedback page: heading and intro in plain words', () => {
  it('en: the heading matches the menu name and the intro explains NPS', () => {
    const m = (en as unknown as Copy).Feedback;
    expect(m.title).toBe('Customer feedback for {projectName}');
    expect(m.metaTitle).toBe('Customer feedback');
    expect(m.description).toMatch(/recommend you/);
  });

  it('he: the heading is plain Hebrew and the intro explains NPS', () => {
    const m = (he as unknown as Copy).Feedback;
    expect(m.title).toBe('משוב מלקוחות עבור {projectName}');
    expect(m.description).toMatch(/ימליצו עליכם/);
  });
});
