import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { PushAttachmentForm } from './push-attachment-form';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

function renderForm(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <PushAttachmentForm
        orgId="org-1"
        resourceKind="template"
        resourceId="res-1"
        projects={[{ id: 'p1', name: 'Shop' }]}
      />
    </NextIntlClientProvider>,
  );
}

describe('PushAttachmentForm', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('posts the attachment and refreshes', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: messages.ResourceLibrary.pushToProject }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      '/api/orgs/org-1/resource-attachments',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('says nothing was changed when the request is refused', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: messages.ResourceLibrary.pushToProject }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nothing was changed - GrowthOS could not add the resource to that project. Try again in a minute.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('internet');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('asks to check the internet, and re-enables the button, when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderForm();

    fireEvent.click(screen.getByRole('button', { name: messages.ResourceLibrary.pushToProject }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet connection');
    expect(screen.getByRole('button', { name: messages.ResourceLibrary.pushToProject })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
