import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { MetaLookalikeAudienceControls } from './meta-lookalike-audience-controls';
import type { MetaLookalikeAudienceView } from '@/lib/orgs/crm-sync-view';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

const AUDIENCES: MetaLookalikeAudienceView[] = [
  { id: 'la-1', audienceId: 'audience-lookalike-1', name: 'Warm leads - Lookalike 5%', originAudienceId: 'audience-seed-1', country: 'US', ratio: 0.05, createdAt: '2026-08-20T00:00:00.000Z' },
];

function renderControls(
  overrides: Partial<{ hasSeedAudience: boolean; audiences: readonly MetaLookalikeAudienceView[] }> = {},
): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <MetaLookalikeAudienceControls
        orgId="org-1"
        projectId="project-1"
        installId="install-1"
        hasSeedAudience={overrides.hasSeedAudience ?? true}
        audiences={overrides.audiences ?? []}
      />
    </NextIntlClientProvider>,
  );
}

describe('MetaLookalikeAudienceControls', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('shows the no-seed-audience message and no form when the install has never synced', () => {
    renderControls({ hasSeedAudience: false });
    expect(screen.getByText(messages.ProjectPlugins.lookalikeNoSeedAudience)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create audience like my customers' })).not.toBeInTheDocument();
  });

  it('POSTs a create request with the entered name/country/ratio and refreshes on success', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ audience: { id: 'la-2' } }) } as Response);
    renderControls();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Warm leads - Lookalike 5%' } });
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'us' } });
    fireEvent.change(screen.getByLabelText('How alike (%)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create audience like my customers' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/projects/project-1/plugins/install-1/lookalike-audiences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Warm leads - Lookalike 5%', country: 'US', ratio: 0.1 }),
    });
  });

  it('shows an inline error and does not refresh when the request fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderControls();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Warm leads' } });
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'US' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create audience like my customers' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The audience was not created. Check the name and country code, then try again in a minute.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('internet');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says so and can be retried when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderControls();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Warm leads' } });
    fireEvent.change(screen.getByLabelText('Country code'), { target: { value: 'US' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create audience like my customers' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The audience was not created. Check your internet connection and try again.');
    expect(screen.getByRole('button', { name: 'Create audience like my customers' })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows the empty-list message when no Lookalike Audiences have been created yet', () => {
    renderControls({ audiences: [] });
    fireEvent.click(screen.getByText('Audiences already created'));
    expect(screen.getByText('No audiences created yet.')).toBeInTheDocument();
  });

  it('lists every created Lookalike Audience', () => {
    renderControls({ audiences: AUDIENCES });
    fireEvent.click(screen.getByText('Audiences already created'));
    expect(screen.getByText('Warm leads - Lookalike 5% · 5% · US · created 2026-08-20T00:00:00.000Z')).toBeInTheDocument();
  });

  it('shows the country and "how alike" hints as visible text tied to their fields, not only as a tooltip', () => {
    renderControls();
    const country = screen.getByLabelText(messages.ProjectPlugins.lookalikeCountryLabel);
    const ratio = screen.getByLabelText(messages.ProjectPlugins.lookalikeRatioLabel);
    expect(screen.getByText(messages.ProjectPlugins.lookalikeCountryHint)).toBeVisible();
    expect(country).toHaveAccessibleDescription(messages.ProjectPlugins.lookalikeCountryHint);
    expect(ratio).toHaveAccessibleDescription(messages.ProjectPlugins.lookalikeRatioHint);
  });

  it('shows no hints when the form is not offered', () => {
    renderControls({ hasSeedAudience: false });
    expect(screen.queryByText(messages.ProjectPlugins.lookalikeCountryHint)).toBeNull();
  });

  it('uses plain words in English and Hebrew, without lookalike / custom audience / ISO jargon', async () => {
    const he = (await import('../../messages/he.json')).default;
    for (const bundle of [messages, he]) {
      const text = Object.entries(bundle.ProjectPlugins)
        .filter(([key]) => key.startsWith('lookalike'))
        .map(([, value]) => String(value))
        .join(' ');
      expect(text).not.toMatch(/lookalike|custom audience|ISO|קהל מותאם/i);
    }
  });
});
