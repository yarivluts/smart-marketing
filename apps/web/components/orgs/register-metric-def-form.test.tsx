import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { RegisterMetricDefForm } from './register-metric-def-form';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

function renderForm(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RegisterMetricDefForm orgId="org-1" projectId="project-1" />
    </NextIntlClientProvider>,
  );
}

describe('RegisterMetricDefForm', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('submits an aggregation definition', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ metricDef: { id: 'metric-1', version: 1, status: 'active' } }),
    } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ad_spend' } });
    fireEvent.change(screen.getByLabelText('Table'), { target: { value: 'fact_ad_spend' } });
    fireEvent.change(screen.getByLabelText('Column'), { target: { value: 'reporting_spend' } });
    fireEvent.change(screen.getByLabelText('Time column'), { target: { value: 'date' } });
    fireEvent.change(screen.getByLabelText('Dimensions (comma-separated)'), { target: { value: 'channel, campaign' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register metric' }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/orgs/org-1/projects/project-1/metric-defs',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            name: 'ad_spend',
            definition: {
              kind: 'aggregation',
              aggregation: { function: 'sum', table: 'fact_ad_spend', column: 'reporting_spend', timeColumn: 'date', filters: [] },
            },
            dimensions: ['channel', 'campaign'],
            unit: null,
          }),
        }),
      ),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it('submits a formula definition when the kind is switched', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ metricDef: { id: 'metric-2', version: 1, status: 'active' } }),
    } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'cost_per_signup' } });
    fireEvent.change(screen.getByLabelText('Definition kind'), { target: { value: 'formula' } });
    fireEvent.change(screen.getByLabelText('Formula'), { target: { value: 'ad_spend / signups' } });
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'currency' } });
    fireEvent.change(screen.getByLabelText('Currency code'), { target: { value: 'usd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register metric' }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/orgs/org-1/projects/project-1/metric-defs',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            name: 'cost_per_signup',
            definition: { kind: 'formula', formula: 'ad_spend / signups' },
            dimensions: [],
            unit: 'currency:USD',
          }),
        }),
      ),
    );
  });

  it('adds and removes filter rows', () => {
    renderForm();
    expect(screen.queryAllByLabelText('Field')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Add filter' }));
    expect(screen.getAllByLabelText('Field')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryAllByLabelText('Field')).toHaveLength(0);
  });

  it('shows a specific error for a duplicate metric, a generic one otherwise', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({ error: 'duplicate_metric' }) } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ad_spend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register metric' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A metric with this name is already registered in this project.');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('explains that nothing was saved when GrowthOS cannot be reached', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ad_spend' } });
    fireEvent.change(screen.getByLabelText('Table'), { target: { value: 'fact_ad_spend' } });
    fireEvent.change(screen.getByLabelText('Column'), { target: { value: 'reporting_spend' } });
    fireEvent.change(screen.getByLabelText('Time column'), { target: { value: 'date' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register metric' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We cannot reach GrowthOS');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('leads server validation reasons with a plain sentence saying nothing was saved', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'invalid_definition', reasons: ['Column is required.', 'Table is required.'] }),
    } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ad_spend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register metric' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nothing was saved. Please fix the following and try again: Column is required.; Table is required.',
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does not blame the internet when the server refuses the save', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({ error: 'server_error' }) } as Response);
    renderForm();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'ad_spend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register metric' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('nothing was changed. Try again in a minute.');
    expect(alert).not.toHaveTextContent('internet');
  });
});
