import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ArchiveMetricDefButton } from './archive-metric-def-button';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

function renderButton(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <ArchiveMetricDefButton orgId="org-1" projectId="project-1" name="ad_spend_real" />
    </NextIntlClientProvider>,
  );
}

describe('ArchiveMetricDefButton', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('confirm', vi.fn(() => true));
  });

  it('confirms, POSTs the family name, and refreshes on success', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(window.confirm).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/projects/project-1/metric-defs/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ad_spend_real' }),
    });
  });

  it('does nothing when the confirmation is declined', () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(fetch).not.toHaveBeenCalled();
  });

  it('names the referencing formulas when the server refuses with 409', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 409, json: async () => ({ referencedBy: ['cost_per_signup'] }) } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Other metrics still use this one: cost_per_signup. Edit or archive those first.');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('blames the server, not the internet, when the server refuses', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 500, json: async () => ({}) } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nothing was changed - GrowthOS could not archive the metric. Try again in a minute.');
    expect(alert).not.toHaveTextContent('internet');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says nothing was changed when the connection drops, and can be retried', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was changed - the metric was not archived. Check your internet connection');
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeEnabled();
  });
});
