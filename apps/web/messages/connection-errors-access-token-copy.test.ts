import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

const KEYS = [
  'auth_failed',
  'account_not_found',
  'permission_denied',
  'page_not_accessible',
] as const;

describe('ad connection form field is named like the errors that mention it', () => {
  it('en: the field says "Access key", as the failure lines do', () => {
    expect(en.Connections.fields.accessToken.label).toBe('Access key');
    for (const key of KEYS) expect(en.Connections.reasons[key], key).toMatch(/access key/);
  });

  it('he: the field says "מפתח גישה", as the failure lines do', () => {
    expect(he.Connections.fields.accessToken.label).toMatch(/מפתח גישה/);
    for (const key of KEYS)
      expect(he.Connections.reasons[key], key).toMatch(/מפתח הגישה|מפתח גישה/);
  });
});
