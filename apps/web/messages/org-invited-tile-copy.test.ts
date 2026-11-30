import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

describe('the organization page invitations tile says what it counts', () => {
  it('English says the invitations are not yet accepted, not just "out"', () => {
    expect(en.OrgDetailPage.kpiInvited).toMatch(/not yet accepted/i);
    expect(en.OrgDetailPage.kpiInvited).not.toMatch(/\bout\b/i);
  });

  it('Hebrew says the invitations were not yet approved by the invitee', () => {
    expect(he.OrgDetailPage.kpiInvited).toMatch(/עדיין לא/);
  });
});
