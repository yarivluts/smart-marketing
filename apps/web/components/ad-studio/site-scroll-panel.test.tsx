import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import type { AdStudioDemoAccessView, AdStudioSiteScrollPageView } from '@growthos/shared';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import heMessages from '@/messages/he.json';
import enMessages from '@/messages/en.json';
import { SiteScrollPanel } from './site-scroll-panel';

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const SCENES = [{ id: 'scene-1' }, { id: 'scene-2' }];
const ACCESS: AdStudioDemoAccessView = {
  loginUrl: 'https://galileo.example.com/he/auth',
  username: 'demo@galileo.example.com',
  hasPassword: true,
  notes: 'Open course preview questions',
  lastChangedOn: '2026-11-28T08:00:00.000Z',
};
const PAGES: AdStudioSiteScrollPageView[] = [
  {
    id: 'page-1',
    url: 'https://galileo.example.com/he/courses/c1/preview',
    hostAndPath: 'galileo.example.com/he/courses/c1/preview',
    title: 'Course Preview Questions',
    kind: 'product',
    relevanceReason: 'Inside-the-product question screen',
    screenshotUrl: '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages/page-1/media?kind=image',
    videoUrl: '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages/page-1/media?kind=video',
    durationSeconds: 5,
    selected: true,
    capturedOn: '2026-11-28T08:00:00.000Z',
    voiceover: 'Practice real exam questions with full explanations.',
    fromDemoAccess: true,
    hasNarrationAudio: true,
  },
  {
    id: 'page-2',
    url: 'https://galileo.example.com/he/samples',
    hostAndPath: 'galileo.example.com/he/samples',
    title: 'Interactive Samples',
    kind: 'product',
    relevanceReason: 'Live sample test screen',
    screenshotUrl: '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages/page-2/media?kind=image',
    videoUrl: '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages/page-2/media?kind=video',
    durationSeconds: 4,
    selected: false,
    capturedOn: '2026-11-28T08:00:00.000Z',
    voiceover: 'See step-by-step explanations for every answer.',
    fromDemoAccess: true,
    hasNarrationAudio: true,
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('SiteScrollPanel', () => {
  it('does NOT auto-scan the marketing landing page when Demo Access is missing, and saves access then scans on submit', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).endsWith('/demo-access')) return json({ demoAccess: ACCESS });
      return json({ sitePages: PAGES });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onScanned = vi.fn();

    renderWithIntl(
      <SiteScrollPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        linkUrl="https://galileo.example.com/he"
        initialPages={[]}
        scenes={SCENES}
        demoAccess={null}
        canEditDemoAccess={true}
        vaultAvailable={true}
        onScanned={onScanned}
      />,
      { locale: 'en' },
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('ad-studio-site-scroll-url')).toHaveValue('');

    fireEvent.change(screen.getByTestId('ad-studio-site-scroll-login-url'), {
      target: { value: 'https://galileo.example.com/he/auth' },
    });
    fireEvent.change(screen.getByTestId('ad-studio-site-scroll-username'), {
      target: { value: 'demo@galileo.example.com' },
    });
    fireEvent.change(screen.getByTestId('ad-studio-site-scroll-password'), {
      target: { value: 'SecretPass123!' },
    });
    fireEvent.click(screen.getByTestId('ad-studio-site-scroll-save-and-scan'));

    await waitFor(() => expect(screen.getByTestId('ad-studio-site-scroll-page-1')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/orgs/o/projects/p/ad-studio/demo-access',
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages',
      expect.objectContaining({ method: 'POST', body: '{}' }),
    );
    expect(onScanned).toHaveBeenCalledWith(PAGES);
  });

  it('auto-scans inside the product once on mount when Demo Access is set and no pages exist yet', async () => {
    const fetchMock = vi.fn(async () => json({ sitePages: PAGES }));
    vi.stubGlobal('fetch', fetchMock);
    const onScanned = vi.fn();

    renderWithIntl(
      <SiteScrollPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        linkUrl="https://galileo.example.com/he"
        initialPages={[]}
        scenes={SCENES}
        demoAccess={ACCESS}
        canEditDemoAccess={true}
        onScanned={onScanned}
      />,
      { locale: 'en' },
    );

    await waitFor(() => expect(screen.getByTestId('ad-studio-site-scroll-page-1')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages',
      expect.objectContaining({ method: 'POST', body: '{}' }),
    );
    expect(onScanned).toHaveBeenCalledWith(PAGES);
  });

  it('does not auto-scan again on a later visit after a failed scan, while manual explicit product URL still scans', async () => {
    const fetchMock = vi.fn(async () => json({ error: 'internal' }, 500));
    vi.stubGlobal('fetch', fetchMock);
    const props = {
      orgId: 'o',
      projectId: 'p',
      briefId: 'b1',
      linkUrl: 'https://galileo.example.com/he',
      initialPages: [] as AdStudioSiteScrollPageView[],
      scenes: SCENES,
      demoAccess: ACCESS,
      canEditDemoAccess: true,
    };
    const first = renderWithIntl(<SiteScrollPanel {...props} />, { locale: 'en' });
    await waitFor(() => expect(screen.getByTestId('ad-studio-site-scroll-feedback')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    first.unmount();

    renderWithIntl(<SiteScrollPanel {...props} />, { locale: 'en' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('ad-studio-site-scroll-scan'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('renders unmuted narrated previews, updates auto-weave selection, saves edited narration via PATCH, and sends scene clip callback', async () => {
    const updatedNarration = [{ ...PAGES[0]!, voiceover: 'New line spoken clearly.' }, PAGES[1]!];
    const updatedSelection = [updatedNarration[0]!, { ...PAGES[1]!, selected: true }];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ sitePages: updatedNarration }))
      .mockResolvedValueOnce(json({ sitePages: updatedSelection }));
    vi.stubGlobal('fetch', fetchMock);
    const onUseInScene = vi.fn(async () => undefined);

    renderWithIntl(
      <SiteScrollPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        linkUrl="https://galileo.example.com/he"
        initialPages={PAGES}
        scenes={SCENES}
        demoAccess={ACCESS}
        canEditDemoAccess={true}
        onUseInScene={onUseInScene}
      />,
      { locale: 'en' },
    );

    const card1 = screen.getByTestId('ad-studio-site-scroll-page-1');
    const videoEl = card1.querySelector('video')!;
    expect(videoEl.muted).toBe(false);
    expect(card1).toHaveTextContent(enMessages.AdStudio.siteScroll.insideProductBadge);
    expect(card1).toHaveTextContent(enMessages.AdStudio.siteScroll.narratedBadge);

    fireEvent.change(screen.getByTestId('ad-studio-site-scroll-narration-input-1'), {
      target: { value: 'New line spoken clearly.' },
    });
    fireEvent.click(screen.getByTestId('ad-studio-site-scroll-narration-save-1'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ pageNarration: { pageId: 'page-1', voiceover: 'New line spoken clearly.' } }),
        }),
      ),
    );

    fireEvent.click(screen.getByTestId('ad-studio-site-scroll-toggle-2'));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/orgs/o/projects/p/ad-studio/briefs/b1/site-pages',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ selectedPageIds: ['page-1', 'page-2'] }),
        }),
      ),
    );
    await waitFor(() => expect(screen.getByTestId('ad-studio-site-scroll-toggle-2')).toBeChecked());

    fireEvent.click(screen.getByTestId('ad-studio-site-scroll-use-1'));
    await waitFor(() => expect(onUseInScene).toHaveBeenCalledWith('page-1', 'scene-1'));
  });

  it('renders RTL Hebrew labels and empty hint cleanly', () => {
    renderWithIntl(
      <SiteScrollPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        linkUrl={null}
        initialPages={[]}
        scenes={SCENES}
        demoAccess={null}
        canEditDemoAccess={false}
      />,
      { locale: 'he' },
    );

    expect(screen.getByTestId('ad-studio-site-scroll')).toHaveTextContent(heMessages.AdStudio.siteScroll.title);
    expect(screen.getByTestId('ad-studio-site-scroll')).toHaveTextContent(heMessages.AdStudio.siteScroll.emptyHint);
  });

  it('tells a beginner the inside-product clips are optional and avoids jargon', () => {
    renderWithIntl(
      <SiteScrollPanel
        orgId="o"
        projectId="p"
        briefId="b1"
        linkUrl={null}
        initialPages={[]}
        scenes={SCENES}
        demoAccess={null}
        canEditDemoAccess={false}
      />,
      { locale: 'en' },
    );

    const panel = screen.getByTestId('ad-studio-site-scroll');
    expect(panel).toHaveTextContent(enMessages.AdStudio.siteScroll.title);
    expect(enMessages.AdStudio.siteScroll.title).toMatch(/optional/i);
    expect(enMessages.AdStudio.siteScroll.description).toMatch(/skip/i);
    expect(enMessages.AdStudio.siteScroll.description).not.toMatch(/weaves|synchronized/i);
    expect(panel).toHaveTextContent(enMessages.AdStudio.siteScroll.emptyHint);
    expect(enMessages.AdStudio.siteScroll.emptyHint).toMatch(/works fine without/i);
  });

  it('labels the checkbox, hint and public-product option in plain words (en + he)', () => {
    const jargon = /weave|synchronized|password sign-in/i;
    for (const key of ['autoWeaveHint', 'includeInVideo', 'publicProductLabel'] as const) {
      expect(enMessages.AdStudio.siteScroll[key]).not.toMatch(jargon);
      expect(heMessages.AdStudio.siteScroll[key].length).toBeGreaterThan(0);
    }
    expect(enMessages.AdStudio.siteScroll.includeInVideo).toBe('Add to my video');
  });
});
