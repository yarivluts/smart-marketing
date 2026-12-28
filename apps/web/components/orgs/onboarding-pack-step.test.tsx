import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { OnboardingPackStep } from './onboarding-pack-step';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

const PACKS = [
  { packKey: 'saas_marketing' as const, pluginId: 'com.growthos.saas-marketing-metrics' },
  { packKey: 'engagement' as const, pluginId: 'com.growthos.engagement-pack' },
  { packKey: 'landing_page' as const, pluginId: 'com.growthos.landing-page-pack' },
];

function renderStep(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <OnboardingPackStep orgId="org-1" projectId="project-1" packs={PACKS} />
    </NextIntlClientProvider>,
  );
}

describe('OnboardingPackStep', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('selecting a built-in pack posts its packKey and refreshes', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ state: { step: 'sources' } }) } as Response);
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /Ads, sign-ups and sales/ }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/projects/project-1/onboarding/pack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packKey: 'saas_marketing' }),
    });
  });

  it('selecting "custom" posts packKey "custom"', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ state: { step: 'sources' } }) } as Response);
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /I will choose my own/ }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/orgs/org-1/projects/project-1/onboarding/pack',
        expect.objectContaining({ body: JSON.stringify({ packKey: 'custom' }) }),
      ),
    );
  });

  it('selecting the Web page performance pack posts its packKey', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ state: { step: 'sources' } }) } as Response);
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /Web page performance/ }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/orgs/org-1/projects/project-1/onboarding/pack',
        expect.objectContaining({ body: JSON.stringify({ packKey: 'landing_page' }) }),
      ),
    );
  });

  it('shows an inline error when selection fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /How people use your product/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not save this step, so nothing was changed - your earlier steps are kept. Try again in a minute, and check your internet connection if it keeps failing.');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows the failure message when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /Ads, sign-ups and sales/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/check your internet connection/i);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Ads, sign-ups and sales/ })).toBeEnabled();
  });

  it('announces the setting-up note to screen readers while a starter set installs', async () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /Ads, sign-ups and sales/ }));

    expect(await screen.findByRole('status')).toHaveTextContent(/Setting up your starter set/);
  });

  it('shows no setting-up note when choosing to pick numbers later', () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    renderStep();

    fireEvent.click(screen.getByRole('button', { name: /I will choose my own/ }));

    expect(screen.queryByRole('status')).toBeNull();
  });
});
