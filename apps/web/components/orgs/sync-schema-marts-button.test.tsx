import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { SyncSchemaMartsButton } from './sync-schema-marts-button';
import messages from '../../messages/en.json';

function renderButton(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SyncSchemaMartsButton orgId="org-1" projectId="project-1" />
    </NextIntlClientProvider>,
  );
}

describe('SyncSchemaMartsButton', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says nothing was refreshed and to check the connection when the request cannot be sent', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh report data' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('was not refreshed');
    expect(alert.textContent).toContain('internet connection');
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the server-failure line when GrowthOS answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false } as Response));
    renderButton();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh report data' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not refresh');
  });
});
