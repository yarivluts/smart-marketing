import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('organization home: one page, one name', () => {
  it('lists the funnel page under the sidebar name in every list, not a second name', () => {
    const page = readFileSync(join(__dirname, '../app/[locale]/orgs/[orgId]/page.tsx'), 'utf8');
    expect(page).toContain("{ href: 'funnel', label: tShell('funnelAndGoals')");
    expect(page).not.toContain("t('projectFunnelLink')");
  });
});
