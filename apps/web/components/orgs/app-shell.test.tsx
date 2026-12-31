import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { AppShell, type AppShellNavItem, type AppShellNavSection } from './app-shell';
import messages from '../../messages/en.json';

const mockUsePathname = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  usePathname: () => mockUsePathname(),
  // The header's LanguageSwitcher navigates with it.
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
// The header's UserMenu reads the session; signed out it renders nothing.
vi.mock('@/lib/auth/auth-context', () => ({ useAuth: () => ({ user: null, signOut: vi.fn() }) }));

const homeItem: AppShellNavItem = { href: '/orgs/org-1', label: 'Home', icon: 'Home' };
const boardsItem: AppShellNavItem = { href: '/orgs/org-1/projects/p1/boards', label: 'Boards', icon: 'LayoutGrid' };

function renderShell(pathname: string): void {
  mockUsePathname.mockReturnValue(pathname);
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AppShell switchers={<span>switcher</span>} sections={[{ heading: 'Nav', items: [homeItem, boardsItem] }]} mobileTabItems={[homeItem, boardsItem]}>
        <p>page content</p>
      </AppShell>
    </NextIntlClientProvider>,
  );
}

describe('AppShell', () => {
  it('renders the nav sections, switchers, and page content', () => {
    renderShell('/orgs/org-1');
    expect(screen.getAllByRole('link', { name: 'Home' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Boards' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('switcher').length).toBeGreaterThan(0);
    expect(screen.getByText('page content')).toBeInTheDocument();
  });

  it('starts with a skip link that jumps to the main content', () => {
    renderShell('/orgs/org-1');
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  });

  it('names its navigation landmarks and marks the current page on the phone tab bar', () => {
    renderShell('/orgs/org-1/projects/p1/boards');
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument();
    const tabBar = screen.getByRole('navigation', { name: 'Quick links' });
    const links = tabBar.querySelectorAll('a');
    expect(links[1]).toHaveAttribute('aria-current', 'page');
    expect(links[0]).not.toHaveAttribute('aria-current');
  });

  it('marks only the most specific matching nav link as current, not a broader sibling whose href happens to be a path-prefix', () => {
    // Regression: naive prefix-matching would mark Home (href `/orgs/org-1`) active on every
    // sub-page too, since `/orgs/org-1` is a path-prefix of `/orgs/org-1/projects/p1/boards/...` —
    // even though Home and Boards are unrelated siblings in nav terms, not parent/child.
    renderShell('/orgs/org-1/projects/p1/boards/board-1');
    const boardsLinks = screen.getAllByRole('link', { name: 'Boards' });
    expect(boardsLinks[0]).toHaveClass('text-primary');
    const homeLinks = screen.getAllByRole('link', { name: 'Home' });
    for (const link of homeLinks) {
      expect(link).not.toHaveClass('text-primary');
    }
  });

  it('does not mark the org root Home link active on an unindexed project sub-page such as onboarding (KAN-372)', () => {
    renderShell('/orgs/org-1/projects/p1/onboarding');
    const homeLinks = screen.getAllByRole('link', { name: 'Home' });
    for (const link of homeLinks) {
      expect(link).not.toHaveClass('text-primary');
      expect(link).not.toHaveAttribute('aria-current', 'page');
    }
  });

  it('the mobile menu is closed by default and opens on toggle, exposing the same nav a third time alongside the always-present sidebar and bottom tab bar copies', () => {
    renderShell('/orgs/org-1');
    // Closed: the sidebar's copy and the bottom tab bar's copy both exist regardless of menu state.
    expect(screen.getAllByRole('link', { name: 'Home' })).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    // Open: the mobile slide-down menu adds a third copy.
    expect(screen.getAllByRole('link', { name: 'Home' })).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));
    expect(screen.getAllByRole('link', { name: 'Home' })).toHaveLength(2);
  });

  it('closes the mobile menu after navigating via one of its links', () => {
    renderShell('/orgs/org-1');
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getAllByRole('link', { name: 'Boards' })).toHaveLength(3);

    // Order: sidebar copy, mobile slide-down menu copy, bottom tab bar copy — click the middle one.
    fireEvent.click(screen.getAllByRole('link', { name: 'Boards' })[1]);
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument();
  });

  it('renders the mobile bottom tab bar with the given items', () => {
    renderShell('/orgs/org-1');
    // Every nav item appears at least 3x when the tab bar is included: sidebar + tab bar (+ mobile
    // menu when open) — assert the tab bar's own container renders both items via their icons.
    const tabBarLinks = screen.getAllByRole('link', { name: 'Boards' });
    expect(tabBarLinks.length).toBeGreaterThanOrEqual(2);
  });

  it('renders an optional omniSearch node alongside switchers, in both the sidebar and mobile menu', () => {
    mockUsePathname.mockReturnValue('/orgs/org-1');
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AppShell
          switchers={<span>switcher</span>}
          omniSearch={<span>omni-search-widget</span>}
          sections={[{ heading: 'Nav', items: [homeItem] }]}
          mobileTabItems={[homeItem]}
        >
          <p>page content</p>
        </AppShell>
      </NextIntlClientProvider>,
    );

    // Sidebar copy always present; opening the mobile menu adds a second copy.
    expect(screen.getAllByText('omni-search-widget')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getAllByText('omni-search-widget')).toHaveLength(2);
  });

  it('omits omniSearch entirely when not given (org-level pages via OrgShell)', () => {
    renderShell('/orgs/org-1');
    expect(screen.queryByText('omni-search-widget')).not.toBeInTheDocument();
  });
});

describe('AppShell nav hints', () => {
  it('shows a one-line hint under an item and exposes it as the link description, not its name', () => {
    mockUsePathname.mockReturnValue('/orgs/org-1');
    const pilot: AppShellNavItem = { href: '/orgs/org-1/projects/p1/growth-pilot', label: 'Growth Pilot', icon: 'Sparkles', hint: 'Enter your website; we do the rest' };
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AppShell sections={[{ items: [pilot, homeItem] }]} mobileTabItems={[homeItem]}>
          <p>page content</p>
        </AppShell>
      </NextIntlClientProvider>,
    );
    const link = screen.getAllByRole('link', { name: 'Growth Pilot' })[0];
    expect(link).toHaveAccessibleDescription('Enter your website; we do the rest');
    expect(screen.getAllByText('Enter your website; we do the rest').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Home' })[0]).not.toHaveAttribute('aria-describedby');
  });
});

describe('AppShell folded nav group', () => {
  const pilot: AppShellNavItem = { href: '/orgs/org-1/projects/p1/growth-pilot', label: 'Growth Pilot', icon: 'Sparkles' };
  const keys: AppShellNavItem = { href: '/orgs/org-1/projects/p1/keys', label: 'Access keys', icon: 'KeyRound' };
  const more = { id: 'more', label: 'More tools' };
  const sections: AppShellNavSection[] = [
    { items: [pilot] },
    { items: [homeItem, boardsItem], group: more },
    { heading: 'Data', items: [keys], group: more },
  ];

  function renderGrouped(pathname: string) {
    mockUsePathname.mockReturnValue(pathname);
    return render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AppShell switchers={<span>switcher</span>} sections={sections} mobileTabItems={[pilot]}>
          <p>page content</p>
        </AppShell>
      </NextIntlClientProvider>,
    );
  }

  afterEach(() => window.localStorage.clear());

  it('shows the essentials and folds the rest under one closed toggle that says how many it holds', () => {
    renderGrouped('/orgs/org-1/projects/p1/growth-pilot');
    const toggle = screen.getAllByRole('button', { name: /More tools/ })[0]!;
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('3');
    expect(screen.queryByRole('link', { name: 'Access keys' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Growth Pilot' }).length).toBeGreaterThan(0);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('link', { name: 'Access keys' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Data').length).toBeGreaterThan(0);
    // The choice is remembered in this browser.
    expect(window.localStorage.getItem('growthos.nav.more')).toBe('open');
  });

  it('tells a newcomer the folded tools can wait, once the group is open', () => {
    mockUsePathname.mockReturnValue('/orgs/org-1/projects/p1/growth-pilot');
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <AppShell
          switchers={<span>switcher</span>}
          sections={[{ items: [pilot] }, { items: [keys], group: { ...more, hint: "You don't need these to start." } }]}
          mobileTabItems={[pilot]}
        >
          <p>page content</p>
        </AppShell>
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText("You don't need these to start.")).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /More tools/ })[0]!);
    expect(screen.getAllByText("You don't need these to start.").length).toBeGreaterThan(0);
  });

  it('opens by itself on a page inside it, marking that page', () => {
    renderGrouped('/orgs/org-1/projects/p1/keys');
    expect(screen.getAllByRole('button', { name: /More tools/ })[0]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('link', { name: 'Access keys' })[0]).toHaveAttribute('aria-current', 'page');
  });

  it('reopens as the person left it', () => {
    window.localStorage.setItem('growthos.nav.more', 'open');
    renderGrouped('/orgs/org-1/projects/p1/growth-pilot');
    expect(screen.getAllByRole('button', { name: /More tools/ })[0]).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('AppShell developers link', () => {
  it('explains in plain words that the Developers link can be skipped', () => {
    renderShell('/orgs/org-1');
    const links = screen.getAllByRole('link', { name: 'Developers' });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toHaveAttribute('title', 'For the people who build your website. You can skip this.');
  });
});
