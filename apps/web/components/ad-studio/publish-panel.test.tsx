import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import heMessages from '@/messages/he.json';
import { defaultPublishStart, PublishPanel, type PublishCreative } from './publish-panel';

const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }));

const CREATIVES: PublishCreative[] = [
  { key: 'c1-square', kind: 'image', id: 'img1', label: 'Idea 1 · Square', previewSrc: '/img1' },
  { key: 'video', kind: 'video', id: 'vid1', label: 'The video', previewSrc: '/vid1' },
];

function renderPanel(
  props: Partial<React.ComponentProps<typeof PublishPanel>> = {},
  locale: 'en' | 'he' = 'en',
) {
  return renderWithIntl(
    <PublishPanel
      orgId="o"
      projectId="p"
      briefId="b1"
      briefName="Sign fast"
      defaultLink="https://easysign.example"
      defaultPrimaryText="E-signatures for lawyers"
      creatives={CREATIVES}
      destinations={{ meta: true, google_ads: true }}
      canPublish
      published={[]}
      connectionsHref="/he/orgs/o/connections?projectId=p"
      {...props}
    />,
    { locale },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockReset();
});

describe('PublishPanel', () => {

  it('says the planned audience in the singular for one saved audience and one interest', () => {
    const ref = (id: string) => ({ id, name: id, sizeLower: null, sizeUpper: null });
    const targeting = (audiences: number, interests: number) => ({
      countries: ['IL'],
      ageMin: 25,
      ageMax: 65,
      genders: [] as ('male' | 'female')[],
      customAudiences: Array.from({ length: audiences }, (_, i) => ref(`a${i}`)),
      interests: Array.from({ length: interests }, (_, i) => ref(`i${i}`)),
    });
    const one = renderPanel({ metaTargeting: targeting(1, 1) });
    const oneText = screen.getByTestId('ad-studio-publish-audience').textContent ?? '';
    expect(oneText).toContain('1 saved audience,');
    expect(oneText).toContain('1 interest -');
    expect(oneText).not.toContain('1 interests');
    one.unmount();
    const many = renderPanel({ metaTargeting: targeting(3, 2) });
    expect(screen.getByTestId('ad-studio-publish-audience').textContent).toContain(
      '3 saved audiences, 2 interests',
    );
    many.unmount();
    const he = renderPanel({ metaTargeting: targeting(1, 2) }, 'he');
    const heText = screen.getByTestId('ad-studio-publish-audience').textContent ?? '';
    // one and two are spelled out in words, never a bare digit before a plural noun
    expect(heText).not.toMatch(/(^|\s)[12]\s/u);
    expect(heText).toContain('25-65');
    he.unmount();
  });
  it('publishes the search ad to Google Search: it switches to Google Ads, hides the feed copy and previews a results listing', async () => {
    const ad = {
      id: 'e9',
      destination: 'google_ads',
      mediaKind: 'search',
      title: 'Sign fast',
      status: 'done',
      externalUrl: 'https://ads.google.com/x',
      failureCode: null,
      requestedOn: '2026-10-02',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ad }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const search: PublishCreative = {
      key: 'search',
      kind: 'search',
      id: 'search',
      label: 'Search ad (Google)',
      previewSrc: '',
      search: {
        headlines: ['Sign in seconds', 'E-signatures', 'Start free'],
        descriptions: ['Upload, send, signed.'],
        path1: 'sign',
        path2: '',
        keywordCount: 12,
      },
    };
    renderPanel({ creatives: [...CREATIVES, search] });
    fireEvent.click(screen.getByTestId('ad-studio-publish-creative-search'));
    expect(screen.getByText('12 keywords')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Google Ads/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.queryByLabelText(/Headline/)).not.toBeInTheDocument();
    expect(screen.getByTestId('ad-studio-search-preview')).toHaveTextContent(
      'Sign in seconds | E-signatures | Start free',
    );
    // Meta cannot run it.
    fireEvent.click(screen.getByRole('radio', { name: /Facebook/ }));
    expect(
      screen.getByText('A search ad runs on Google Search - choose Google Ads.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create paused ad on Facebook/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /Google Ads/ }));
    fireEvent.click(screen.getByLabelText('No, it does not'));
    fireEvent.click(screen.getByRole('button', { name: 'Create paused ad on Google Ads' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({
      destination: 'google_ads',
      source: { kind: 'search' },
      containsEuPoliticalAdvertising: false,
    });
  });

  it('creates a paused Meta ad from the picked image and links to it', async () => {
    const ad = {
      id: 'e1',
      destination: 'meta',
      mediaKind: 'image',
      title: 'Sign fast',
      status: 'done',
      externalUrl: 'https://adsmanager.facebook.com/x',
      failureCode: null,
      requestedOn: '2026-09-29',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ad }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    renderPanel();

    // Israel is preselected; the United States is added from the list, by name.
    expect(within(screen.getByTestId('ad-studio-countries')).getByText('Israel')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Add a country' }), { target: { value: 'US' } });
    expect(within(screen.getByTestId('ad-studio-countries')).getByText('United States')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create paused ad on Facebook & Instagram' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Created a paused ad on Facebook & Instagram.',
      ),
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/orgs/o/projects/p/ad-studio/briefs/b1/publish');
    expect(JSON.parse(init.body as string)).toEqual({
      destination: 'meta',
      source: { kind: 'image', imageId: 'img1' },
      campaignName: 'Sign fast',
      copy: {
        headline: 'Sign fast',
        primaryText: 'E-signatures for lawyers',
        description: '',
        linkUrl: 'https://easysign.example',
        businessName: '',
      },
      dailyBudget: 20,
      countries: ['IL', 'US'],
    });
    expect(screen.getAllByRole('link', { name: 'Open the ad' })[0]).toHaveAttribute(
      'href',
      'https://adsmanager.facebook.com/x',
    );
    expect(screen.getAllByTestId('ad-studio-published-ad')).toHaveLength(1);
    expect(refresh).toHaveBeenCalled();
  });

  it('answers the EU declaration "no" up front but still needs one, and blocks a Google video ad', () => {
    vi.stubGlobal('fetch', vi.fn());
    renderPanel();
    fireEvent.click(screen.getByRole('radio', { name: /Google Ads/ }));
    const create = screen.getByRole('button', { name: 'Create paused ad on Google Ads' });
    // Nothing to choose: "No, it does not" is already selected, and can be changed.
    expect(screen.getByLabelText('No, it does not')).toBeChecked();
    expect(create).toBeEnabled();

    fireEvent.click(
      screen
        .getByTestId('ad-studio-publish-creative-video')
        .querySelector('input') as HTMLInputElement,
    );
    expect(
      screen.getByText('Google video ads run from YouTube; pick an image for Google Ads.'),
    ).toBeInTheDocument();
    expect(create).toBeDisabled();
  });

  it('shows the explanation the platform gave for a failure next to ours', async () => {
    const ad = {
      id: 'e2',
      destination: 'meta',
      mediaKind: 'image',
      title: 'Sign fast',
      status: 'failed',
      externalUrl: null,
      failureCode: 'account_action_required',
      failureDetail: 'Verify your account',
      requestedOn: '2026-09-30',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ ad }), { status: 502 })),
    );
    renderPanel();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create paused ad on Facebook & Instagram' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Facebook and Instagram need you to verify the account in Facebook\'s ad tool (Ads Manager, at adsmanager.facebook.com)',
      ),
    );
    expect(screen.getByTestId('ad-studio-publish-detail')).toHaveTextContent(
      'The platform said: Verify your account',
    );
  });

  it('says the ad may already exist when the connection drops, in English and Hebrew', async () => {
    for (const locale of ['en', 'he'] as const) {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network down')));
      const { unmount, container } = renderPanel({}, locale);
      fireEvent.submit(container.querySelector('form') as HTMLFormElement);
      const expected = (locale === 'en' ? 'whether the ad was made' : heMessages.AdStudio.publish.connectionLost);
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(expected));
      expect(screen.getByRole('status')).not.toHaveTextContent('Try again in a minute');
      unmount();
    }
  });

  it('shows the validation reasons the server gave', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ error: 'invalid_export', reasons: ['choose at least one country'] }),
            { status: 400 },
          ),
        ),
    );
    renderPanel();
    fireEvent.click(
      screen.getByRole('button', { name: 'Create paused ad on Facebook & Instagram' }),
    );
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Choose at least one country.',
      ),
    );
  });

  it('cannot publish an unconnected platform or without permission, in Hebrew too', () => {
    renderPanel(
      { destinations: { meta: false, google_ads: true }, canPublish: false, creatives: [] },
      'he',
    );
    expect(screen.getByText(heMessages.AdStudio.publish.nothingReady)).toBeInTheDocument();
    expect(
      screen.getByText(heMessages.AdStudio.publish.connectFirst, { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText(heMessages.AdStudio.publish.historyEmpty)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\u05e4\u05d9\u05d9\u05e1\u05d1\u05d5\u05e7 \u05d5\u05d0\u05d9\u05e0\u05e1\u05d8\u05d2\u05e8\u05dd/ })).toBeDisabled();
  });

  it('offers Connect with Facebook where Meta is not connected and the viewer may connect accounts', () => {
    const { unmount } = renderPanel({
      destinations: { meta: false, google_ads: true },
      metaConnectHref: '/api/integrations/meta/start?orgId=o',
    });
    // It starts on the connected platform; picking Facebook offers to connect it.
    expect(screen.getByRole('radio', { name: /Google Ads/ })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: /Facebook/ }));
    expect(screen.getByTestId('ad-studio-connect-meta')).toHaveAttribute(
      'href',
      '/api/integrations/meta/start?orgId=o',
    );
    // Google Ads is connected, so no connect link there.
    fireEvent.click(screen.getByRole('radio', { name: /Google Ads/ }));
    expect(screen.queryByTestId('ad-studio-connect-meta')).toBeNull();
    unmount();
    // Without the right (or with no Meta app configured) it opens the Connections page on Meta instead.
    renderPanel({ destinations: { meta: false, google_ads: true }, metaConnectHref: null });
    fireEvent.click(screen.getByRole('radio', { name: /Facebook/ }));
    expect(screen.queryByTestId('ad-studio-connect-meta')).toBeNull();
    expect(screen.getByTestId('ad-studio-open-connections')).toHaveAttribute('href', '/he/orgs/o/connections?projectId=p&platform=meta_ads');
  });

  it('tests a second creative next to the first, with its own copy', async () => {
    const second: PublishCreative = { key: 'img2', kind: 'image', id: 'img2', label: 'Idea 2 · Square', previewSrc: '/i2', copy: { headline: 'No more paper', primaryText: 'Contracts signed online.', description: '' } };
    const ad = (id: string) => ({ id, destination: 'meta', mediaKind: 'image', title: 'Sign fast', status: 'done', externalUrl: 'https://adsmanager.facebook.com/x', failureCode: null, failureDetail: null, resultKind: 'ad' });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ad: ad('e1') }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ad: ad('e2') }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    renderPanel({ creatives: [...CREATIVES, second] });
    expect(screen.getByTestId('ad-studio-publish-variants')).toHaveTextContent('Try more versions of this ad');
    expect(screen.getByTestId('ad-studio-publish-variants')).not.toHaveTextContent(/ad set/i);
    fireEvent.click(within(screen.getByTestId('ad-studio-publish-variants')).getByRole('checkbox', { name: 'Idea 2 · Square' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create paused ad on Facebook & Instagram' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Created 2 switched-off ads together on Facebook & Instagram.'));
    const variant = JSON.parse((fetchMock.mock.calls[1] as [string, RequestInit])[1].body as string);
    expect(variant).toMatchObject({ source: { kind: 'image', imageId: 'img2' }, addToAdSetOf: 'e1', copy: { headline: 'No more paper' } });
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string).addToAdSetOf).toBeUndefined();
  });

  it('still says the first ad was made when the connection drops while adding an extra version', async () => {
    const second: PublishCreative = { key: 'img2', kind: 'image', id: 'img2', label: 'Idea 2 · Square', previewSrc: '/i2', copy: { headline: 'No more paper', primaryText: 'Contracts signed online.', description: '' } };
    const ad = { id: 'e1', destination: 'meta', mediaKind: 'image', title: 'Sign fast', status: 'done', externalUrl: 'https://adsmanager.facebook.com/x', failureCode: null, failureDetail: null, resultKind: 'ad' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ ad }), { status: 201 })).mockRejectedValueOnce(new TypeError('network down')));
    renderPanel({ creatives: [...CREATIVES, second] });
    fireEvent.click(within(screen.getByTestId('ad-studio-publish-variants')).getByRole('checkbox', { name: 'Idea 2 · Square' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create paused ad on Facebook & Instagram' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Created 1 switched-off ad on Facebook & Instagram. 1 extra ad could not be created.'));
    expect(screen.getByRole('status')).not.toHaveTextContent('whether the ad was made');
  });

  it('starts on the first creative a connected platform takes, so nothing has to be picked', () => {
    const search: PublishCreative = { key: 'search', kind: 'search', id: 'search', label: 'Search', previewSrc: '' };
    expect(defaultPublishStart(CREATIVES, { meta: true, google_ads: true })).toMatchObject({ creative: { key: 'c1-square' }, destination: 'meta' });
    expect(defaultPublishStart([search, ...CREATIVES], { meta: true, google_ads: false })).toMatchObject({ creative: { key: 'c1-square' }, destination: 'meta' });
    expect(defaultPublishStart([CREATIVES[1]!, search], { meta: false, google_ads: true })).toMatchObject({ creative: { key: 'search' }, destination: 'google_ads' });
    // Nothing connected: the first creative, on the platform that takes it.
    expect(defaultPublishStart([search], { meta: false, google_ads: false })).toMatchObject({ creative: { key: 'search' }, destination: 'google_ads' });
    expect(defaultPublishStart([], { meta: true, google_ads: true })).toEqual({ creative: null, destination: 'meta' });
  });

  it('fills the business name from the brand and the country from the ad language, and sends them', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ad: { id: 'e1', destination: 'google_ads', mediaKind: 'image', title: 'x', status: 'done', externalUrl: null, failureCode: null } }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    renderPanel({ destinations: { meta: false, google_ads: true }, language: 'en', businessName: 'EasySign Digital Signatures Ltd' });
    fireEvent.click(screen.getByRole('button', { name: 'Create paused ad on Google Ads' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    // 27 characters: cut to Google's 25 at a word boundary.
    expect(body.copy.businessName).toBe('EasySign Digital');
    expect(body.countries).toEqual(['US']);
    expect(body.containsEuPoliticalAdvertising).toBe(false);
  });
});
