import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import en from '../../../../../messages/en.json';
import he from '../../../../../messages/he.json';

vi.mock('next/navigation', () => ({ notFound: vi.fn() }));
vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async () => (key: string) => (en.Invite as Record<string, string>)[key] ?? key,
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
const inviteStatus = vi.hoisted(() => ({ value: 'accepted', missing: false }));
vi.mock('@/lib/orgs/queries', () => ({
  getInviteDetails: async () => inviteStatus.missing ? null : ({ status: inviteStatus.value, organizationName: 'Acme', inviteeEmail: 'a@b.co' }),
}));
vi.mock('@/lib/auth/get-server-session', () => ({ getServerSession: async () => null }));
vi.mock('@/lib/orgs/session-context', () => ({ resolveOrgSessionContext: vi.fn() }));
vi.mock('@/components/orgs/accept-invite-button', () => ({ AcceptInviteButton: () => null }));
vi.mock('@/components/orgs/switch-account-button', () => ({ SwitchAccountButton: () => null }));

import InvitePage from './page';

describe('InvitePage for an invite that was already used', () => {
  it('tells the person what to do next instead of stopping', async () => {
    const ui = await InvitePage({
      params: Promise.resolve({ locale: 'en', orgId: 'o1', membershipId: 'm1' }),
    });
    render(ui);
    expect(screen.getByText(/already been used/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open GrowthOS' }).getAttribute('href')).toBe('/');
  });

  it('tells a signed-out visitor which email to sign in or sign up with', async () => {
    inviteStatus.value = 'invited';
    const ui = await InvitePage({
      params: Promise.resolve({ locale: 'en', orgId: 'o1', membershipId: 'm1' }),
    });
    render(ui);
    expect(screen.getByText(/to sign in or sign up/)).toBeTruthy();
    inviteStatus.value = 'accepted';
  });

  it('explains a wrong or cancelled link instead of a bare 404', async () => {
    inviteStatus.missing = true;
    const ui = await InvitePage({
      params: Promise.resolve({ locale: 'en', orgId: 'o1', membershipId: 'bad' }),
    });
    render(ui);
    inviteStatus.missing = false;
    expect(screen.getByText(/could not find this invite/i)).toBeTruthy();
    expect(screen.getByText(/send a new invite/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open GrowthOS' }).getAttribute('href')).toBe('/');
    expect(he.Invite.notFoundBody).toBeTruthy();
  });

  it('has the hint in Hebrew with the email placeholder', () => {
    expect(he.Invite.useSameEmail).toContain('{email}');
  });

  it('has the same wording in Hebrew without gendered "you"', () => {
    expect(he.Invite.openGrowthOs).toBeTruthy();
    expect(he.Invite.emailMismatch).not.toContain('אתה');
    expect(he.Invite.switchAccount).not.toContain('התנתק ');
  });
});
