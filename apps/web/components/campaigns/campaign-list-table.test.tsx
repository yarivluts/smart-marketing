import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '../../tests/e2e/helpers/test-harness';
import { CampaignListTable } from './campaign-list-table';
import type { UnifiedCampaignItem } from '@/lib/orgs/ads-performance-synthesizer';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/campaigns',
}));

const mockItems: UnifiedCampaignItem[] = [
  {
    id: 'c1',
    targetId: 't1',
    label: 'Meta Retargeting Leads',
    platform: 'meta_ads',
    status: 'enabled',
    dailyBudgetUsd: 150,
    spend30dUsd: 1200,
    impressions: 45000,
    clicks: 1800,
    conversions: 85,
    cpaUsd: 14.12,
    ctrPct: 4.0,
    roas: 3.8,
  },
  {
    id: 'c2',
    targetId: 't2',
    label: 'Google Search - Commercial',
    platform: 'google_ads',
    status: 'paused',
    dailyBudgetUsd: 200,
    spend30dUsd: 2400,
    impressions: 80000,
    clicks: 2400,
    conversions: 120,
    cpaUsd: 20.0,
    ctrPct: 3.0,
    roas: 2.5,
  },
];

describe('CampaignListTable', () => {
  it('explains empty result cells once, and only when some are empty', () => {
    const { unmount } = renderWithIntl(
      <CampaignListTable orgId="org-1" projectId="proj-1" items={mockItems} canExecute={true} />,
    );
    expect(screen.queryByTestId('campaign-list-no-data-reason')).not.toBeInTheDocument();
    unmount();
    renderWithIntl(
      <CampaignListTable
        orgId="org-1"
        projectId="proj-1"
        items={[{ ...mockItems[0], spend30dUsd: null, roas: null, ctrPct: null, cpaUsd: null }]}
        canExecute={true}
      />,
    );
    expect(screen.getByTestId('campaign-list-no-data-reason')).toHaveTextContent(
      'Shows up here once your ads have been shown to people.',
    );
  });

  it('labels the results columns in plain words, not bare ad acronyms', () => {
    renderWithIntl(
      <CampaignListTable orgId="org-1" projectId="proj-1" items={mockItems} canExecute={true} />,
    );

    expect(screen.getByText('Sales per $1')).toBeInTheDocument();
    expect(screen.getByText('Clicked / cost per sale')).toBeInTheDocument();
    expect(screen.queryByText('CTR / CPA')).not.toBeInTheDocument();
    expect(screen.getAllByText('per sale').length).toBeGreaterThan(0);
  });

  it('renders campaign rows with platform badges, budget controls, spend, and ROAS badges', () => {
    renderWithIntl(
      <CampaignListTable
        orgId="org-1"
        projectId="proj-1"
        items={mockItems}
        canExecute={true}
      />,
    );

    expect(screen.getByTestId('campaign-list-table')).toBeInTheDocument();
    expect(screen.getByText('Meta Retargeting Leads')).toBeInTheDocument();
    expect(screen.getByText('Google Search - Commercial')).toBeInTheDocument();

    expect(screen.getByText('Facebook & Instagram')).toBeInTheDocument();
    expect(screen.getByText('Google Ads')).toBeInTheDocument();

    expect(screen.getByText('$1,200')).toBeInTheDocument();
    expect(screen.getByText('$2,400')).toBeInTheDocument();

    expect(screen.getByText('3.8x')).toBeInTheDocument();
    expect(screen.getByText('2.5x')).toBeInTheDocument();
  });

  it('names the campaign link and the test-data badge in plain words (en + he)', async () => {
    const { default: en } = await import('../../messages/en.json');
    const { default: he } = await import('../../messages/he.json');
    renderWithIntl(
      <CampaignListTable orgId="org-1" projectId="proj-1" items={mockItems} canExecute={true} />,
    );

    expect(screen.getAllByTitle('Open this ad').length).toBe(mockItems.length);
    expect(screen.queryByTitle('Inspect target')).not.toBeInTheDocument();

    for (const m of [en, he]) {
      const c = (m as { Campaigns?: Record<string, unknown> }).Campaigns ?? {};
      const text = JSON.stringify([c.inspectTarget, c.filterSimulated]);
      expect(text).not.toMatch(/Inspect|Simulated|סימולציה|פרטי יעד/);
    }
  });

  it('shows what an ad is for in plain words, never the raw platform code', async () => {
    const { default: he } = await import('../../messages/he.json');
    const items = [
      { ...mockItems[0], objective: 'OUTCOME_SALES' },
      { ...mockItems[1], objective: 'SOME_UNKNOWN_CODE' },
    ];
    const { unmount } = renderWithIntl(
      <CampaignListTable orgId="org-1" projectId="proj-1" items={items} canExecute={true} />,
    );
    expect(screen.getByText('Purchases')).toBeInTheDocument();
    expect(screen.queryByText('OUTCOME_SALES')).not.toBeInTheDocument();
    expect(screen.queryByText('SOME_UNKNOWN_CODE')).not.toBeInTheDocument();
    unmount();
    renderWithIntl(
      <CampaignListTable orgId="org-1" projectId="proj-1" items={items} canExecute={true} />,
      { locale: 'he', messages: he },
    );
    expect(screen.queryByText('OUTCOME_SALES')).not.toBeInTheDocument();
    expect(screen.getByText(/[\u0590-\u05FF]/, { selector: 'span.truncate.text-muted-foreground' })).toBeInTheDocument();
  });
});
