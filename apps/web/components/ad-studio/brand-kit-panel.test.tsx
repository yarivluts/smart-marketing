import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { renderWithIntl } from '@/tests/e2e/helpers/test-harness';
import { BrandKitPanel } from './brand-kit-panel';

vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const EMPTY = { brandName: '', slogan: '', toneOfVoice: '', avoidWords: [], colors: [] };

afterEach(() => vi.unstubAllGlobals());

describe('BrandKitPanel', () => {
  it('lets a project admin set the name, a word to avoid and a colour, and saves them', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify({ brandKit: JSON.parse(String(init?.body)).brandKit }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    renderWithIntl(<BrandKitPanel orgId="o" projectId="p" initial={EMPTY} canEdit />, { locale: 'en' });
    const save = screen.getByRole('button', { name: 'Save brand kit' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Brand name/), { target: { value: 'EasySign' } });
    fireEvent.change(screen.getByLabelText(/^Slogan/), { target: { value: 'Sign anywhere' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Words and phrases never to use' }), { target: { value: 'cheap' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a colour' }));
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Brand kit saved.'));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/orgs/o/projects/p/ad-studio/brand-kit');
    expect(JSON.parse(String(init.body)).brandKit).toEqual({ brandName: 'EasySign', slogan: 'Sign anywhere', toneOfVoice: '', avoidWords: ['cheap'], colors: ['#5b4fe9'] });
  });

  it('shows the kit read-only to someone who cannot change it', () => {
    renderWithIntl(<BrandKitPanel orgId="o" projectId="p" initial={{ ...EMPTY, brandName: 'EasySign', avoidWords: ['cheap'] }} canEdit={false} />, { locale: 'en' });
    expect(screen.getByLabelText(/^Brand name/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save brand kit' })).toBeNull();
    expect(screen.getByText('Only project admins can change the brand kit.')).toBeInTheDocument();
  });
});

describe('BrandKitPanel save failure', () => {
  it('says nothing was changed and to check the connection when the save fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    renderWithIntl(<BrandKitPanel orgId="o" projectId="p" initial={EMPTY} canEdit />, { locale: 'en' });
    fireEvent.change(screen.getByLabelText(/^Brand name/), { target: { value: 'EasySign' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save brand kit' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('nothing was changed. Check your internet connection'));
  });
});

describe('BrandKitPanel save server refusal', () => {
  it('says try again in a minute, without blaming the internet, when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    renderWithIntl(<BrandKitPanel orgId="o" projectId="p" initial={EMPTY} canEdit />, { locale: 'en' });
    fireEvent.change(screen.getByLabelText(/^Brand name/), { target: { value: 'EasySign' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save brand kit' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('nothing was changed. Try again in a minute.'));
    expect(screen.getByRole('status')).not.toHaveTextContent('internet');
  });
});

describe('BrandKitPanel logo failure', () => {
  it('says the logo was not changed, not the brand kit, when the upload fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const { container } = renderWithIntl(<BrandKitPanel orgId="o" projectId="p" initial={EMPTY} canEdit />, { locale: 'en' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The logo was not changed. Check your internet connection'));
  });

  it('says the logo was not changed when the server refuses it for another reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_logo' }), { status: 400 })));
    const { container } = renderWithIntl(<BrandKitPanel orgId="o" projectId="p" initial={EMPTY} canEdit />, { locale: 'en' });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The logo was not changed. Try again in a minute.'));
    expect(screen.getByRole('status')).not.toHaveTextContent('internet');
  });
});
