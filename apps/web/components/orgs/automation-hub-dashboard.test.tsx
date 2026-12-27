import { describe, expect, it, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { renderWithIntl, createMockCopilotProposal } from '@/tests/e2e/helpers/test-harness';
import { AutomationHubDashboard } from './automation-hub-dashboard';
import en from '@/messages/en.json';
import he from '@/messages/he.json';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const mockPolicy = {
  maxDailyBudgetChangePct: 50,
  spendCeilingUsd: 1000,
  allowedHoursStartHourUtc: null,
  allowedHoursEndHourUtc: null,
  maxActionsPerDay: 20,
  maxGuardedMetricRegressionPct: null,
  protectedTargetIds: [],
  setAt: null,
};

const mockKillSwitch = {
  engaged: false,
};

const mockRecs = [
  {
    id: 'rec-1',
    category: 'budget' as const,
    title: 'Scale High-Performing Campaign Budget',
    description: 'Increase daily budget by 25% to capture demand.',
    beforeDiff: '$150/day',
    afterDiff: '$250/day',
    projectedImpact: '+28% projected conversions',
    actionProposal: createMockCopilotProposal(),
  },
];

const mockActions = [
  {
    id: 'act-1',
    targetId: 't-1',
    targetLabel: 'Meta Retargeting Campaign',
    status: 'executed' as const,
    actionType: 'budget_change' as const,
    diffEntries: [
      { key: 'daily_budget_usd', before: '$150/day', after: '$250/day' },
    ],
    guardrailViolations: [],
    proposedAt: '2026-08-30T17:00:00Z',
    executedAt: '2026-08-30T18:00:00Z',
  },
];

describe('AutomationHubDashboard Component', () => {
  it('renders 3 sub-tabs and switches between them', () => {
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={mockKillSwitch}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={mockRecs}
        canExecute={true}
        canApprove={true}
      />,
      { locale: 'en' },
    );

    expect(screen.getByTestId('automation-hub-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('tab-proposals')).toBeInTheDocument();
    expect(screen.getByTestId('tab-audit')).toBeInTheDocument();
    expect(screen.getByTestId('tab-rules')).toBeInTheDocument();

    // Default tab is proposals
    expect(screen.getByTestId('proposals-tab-content')).toBeInTheDocument();

    // Switch to Audit tab
    fireEvent.click(screen.getByTestId('tab-audit'));
    expect(screen.getByTestId('audit-tab-content')).toBeInTheDocument();

    // Switch to Rules tab
    fireEvent.click(screen.getByTestId('tab-rules'));
    expect(screen.getByTestId('rules-tab-content')).toBeInTheDocument();
  });

  it('renders smart recommendation cards in proposals tab', () => {
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={mockKillSwitch}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={mockRecs}
        canExecute={true}
        canApprove={true}
      />,
      { locale: 'en' },
    );

    expect(screen.getByTestId('smart-card')).toBeInTheDocument();
    expect(screen.getByText('Scale High-Performing Campaign Budget')).toBeInTheDocument();
    expect(screen.getByTestId('smart-card-approve')).toBeInTheDocument();
  });

  it('displays kill switch active badge when kill switch is engaged', () => {
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={{ engaged: true, reason: 'Emergency Maintenance' }}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={mockRecs}
        canExecute={true}
        canApprove={true}
      />,
      { locale: 'en' },
    );

    expect(screen.getByTestId('kill-switch-active-badge')).toBeInTheDocument();
    expect(screen.getByText('Emergency stop is on - nothing changes automatically')).toBeInTheDocument();
  });

  it.each(['en', 'he'] as const)('history filter buttons use the same plain words as the history table in %s', (locale) => {
    const messages = locale === 'en' ? en : he;
    const t = messages.Automation;
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={mockKillSwitch}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={[]}
        canExecute={true}
        canApprove={true}
      />,
      { locale },
    );
    fireEvent.click(screen.getByTestId('tab-audit'));
    for (const key of ['filterAll', 'filterExecuted', 'filterRolledBack', 'filterFailed'] as const) {
      expect(screen.getByRole('button', { name: t[key] })).toBeInTheDocument();
    }
    if (locale === 'en') {
      expect(t.filterRolledBack).toBe('Undone');
      expect(t.filterExecuted).toBe('Done');
    }
  });

  it.each(['en', 'he'] as const)('shows plain-language headings and no jargon in %s', (locale) => {
    const messages = locale === 'en' ? en : he;
    const t = messages.Automation;
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={mockKillSwitch}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={[]}
        canExecute={true}
        canApprove={true}
      />,
      { locale },
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t.hubTitle);
    expect(screen.getByTestId('tab-proposals')).toHaveTextContent(t.tabProposals);
    expect(screen.getByTestId('tab-audit')).toHaveTextContent(t.tabHistory);
    expect(screen.getByTestId('tab-rules')).toHaveTextContent(t.tabGuardrails);
    expect(screen.getByText(t.proposalsEmptyTitle)).toBeInTheDocument();
  });

  it('keeps marketing jargon out of the English hub copy', () => {
    const t = en.Automation;
    const shown = [
      t.hubTitle,
      t.hubDescription,
      t.tabProposals,
      t.tabHistory,
      t.tabGuardrails,
      t.categoryAdFatigue,
      t.categoryFunnelDropoff,
      t.categoryPacing,
    ].join(' ');
    expect(shown).not.toMatch(/guardrail|audit|funnel|pacing|fatigue|1-click|engine/i);
  });

  it('hides org-wide kill switch controls on the rules tab when canManageKillSwitch is false', () => {
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={mockKillSwitch}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={mockRecs}
        canExecute={true}
        canApprove={true}
        canManageKillSwitch={false}
      />,
      { locale: 'en' },
    );

    fireEvent.click(screen.getByTestId('tab-rules'));
    expect(screen.getAllByText(en.Automation.killSwitchDisengagedNote).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('button', { name: en.Automation.killSwitchEngageButton })).not.toBeInTheDocument();
  });

  it('lists the ads added for automation, or says there are none', () => {
    const props = {
      orgId: 'org-1',
      projectId: 'proj-1',
      projectName: 'GrowthOS Web',
      killSwitchStatus: mockKillSwitch,
      policy: mockPolicy,
      actions: mockActions,
      connections: [],
      proactiveRecommendations: mockRecs,
      canExecute: true,
      canApprove: true,
    };
    const { unmount } = renderWithIntl(<AutomationHubDashboard {...props} targets={[]} />, { locale: 'en' });
    fireEvent.click(screen.getByTestId('tab-rules'));
    expect(screen.getByTestId('targets-empty')).toHaveTextContent(en.Automation.targetsEmptyNote);
    unmount();

    const targets = [
      { id: 't1', targetType: 'campaign', label: 'Spring sale', dailyBudgetUsd: 20, environmentId: 'live', campaignStatus: 'paused' as const },
      { id: 't2', targetType: 'campaign', label: 'Brand ad', dailyBudgetUsd: 5, environmentId: 'live' },
    ];
    renderWithIntl(<AutomationHubDashboard {...props} targets={targets} />, { locale: 'he' });
    fireEvent.click(screen.getByTestId('tab-rules'));
    const items = screen.getByTestId('targets-list').querySelectorAll('li');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Spring sale — $20 ליום');
    expect(items[0]).toHaveTextContent('מושהה');
    expect(items[1]).toHaveTextContent('Brand ad — $5 ליום');
    expect(items[0]).toHaveTextContent('קוד: t1');
    expect(items[1]).toHaveTextContent('קוד: t2');
    expect(items[1]).not.toHaveTextContent('—  ');
  });

  it('omits the projected-impact badge when projectedImpact is empty', () => {
    renderWithIntl(
      <AutomationHubDashboard
        orgId="org-1"
        projectId="proj-1"
        projectName="GrowthOS Web"
        killSwitchStatus={mockKillSwitch}
        policy={mockPolicy}
        targets={[]}
        actions={mockActions}
        connections={[]}
        proactiveRecommendations={[
          {
            ...mockRecs[0]!,
            projectedImpact: '',
          },
        ]}
        canExecute={true}
        canApprove={true}
      />,
      { locale: 'en' },
    );

    expect(screen.getByTestId('smart-card')).toBeInTheDocument();
    expect(screen.queryByTestId('projected-impact')).not.toBeInTheDocument();
  });
});
