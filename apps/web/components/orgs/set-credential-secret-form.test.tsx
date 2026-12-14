import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { SetCredentialSecretForm } from './set-credential-secret-form';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

function renderForm(hasSecret: boolean, secretKeyState: 'current' | 'rotatable' | 'unreadable' | 'vault_not_configured' | null = hasSecret ? 'current' : null): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SetCredentialSecretForm orgId="org-1" credentialId="cred-1" hasSecret={hasSecret} secretKeyState={secretKeyState} />
    </NextIntlClientProvider>,
  );
}

describe('SetCredentialSecretForm', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));
  });

  it('shows "no secret set" and a "Set secret" button before any secret exists', () => {
    renderForm(false);
    expect(screen.getByText('No secret set')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set secret' })).toBeInTheDocument();
  });

  it('shows "secret set" and an "Update secret" button once a secret exists', () => {
    renderForm(true);
    expect(screen.getByText('Secret set')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update secret' })).toBeInTheDocument();
  });

  it('PUTs the entered secret and refreshes on success', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ status: 'set' }) } as Response);
    renderForm(false);

    fireEvent.change(screen.getByLabelText('Secret'), { target: { value: 'sk_live_abc123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set secret' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      '/api/orgs/org-1/resources/credentials/cred-1/secret',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ secret: 'sk_live_abc123' }) }),
    );
  });

  it('shows an inline error when the request fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm(false);

    fireEvent.change(screen.getByLabelText('Secret'), { target: { value: 'sk_live_abc123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set secret' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("We could not save the secret, so nothing was changed. Please try again.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it('disables the submit button until a secret is typed', () => {
    renderForm(false);
    fireEvent.change(screen.getByLabelText('Secret'), { target: { value: 'x' } });
    expect(screen.getByRole('button', { name: 'Set secret' })).not.toBeDisabled();
  });

  it('has no "Rotate key" button before a secret is set', () => {
    renderForm(false);
    expect(screen.queryByRole('button', { name: 'Rotate key' })).not.toBeInTheDocument();
  });

  it('POSTs a rotation request and refreshes on success once a secret is set', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ status: 'rotated' }) } as Response);
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Rotate key' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/resources/credentials/cred-1/secret/rotate', { method: 'POST' });
  });

  it('shows an inline error when rotation fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Rotate key' }));

    expect(await screen.findByText("We could not change this secret's key, so nothing was changed. Please try again.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('has no "Clear secret" button before a secret is set', () => {
    renderForm(false);
    expect(screen.queryByRole('button', { name: 'Clear secret' })).not.toBeInTheDocument();
  });

  it('does nothing when the clear-secret confirm dialog is declined', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Clear secret' }));

    expect(fetch).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('DELETEs the secret and refreshes on success once confirmed', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ status: 'cleared' }) } as Response);
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Clear secret' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/resources/credentials/cred-1/secret', { method: 'DELETE' });
  });

  it('shows an inline error when clearing fails', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Clear secret' }));

    expect(await screen.findByText("We could not clear the secret, so it is still saved. Please try again.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says nothing was saved when the connection drops while setting a secret', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm(false);

    fireEvent.change(screen.getByLabelText('Secret'), { target: { value: 'sk_live_abc123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set secret' }));

    expect(await screen.findByText(/We cannot reach GrowthOS, so the secret was not saved\. Check your internet connection/)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says nothing was changed when the connection drops while rotating the key', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Rotate key' }));

    expect(await screen.findByText(/We cannot reach GrowthOS, so nothing was changed\. Check your internet connection/)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('says the secret was not cleared when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm(true);

    fireEvent.click(screen.getByRole('button', { name: 'Clear secret' }));

    expect(await screen.findByText(/We cannot reach GrowthOS, so the secret was not cleared\. Check your internet connection/)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  /**
   * "Secret set" is derived from stored ciphertext, which says the secret is
   * PRESENT, not that it is READABLE. A key retired from the ring leaves a
   * credential that looks configured and cannot be decrypted, so an admin
   * debugging a dead connector rules out the very thing that is broken
   * (KAN-173).
   */
  it('warns that a secret sealed under a retired key cannot be decrypted', () => {
    renderForm(true, 'unreadable');
    expect(screen.getByText(/Secret set/)).toBeInTheDocument();
    expect(screen.getByText(/can no longer be opened/)).toBeInTheDocument();
  });

  it('warns, more gently, about a secret still readable under an older key', () => {
    renderForm(true, 'rotatable');
    expect(screen.getByText(/old lock/)).toBeInTheDocument();
    expect(screen.queryByText(/can no longer be opened/)).toBeNull();
  });

  /** A deployment with no vault keys can read no secret at all, which "Secret set" hid just as effectively. */
  it('warns when the deployment has no vault keys configured', () => {
    renderForm(true, 'vault_not_configured');
    expect(screen.getByText(/secure storage is not set up/i)).toBeInTheDocument();
  });

  it('stays quiet for a healthy secret, so the warning means something when it appears', () => {
    renderForm(true, 'current');
    expect(screen.getByText(/Secret set/)).toBeInTheDocument();
    expect(screen.queryByText(/can no longer be opened/)).toBeNull();
    expect(screen.queryByText(/old lock/)).toBeNull();
  });
});
