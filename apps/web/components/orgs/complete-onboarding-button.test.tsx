import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { CompleteOnboardingButton } from './complete-onboarding-button';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

function renderButton(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CompleteOnboardingButton orgId="org-1" projectId="project-1" />
    </NextIntlClientProvider>,
  );
}

describe('CompleteOnboardingButton', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('POSTs to complete the wizard and refreshes', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ state: { step: 'done' } }) } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/projects/project-1/onboarding/complete', { method: 'POST' });
  });

  it('shows an inline error when completion fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not save this step, so nothing was changed - your earlier steps are kept. Try again in a minute, and check your internet connection if it keeps failing.');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows the same message and re-enables the button when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('check your internet connection');
    expect(screen.getByRole('button', { name: 'Finish' })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
