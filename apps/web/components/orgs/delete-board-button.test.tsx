import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { DeleteBoardButton } from './delete-board-button';
import messages from '../../messages/en.json';

const push = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push }),
}));

function renderButton(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DeleteBoardButton orgId="org-1" projectId="project-1" boardId="board-1" />
    </NextIntlClientProvider>,
  );
}

describe('DeleteBoardButton', () => {
  beforeEach(() => {
    push.mockClear();
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('confirm', vi.fn());
  });

  it('does nothing when the confirm dialog is dismissed', () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Delete dashboard' }));

    expect(fetch).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('deletes the board and navigates back to the boards list when confirmed', async () => {
    vi.mocked(window.confirm).mockReturnValue(true);
    vi.mocked(fetch).mockResolvedValue({ ok: true } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Delete dashboard' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/orgs/org-1/projects/project-1/boards'));
    expect(fetch).toHaveBeenCalledWith('/api/orgs/org-1/projects/project-1/boards/board-1', { method: 'DELETE' });
  });

  it('shows an inline error and does not navigate when the request fails', async () => {
    vi.mocked(window.confirm).mockReturnValue(true);
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Delete dashboard' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not delete the dashboard. Nothing was deleted. Try again in a minute.');
    expect(alert).not.toHaveTextContent('internet');
    expect(push).not.toHaveBeenCalled();
  });

  it('mentions the internet only when the connection drops', async () => {
    vi.mocked(window.confirm).mockReturnValue(true);
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'Delete dashboard' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the dashboard. Nothing was deleted. Check your internet connection and try again.');
    expect(screen.getByRole('button', { name: 'Delete dashboard' })).toBeEnabled();
  });
});
