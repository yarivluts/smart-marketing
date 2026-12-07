import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('Funnel page: heading uses the same name as its menu link', () => {
  it('en: heading and tab title say "Where people drop off"', () => {
    const c = en as unknown as Copy;
    expect(c.Funnel.metaTitle).toBe(c.OrgDetailPage.projectFunnelLink);
    expect(c.Funnel.title).toBe('Where people drop off for {projectName}');
  });

  it('he: heading and tab title match the menu link', () => {
    const c = he as unknown as Copy;
    expect(c.Funnel.metaTitle).toBe(c.OrgDetailPage.projectFunnelLink);
    expect(c.Funnel.title).toBe('איפה אנשים נושרים עבור {projectName}');
  });
});
