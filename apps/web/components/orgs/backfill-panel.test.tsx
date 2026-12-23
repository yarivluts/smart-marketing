import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import { BackfillPanel, type BackfillPanelProps } from './backfill-panel';

const refresh = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}));

const baseProps: BackfillPanelProps = {
  orgId: 'org-1',
  projectId: 'proj-1',
  environmentId: 'env-dev',
  environmentLabel: 'Dev',
  canConfigure: true,
  endpoint: null,
  availableSchemas: [
    { kind: 'entity', name: 'customer' },
    { kind: 'event', name: 'signup' },
  ],
  backfills: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockReset();
});

describe('BackfillPanel', () => {
  it('explains the backfill in plain words, without go-live or ingest API jargon', () => {
    renderWithIntl(<BackfillPanel {...baseProps} />, { locale: 'en' });
    const text = document.body.textContent ?? '';
    expect(text).toContain('customers who existed before you connected it are missing');
    expect(text).not.toMatch(/go-live|ingest API/i);
  });

  it('explains the backfill in plain Hebrew without the English API term', () => {
    renderWithIntl(<BackfillPanel {...baseProps} />, { locale: 'he' });
    const text = document.body.textContent ?? '';
    expect(text).toContain('לקוחות שהיו קיימים לפני החיבור חסרים');
    expect(text).not.toMatch(/API|העלייה לאוויר/);
  });

  it('registers an endpoint with the selected schemas and shows the secret exactly once', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: 'https://x.example/hook', schemas: [], signingSecret: 'whsec_abc' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    renderWithIntl(<BackfillPanel {...baseProps} />, { locale: 'en' });

    expect(screen.getByText('No backfill endpoint is registered for this environment yet.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Endpoint URL (https)'), { target: { value: 'https://x.example/hook' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save endpoint' }));

    await waitFor(() => expect(screen.getByTestId('backfill-secret')).toHaveTextContent('whsec_abc'));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/orgs/org-1/projects/proj-1/backfill-endpoint');
    // Entity schemas are preselected; the event schema is not.
    expect(JSON.parse(String(init.body))).toEqual({ environmentId: 'env-dev', url: 'https://x.example/hook', schemas: [{ kind: 'entity', name: 'customer' }], rotateSecret: false });
    expect(refresh).toHaveBeenCalled();
  });

  it('requests a backfill and follows each one through its steps', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ backfill: { status: 'delivered' } }), { status: 200 })));
    renderWithIntl(
      <BackfillPanel
        {...baseProps}
        endpoint={{ url: 'https://x.example/hook', schemas: [{ kind: 'entity', name: 'customer' }] }}
        backfills={[
          { backfillId: 'bf1', status: 'receiving', requestedAt: '2026-09-27T10:00:00Z', progress: { batches: 2, accepted: 8, duplicates: 6, quarantined: 0 } },
          { backfillId: 'bf0', status: 'failed', requestedAt: '2026-09-26T10:00:00Z', failureReason: 'The endpoint answered HTTP 401.', progress: { batches: 0, accepted: 0, duplicates: 0, quarantined: 0 } },
        ]}
      />,
      { locale: 'en' },
    );

    const receiving = within(screen.getByTestId('backfill-bf1'));
    expect(receiving.getByText('2 batches · 8 accepted · 6 duplicates · 0 quarantined')).toBeInTheDocument();
    expect(receiving.getAllByRole('listitem').map((step) => step.className.includes('text-success'))).toEqual([true, true, true, false]);
    expect(within(screen.getByTestId('backfill-bf0')).getByText('Failed: Your endpoint refused the request (HTTP 401). Check that it accepts the signing secret, then request again.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Request backfill' }));
    await waitFor(() => expect(screen.getByText(/Backfill requested/)).toBeInTheDocument());
  });

  it('explains a failed backfill in plain words and never prints the raw server text', () => {
    const entry = (backfillId: string, failureReason: string) => ({
      backfillId,
      status: 'failed' as const,
      requestedAt: '2026-09-26T10:00:00Z',
      failureReason,
      progress: { batches: 0, accepted: 0, duplicates: 0, quarantined: 0 },
    });
    renderWithIntl(
      <BackfillPanel
        {...baseProps}
        endpoint={{ url: 'https://x.example/hook', schemas: [{ kind: 'entity', name: 'customer' }] }}
        backfills={[entry('a', 'The endpoint answered HTTP 502.'), entry('b', 'Delivery failed: ECONNREFUSED')]}
      />,
      { locale: 'he' },
    );
    expect(within(screen.getByTestId('backfill-a')).getByText(/שגיאה בצד הנקודה שלכם \(HTTP 502\)/)).toBeInTheDocument();
    const generic = within(screen.getByTestId('backfill-b'));
    expect(generic.getByText(/לא הצלחנו להגיע לנקודה שלכם/)).toBeInTheDocument();
    expect(screen.queryByText(/ECONNREFUSED/)).toBeNull();
  });

  it('says nothing was changed or resent when the connection drops', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    renderWithIntl(<BackfillPanel {...baseProps} endpoint={{ url: 'https://x.example/hook', schemas: [{ kind: 'entity', name: 'customer' }] }} />, { locale: 'en' });

    fireEvent.click(screen.getByRole('button', { name: 'Request backfill' }));
    expect(await screen.findByText(/The request was not sent, so nothing was resent\. Check your internet connection/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request backfill' })).toBeEnabled();

    fireEvent.click(screen.getByText('Change endpoint'));
    fireEvent.click(screen.getByRole('button', { name: 'Save endpoint' }));
    expect(await screen.findByText(/We could not save the address\. Nothing was changed\. Check your internet connection/)).toBeInTheDocument();
  });

  it('blames the internet only when the connection drops, not when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    renderWithIntl(<BackfillPanel {...baseProps} endpoint={{ url: 'https://x.example/hook', schemas: [{ kind: 'entity', name: 'customer' }] }} />, { locale: 'en' });

    fireEvent.click(screen.getByRole('button', { name: 'Request backfill' }));
    expect(await screen.findByText(/The request was not sent - GrowthOS could not take it, so nothing was resent\. Try again in a minute\./)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Change endpoint'));
    fireEvent.click(screen.getByRole('button', { name: 'Save endpoint' }));
    expect(await screen.findByText(/GrowthOS could not take it\. Nothing was changed\. Try again in a minute\./)).toBeInTheDocument();
    expect(screen.queryByText(/internet/)).toBeNull();
  });

  it('is read-only without project.configure', () => {
    renderWithIntl(<BackfillPanel {...baseProps} canConfigure={false} endpoint={{ url: 'https://x.example/hook', schemas: [{ kind: 'entity', name: 'customer' }] }} />, {
      locale: 'en',
    });
    expect(screen.queryByRole('button', { name: 'Request backfill' })).toBeNull();
    expect(screen.queryByText('Change endpoint')).toBeNull();
  });
});
