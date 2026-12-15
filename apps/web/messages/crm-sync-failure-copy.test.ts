import { describe, expect, it } from 'vitest';
import en from './en.json';
import he from './he.json';

function crmSyncError(bundle: unknown): string {
  const node = bundle as { Segments?: Record<string, string> } & Record<string, Record<string, string>>;
  const hit = Object.values(node).find((ns) => ns && typeof ns === 'object' && 'crmSyncError' in ns);
  return (hit as Record<string, string>).crmSyncError;
}

describe('CRM group sync failure line', () => {
  it('English says nothing was sent and gives a next step beyond the internet', () => {
    const text = crmSyncError(en);
    expect(text).toMatch(/nothing was sent/i);
    expect(text).toMatch(/try again/i);
    expect(text).toMatch(/plugin/i);
  });

  it('Hebrew says the same, with only CRM as a Latin word', () => {
    const text = crmSyncError(he);
    expect(text).toMatch(/לא נשלח כלום/);
    expect(text).toMatch(/נסו שוב/);
    expect(text).toMatch(/התוסף/);
    expect(text.replace('CRM', '')).not.toMatch(/[A-Za-z]/);
  });
});
