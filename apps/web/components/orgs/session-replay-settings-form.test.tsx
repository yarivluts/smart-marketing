import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { SessionReplaySettingsForm } from './session-replay-settings-form';
import en from '../../messages/en.json';
import he from '../../messages/he.json';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

function renderForm(): void {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <SessionReplaySettingsForm orgId="org-1" projectId="p1" initialTemplate="" />
    </NextIntlClientProvider>,
  );
}

describe('SessionReplaySettingsForm', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('says nothing was saved and to check the connection when the network drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Check your internet connection');
    expect(alert).toHaveTextContent('nothing was saved');
    expect(screen.getByRole('button', { name: 'Save' })).not.toBeDisabled();
  });

  it('keeps the URL hint when the server rejects the template', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was changed');
  });

  it('asks for a full web address with an example instead of naming protocols', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('full web address, for example https://clarity.microsoft.com');
    expect(alert).not.toHaveTextContent('starts with');
    expect(he.SessionReplaySettings.saveError).not.toContain('מתחיל ב');
    expect(he.SessionReplaySettings.saveError).toContain('https://clarity.microsoft.com');
  });

  it('has the offline message in Hebrew too', () => {
    expect(he.SessionReplaySettings.networkError).toBeTruthy();
    expect(he.SessionReplaySettings.networkError).not.toBe(en.SessionReplaySettings.networkError);
  });
});
