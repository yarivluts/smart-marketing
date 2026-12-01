import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithIntl, createMockExecutiveMetrics } from '../../tests/e2e/helpers/test-harness';
import he from '../../messages/he.json';

vi.mock('../../lib/orgs/executive-reporting-synthesizer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/orgs/executive-reporting-synthesizer')>();
  return {
    ...actual,
    buildExecutiveReportData: (...args: Parameters<typeof actual.buildExecutiveReportData>) => ({
      ...actual.buildExecutiveReportData(...args),
      rebalancingRecommendation: {
        fromChannel: 'google_ads',
        toChannel: 'meta_ads',
        suggestedShiftDailyUsd: 50,
        projectedRevenueGainUsd: 400,
        rationale: 'Facebook brings customers for less.',
      },
    }),
  };
});

import { ExecutiveBlendedReport } from './executive-blended-report';

describe('ExecutiveBlendedReport budget move button', () => {
  const metrics = createMockExecutiveMetrics({ metaSpendUsd: 12000, googleSpendUsd: 8000, totalSpendUsd: 20000 });

  it('says "Move the budget for me" instead of "1-Click Rebalance"', () => {
    renderWithIntl(<ExecutiveBlendedReport metrics={metrics} canExecute={true} onApplyRecommendation={() => {}} />);
    expect(screen.getByRole('button', { name: 'Move the budget for me' })).toBeInTheDocument();
    expect(screen.queryByText(/Rebalance/i)).not.toBeInTheDocument();
  });

  it('says it in Hebrew too', () => {
    renderWithIntl(<ExecutiveBlendedReport metrics={metrics} canExecute={true} onApplyRecommendation={() => {}} />, { locale: 'he' });
    expect(screen.getByRole('button', { name: he.ExecutiveReport.rebalanceAction })).toBeInTheDocument();
  });
});
