import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { RequestAttachmentForm } from './request-attachment-form';
import messages from '../../messages/en.json';

const refresh = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ refresh }),
}));

describe('RequestAttachmentForm', () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('for a credential, parses the comma-separated scope input and submits it', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ attachmentId: 'a1' }) } as Response);
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RequestAttachmentForm
          orgId="org-1"
          projectId="project-1"
          resourceKind="credential"
          resourceId="cred-1"
          availableScopes={['act_1', 'act_2']}
        />
      </NextIntlClientProvider>,
    );

    fireEvent.change(screen.getByLabelText('Accounts to request (separate with commas)'), { target: { value: 'act_1, act_2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      '/api/orgs/org-1/projects/project-1/resource-attachments',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ resourceKind: 'credential', resourceId: 'cred-1', scopeSelection: ['act_1', 'act_2'] }),
      }),
    );
  });

  it('for a person, submits with no scope selection field and no scope input rendered', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ attachmentId: 'a2' }) } as Response);
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RequestAttachmentForm orgId="org-1" projectId="project-1" resourceKind="person" resourceId="person-1" />
      </NextIntlClientProvider>,
    );

    expect(screen.queryByLabelText('Accounts to request (separate with commas)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Request' }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      '/api/orgs/org-1/projects/project-1/resource-attachments',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ resourceKind: 'person', resourceId: 'person-1', scopeSelection: undefined }),
      }),
    );
  });

  it('does not blame the internet when the server refuses', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RequestAttachmentForm orgId="org-1" projectId="project-1" resourceKind="template" resourceId="template-1" />
      </NextIntlClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your request was not sent - GrowthOS could not take it. Try again in a minute.');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows the same inline error when the connection drops', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RequestAttachmentForm orgId="org-1" projectId="project-1" resourceKind="template" resourceId="template-1" />
      </NextIntlClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your request was not sent. Check your internet connection and try again.');
    expect(screen.getByRole('button', { name: 'Request' })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
