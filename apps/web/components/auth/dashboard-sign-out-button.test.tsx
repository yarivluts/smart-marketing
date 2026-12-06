import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { DashboardSignOutButton } from './dashboard-sign-out-button';
import messages from '../../messages/en.json';

const replace = vi.fn();
const refresh = vi.fn();
const signOut = vi.fn();

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ replace, refresh }),
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={String(href)}>{children}</a>,
}));

vi.mock('@/lib/auth/auth-context', () => ({
  useAuth: () => ({ user: { email: 'ada@example.com' }, loading: false, signOut }),
}));

function renderIt(): void {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DashboardSignOutButton />
    </NextIntlClientProvider>,
  );
}

describe('DashboardSignOutButton', () => {
  beforeEach(() => {
    replace.mockClear();
    refresh.mockClear();
    signOut.mockReset();
  });

  it('signs out and moves on', async () => {
    signOut.mockResolvedValue(undefined);
    renderIt();
    fireEvent.click(screen.getByRole('button', { name: /Sign out/ }));
    await waitFor(() => expect(replace).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says you are still signed in when signing out fails', async () => {
    signOut.mockRejectedValue(new Error('network'));
    renderIt();
    fireEvent.click(screen.getByRole('button', { name: /Sign out/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You are still signed in');
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
