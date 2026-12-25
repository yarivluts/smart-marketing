import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

type Copy = Record<string, Record<string, string>>;

describe('Support and Feedback pages: sidebar names say whose they are', () => {
  it.each([
    ['en', en],
    ['he', he],
  ] as const)('%s: sidebar link matches the page tab title', (_l, messages) => {
    const m = messages as unknown as Copy;
    expect(m.OrgDetailPage.projectSupportLink).toBe(m.Support.metaTitle);
    expect(m.OrgDetailPage.projectFeedbackLink).toBe(m.Feedback.metaTitle);
  });

  it('en names the customers instead of a bare "Support" or "Feedback"', () => {
    const m = en as unknown as Copy;
    expect(m.OrgDetailPage.projectSupportLink).toBe('Customer support');
    expect(m.OrgDetailPage.projectFeedbackLink).toBe('Customer feedback');
  });
});
