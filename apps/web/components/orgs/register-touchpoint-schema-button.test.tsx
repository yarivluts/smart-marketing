import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { RegisterTouchpointSchemaButton } from './register-touchpoint-schema-button';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

function renderButton(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RegisterTouchpointSchemaButton orgId="org-1" projectId="project-1" />
    </NextIntlClientProvider>,
  );
}

describe('RegisterTouchpointSchemaButton', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('POSTs the setup request and refreshes on success', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Set up website visit tracking' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('says nothing was changed, without blaming the internet, on a server refusal', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Set up website visit tracking' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('GrowthOS could not set this up, and nothing was changed. Try again in a minute.');
    expect(alert).not.toHaveTextContent('internet');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('blames the internet only when the network is down', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Set up website visit tracking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection');
  });
});
