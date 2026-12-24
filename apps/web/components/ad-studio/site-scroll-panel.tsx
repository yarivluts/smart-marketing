'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Film, Globe, KeyRound, Loader2, Mic, RefreshCw } from 'lucide-react';
import {
  AD_STUDIO_DEMO_LIMITS,
  type AdStudioDemoAccessView,
  type AdStudioSiteScrollPageView,
} from '@growthos/shared';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { withFirstFrame } from './media-src';
import { useAdStudioErrorMessage, type AdStudioApiError } from './use-ad-studio-error';

const DEMO_FIELD_CODES = ['login_url', 'username', 'password', 'notes'] as const;

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export interface SiteScrollPanelProps {
  orgId: string;
  projectId: string;
  briefId: string;
  linkUrl: string | null;
  initialPages: AdStudioSiteScrollPageView[];
  scenes: { id: string }[];
  demoAccess?: AdStudioDemoAccessView | null;
  canEditDemoAccess?: boolean;
  vaultAvailable?: boolean;
  busy?: boolean;
  /** Automatically scans product pages once when opening with Demo Access and no scanned pages yet (default true). */
  autoScan?: boolean;
  onUseInScene?: (sitePageId: string, sceneId: string) => Promise<void> | void;
  onScanned?: (pages: AdStudioSiteScrollPageView[]) => void;
}

/**
 * Signs into the customer's product using Demo Access (`demo-access`) or an explicit product
 * screen URL, captures inside-the-product screens (such as course questions, interactive samples,
 * or dashboards rather than marketing sales pages), generates & mixes voice-over narration, and
 * weaves the scrolling clips into the video ad.
 */
export function SiteScrollPanel({
  orgId,
  projectId,
  briefId,
  initialPages,
  scenes,
  demoAccess = null,
  canEditDemoAccess = false,
  vaultAvailable = true,
  busy = false,
  autoScan = true,
  onUseInScene,
  onScanned,
}: SiteScrollPanelProps): React.ReactElement {
  const t = useTranslations('AdStudio');
  const router = useRouter();
  const errorMessage = useAdStudioErrorMessage();
  const [pages, setPages] = React.useState<AdStudioSiteScrollPageView[]>(initialPages);
  React.useEffect(() => setPages(initialPages), [initialPages]);

  const [savedAccess, setSavedAccess] = React.useState<AdStudioDemoAccessView | null>(demoAccess);
  React.useEffect(() => setSavedAccess(demoAccess), [demoAccess]);
  const [editingAccess, setEditingAccess] = React.useState(false);

  const [accessForm, setAccessForm] = React.useState({
    loginUrl: demoAccess?.loginUrl ?? '',
    username: demoAccess?.username ?? '',
    password: '',
    notes: demoAccess?.notes ?? '',
    publicSite: Boolean(demoAccess?.publicSite),
  });
  React.useEffect(() => {
    setAccessForm((current) => ({
      loginUrl: demoAccess?.loginUrl ?? current.loginUrl,
      username: demoAccess?.username ?? current.username,
      password: current.password,
      notes: demoAccess?.notes ?? current.notes,
      publicSite: demoAccess ? Boolean(demoAccess.publicSite) : current.publicSite,
    }));
  }, [demoAccess]);

  // Empty by default so marketing/sales `linkUrl` is never scanned when demo access is intended.
  const [urlDraft, setUrlDraft] = React.useState('');
  const [scanning, setScanning] = React.useState(false);
  const [savingAccess, setSavingAccess] = React.useState(false);
  const [savingSelection, setSavingSelection] = React.useState(false);
  const [savingNarrationId, setSavingNarrationId] = React.useState<string | null>(null);
  const [applyingPageId, setApplyingPageId] = React.useState<string | null>(null);
  const [sceneByPage, setSceneByPage] = React.useState<Record<string, string>>({});
  const [voiceoverByPage, setVoiceoverByPage] = React.useState<Record<string, string>>({});
  const [videoRevision, setVideoRevision] = React.useState(0);
  const [feedback, setFeedback] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const autoScannedKey = React.useRef<string | null>(null);
  const urlInputId = React.useId();

  const apiRoot = `/api/orgs/${orgId}/projects/${projectId}/ad-studio`;
  const base = `${apiRoot}/briefs/${briefId}/site-pages`;

  const runScan = React.useCallback(
    async (explicitProductUrl: string, silent = false) => {
      const trimmed = explicitProductUrl.trim();
      setScanning(true);
      if (!silent) setFeedback(null);
      try {
        const response = await fetch(base, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(trimmed ? { siteUrl: trimmed } : {}),
        });
        const result = (await response.json().catch(() => ({}))) as AdStudioApiError & {
          sitePages?: AdStudioSiteScrollPageView[];
        };
        if (!response.ok) {
          setFeedback({ tone: 'error', text: errorMessage(result) });
          return;
        }
        const nextPages = result.sitePages ?? [];
        setPages(nextPages);
        setVoiceoverByPage({});
        setVideoRevision((v) => v + 1);
        onScanned?.(nextPages);
        if (!silent) {
          setFeedback({ tone: 'ok', text: t('siteScroll.scanSuccess') });
        }
      } catch {
        setFeedback({ tone: 'error', text: t('errorGeneric') });
      } finally {
        setScanning(false);
      }
    },
    [base, errorMessage, onScanned, t],
  );

  React.useEffect(() => {
    if (!autoScan) return;
    if (!savedAccess || initialPages.length > 0) return;
    const key = `${briefId}:${savedAccess.loginUrl}`;
    if (autoScannedKey.current === key) return;
    autoScannedKey.current = key;
    const storageKey = `adStudio.productScrollAutoScan.${key}`;
    try {
      if (window.localStorage.getItem(storageKey)) return;
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // Storage blocked: fall back to once per page load.
    }
    void runScan('', true);
  }, [autoScan, briefId, initialPages.length, runScan, savedAccess]);

  async function saveAccessAndScan(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (savingAccess || scanning || busy) return;
    setSavingAccess(true);
    setFeedback(null);
    try {
      const payload = accessForm.publicSite
        ? { loginUrl: accessForm.loginUrl, username: '', password: '', notes: accessForm.notes, publicSite: true }
        : {
            loginUrl: accessForm.loginUrl,
            username: accessForm.username,
            password: accessForm.password,
            notes: accessForm.notes,
          };
      const response = await fetch(`${apiRoot}/demo-access`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demoAccess: payload }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        demoAccess?: AdStudioDemoAccessView;
        fields?: string[];
        code?: string;
      };
      if (!response.ok) {
        const fields = (body.fields ?? []).filter((field): field is (typeof DEMO_FIELD_CODES)[number] =>
          (DEMO_FIELD_CODES as readonly string[]).includes(field),
        );
        setFeedback({
          tone: 'error',
          text: fields.length
            ? fields.map((field) => t(`demo.field.${field}`)).join(' ')
            : body.code === 'vault_not_configured'
              ? t('demo.vaultMissing')
              : t('demo.saveServerFailed'),
        });
        return;
      }
      const nextAccess: AdStudioDemoAccessView = body.demoAccess ?? {
        loginUrl: accessForm.loginUrl,
        username: accessForm.publicSite ? null : accessForm.username,
        hasPassword: !accessForm.publicSite,
        publicSite: accessForm.publicSite,
        notes: accessForm.notes,
        lastChangedOn: new Date().toISOString(),
      };
      const nextKey = `${briefId}:${nextAccess.loginUrl}`;
      autoScannedKey.current = nextKey;
      try {
        window.localStorage.setItem(`adStudio.productScrollAutoScan.${nextKey}`, '1');
      } catch {
        // Ignore storage errors.
      }
      setSavedAccess(nextAccess);
      setAccessForm((current) => ({ ...current, password: '' }));
      setEditingAccess(false);
      router.refresh();
      await runScan(urlDraft, false);
    } catch {
      setFeedback({ tone: 'error', text: t('demo.saveFailed') });
    } finally {
      setSavingAccess(false);
    }
  }

  async function togglePageSelection(pageId: string): Promise<void> {
    const nextIds = pages
      .filter((entry) => (entry.id === pageId ? !entry.selected : entry.selected))
      .map((entry) => entry.id);
    setSavingSelection(true);
    setFeedback(null);
    try {
      const response = await fetch(base, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedPageIds: nextIds }),
      });
      const result = (await response.json().catch(() => ({}))) as AdStudioApiError & {
        sitePages?: AdStudioSiteScrollPageView[];
      };
      if (!response.ok) {
        setFeedback({ tone: 'error', text: errorMessage(result) });
        return;
      }
      if (result.sitePages) setPages(result.sitePages);
      setFeedback({ tone: 'ok', text: t('siteScroll.selectionSaved') });
    } catch {
      setFeedback({ tone: 'error', text: t('errorGeneric') });
    } finally {
      setSavingSelection(false);
    }
  }

  async function savePageNarration(page: AdStudioSiteScrollPageView): Promise<void> {
    const draft = (voiceoverByPage[page.id] ?? page.voiceover ?? '').trim();
    setSavingNarrationId(page.id);
    setFeedback(null);
    try {
      const response = await fetch(base, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageNarration: { pageId: page.id, voiceover: draft } }),
      });
      const result = (await response.json().catch(() => ({}))) as AdStudioApiError & {
        sitePages?: AdStudioSiteScrollPageView[];
      };
      if (!response.ok) {
        setFeedback({ tone: 'error', text: errorMessage(result) });
        return;
      }
      if (result.sitePages) {
        setPages(result.sitePages);
        setVoiceoverByPage((current) => {
          const next = { ...current };
          delete next[page.id];
          return next;
        });
      }
      setVideoRevision((v) => v + 1);
      setFeedback({ tone: 'ok', text: t('siteScroll.narrationSaved') });
    } catch {
      setFeedback({ tone: 'error', text: t('errorGeneric') });
    } finally {
      setSavingNarrationId(null);
    }
  }

  async function handleUseInScene(pageId: string): Promise<void> {
    if (!onUseInScene) return;
    const fallbackSceneId = scenes[0]?.id;
    const targetSceneId = sceneByPage[pageId] || fallbackSceneId;
    if (!targetSceneId) return;
    setApplyingPageId(pageId);
    try {
      await onUseInScene(pageId, targetSceneId);
    } finally {
      setApplyingPageId(null);
    }
  }

  const fallbackSceneId = scenes[0]?.id ?? '';
  const showAccessForm = editingAccess || (!savedAccess && canEditDemoAccess);
  const canScanNow = !scanning && !savingAccess && !busy && (Boolean(savedAccess) || urlDraft.trim().length > 0);
  const needsVault = !accessForm.publicSite && !vaultAvailable;

  return (
    <section
      className="flex flex-col gap-3 rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5"
      aria-labelledby="ad-studio-site-scroll-heading"
      data-testid="ad-studio-site-scroll"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Globe className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 id="ad-studio-site-scroll-heading" className="font-pp-display text-sm font-bold">
              {t('siteScroll.title')}
            </h3>
            <p className="text-xs text-muted-foreground">{t('siteScroll.description')}</p>
          </div>
        </div>
        {pages.length > 0 ? (
          <span
            className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary"
            data-testid="ad-studio-site-scroll-count"
          >
            {t('siteScroll.scannedCount', { count: pages.length })}
          </span>
        ) : null}
      </div>

      {savedAccess && !showAccessForm ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2.5 text-xs"
          data-testid="ad-studio-site-scroll-demo-status"
        >
          <div className="flex min-w-0 items-center gap-2">
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">
                {t('siteScroll.demoReadyFor', { host: hostOf(savedAccess.loginUrl) })}
              </p>
              {savedAccess.notes ? (
                <p className="truncate text-[11px] text-muted-foreground" dir="auto">
                  {savedAccess.notes}
                </p>
              ) : null}
            </div>
          </div>
          {canEditDemoAccess ? (
            <button
              type="button"
              onClick={() => setEditingAccess(true)}
              data-testid="ad-studio-site-scroll-edit-access"
              className="rounded-full border border-border bg-background px-3 py-1 text-[11px] font-semibold hover:bg-muted"
            >
              {t('siteScroll.editAccess')}
            </button>
          ) : null}
        </div>
      ) : null}

      {showAccessForm ? (
        <form
          onSubmit={(event) => void saveAccessAndScan(event)}
          autoComplete="off"
          data-testid="ad-studio-site-scroll-demo-form"
          className="flex flex-col gap-2.5 rounded-2xl border border-primary/20 bg-muted/30 p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t('siteScroll.demoSetupTitle')}
            </span>
            {savedAccess ? (
              <button
                type="button"
                onClick={() => setEditingAccess(false)}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {t('siteScroll.cancelEditAccess')}
              </button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{t('siteScroll.demoSetupHint')}</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground sm:col-span-2">
              {t('demo.loginUrl')}
              <input
                type="url"
                required
                value={accessForm.loginUrl}
                onChange={(event) => setAccessForm((cur) => ({ ...cur, loginUrl: event.target.value }))}
                maxLength={AD_STUDIO_DEMO_LIMITS.loginUrl}
                placeholder={t('demo.loginUrlPlaceholder')}
                dir="ltr"
                autoComplete="off"
                data-testid="ad-studio-site-scroll-login-url"
                className="h-9 rounded-xl border border-input bg-background px-3 text-sm text-foreground"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-xs sm:col-span-2">
              <span className="inline-flex items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={accessForm.publicSite}
                  onChange={(event) => setAccessForm((cur) => ({ ...cur, publicSite: event.target.checked }))}
                  data-testid="ad-studio-site-scroll-public-site"
                />
                {t('siteScroll.publicProductLabel')}
              </span>
            </label>
            {!accessForm.publicSite ? (
              <>
                <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                  {t('demo.username')}
                  <input
                    value={accessForm.username}
                    required
                    onChange={(event) => setAccessForm((cur) => ({ ...cur, username: event.target.value }))}
                    maxLength={AD_STUDIO_DEMO_LIMITS.username}
                    dir="ltr"
                    autoComplete="off"
                    data-testid="ad-studio-site-scroll-username"
                    className="h-9 rounded-xl border border-input bg-background px-3 text-sm text-foreground"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                  {t('demo.password')}
                  <input
                    type="password"
                    value={accessForm.password}
                    required={!savedAccess?.hasPassword}
                    onChange={(event) => setAccessForm((cur) => ({ ...cur, password: event.target.value }))}
                    maxLength={AD_STUDIO_DEMO_LIMITS.password}
                    placeholder={savedAccess?.hasPassword ? t('demo.passwordKeep') : ''}
                    dir="ltr"
                    autoComplete="new-password"
                    data-testid="ad-studio-site-scroll-password"
                    className="h-9 rounded-xl border border-input bg-background px-3 text-sm text-foreground"
                  />
                </label>
              </>
            ) : null}
            <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground sm:col-span-2">
              {t('demo.notes')}
              <textarea
                value={accessForm.notes}
                onChange={(event) => setAccessForm((cur) => ({ ...cur, notes: event.target.value }))}
                maxLength={AD_STUDIO_DEMO_LIMITS.notes}
                rows={2}
                dir="auto"
                placeholder={t('siteScroll.demoNotesPlaceholder')}
                data-testid="ad-studio-site-scroll-notes"
                className="rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
              />
            </label>
          </div>
          {needsVault ? <p className="text-xs text-destructive">{t('demo.vaultMissing')}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={savingAccess || scanning || busy || needsVault || !accessForm.loginUrl.trim()}
              data-testid="ad-studio-site-scroll-save-and-scan"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {savingAccess || scanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {savingAccess || scanning ? t('siteScroll.scanning') : t('siteScroll.saveAccessAndScan')}
            </button>
          </div>
        </form>
      ) : null}

      {!savedAccess && !canEditDemoAccess ? (
        <p className="rounded-2xl border border-dashed border-border/70 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
          {t('siteScroll.demoReadOnlyHint')}
        </p>
      ) : null}

      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void runScan(urlDraft, false);
        }}
      >
        <label htmlFor={urlInputId} className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground">
          {t('siteScroll.urlLabel')}
          <input
            id={urlInputId}
            type="url"
            value={urlDraft}
            onChange={(event) => setUrlDraft(event.target.value)}
            placeholder={t('siteScroll.urlPlaceholder')}
            dir="ltr"
            data-testid="ad-studio-site-scroll-url"
            className="h-9 min-w-0 rounded-xl border border-input bg-background px-3 text-sm text-foreground"
          />
        </label>
        <button
          type="submit"
          disabled={!canScanNow}
          data-testid="ad-studio-site-scroll-scan"
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {scanning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {scanning
            ? t('siteScroll.scanning')
            : pages.length > 0
              ? t('siteScroll.rescan')
              : t('siteScroll.scanNow')}
        </button>
      </form>

      {feedback ? (
        <p
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          data-testid="ad-studio-site-scroll-feedback"
          className={cn(
            'text-xs font-medium',
            feedback.tone === 'error' ? 'text-destructive' : 'text-success',
          )}
        >
          {feedback.text}
        </p>
      ) : null}

      {pages.length === 0 && !scanning ? (
        <p className="rounded-2xl border border-dashed border-border/70 bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
          {t('siteScroll.emptyHint')}
        </p>
      ) : null}

      {pages.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-xs text-muted-foreground">{t('siteScroll.autoWeaveHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((page, index) => {
              const targetScene = sceneByPage[page.id] || fallbackSceneId;
              const narrationDraft = voiceoverByPage[page.id] ?? page.voiceover ?? '';
              const narrationDirty = (voiceoverByPage[page.id] ?? page.voiceover ?? '').trim() !== (page.voiceover ?? '').trim();
              const isSavingNarration = savingNarrationId === page.id;
              return (
                <article
                  key={page.id}
                  data-testid={`ad-studio-site-scroll-page-${index + 1}`}
                  className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-background/60 p-3"
                >
                  <video
                    src={withFirstFrame(`${page.videoUrl}&v=${videoRevision}`)}
                    poster={page.screenshotUrl}
                    controls
                    loop
                    playsInline
                    preload="metadata"
                    aria-label={page.title}
                    className="aspect-[9/16] max-h-56 w-full rounded-xl bg-black/90 object-cover"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                        {t(`siteScroll.kind.${page.kind}`)}
                      </span>
                      {page.fromDemoAccess ? (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          {t('siteScroll.insideProductBadge')}
                        </span>
                      ) : null}
                      {page.hasNarrationAudio ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                          <Mic className="h-2.5 w-2.5" aria-hidden="true" />
                          {t('siteScroll.narratedBadge')}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {t('siteScroll.durationBadge', { seconds: page.durationSeconds })}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground" dir="auto">
                      {page.title}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground" dir="ltr">
                      {page.hostAndPath}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1 rounded-xl border border-border/60 bg-muted/25 p-2">
                    <label
                      htmlFor={`${page.id}-narration`}
                      className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground"
                    >
                      <Mic className="h-3 w-3" aria-hidden="true" />
                      {t('siteScroll.narrationLabel')}
                    </label>
                    <textarea
                      id={`${page.id}-narration`}
                      rows={2}
                      maxLength={240}
                      dir="auto"
                      value={narrationDraft}
                      onChange={(event) =>
                        setVoiceoverByPage((cur) => ({ ...cur, [page.id]: event.target.value }))
                      }
                      placeholder={t('siteScroll.narrationPlaceholder')}
                      data-testid={`ad-studio-site-scroll-narration-input-${index + 1}`}
                      className="min-h-[2.75rem] w-full rounded-lg border border-input bg-background px-2 py-1 text-xs text-foreground"
                    />
                    <button
                      type="button"
                      disabled={
                        busy ||
                        isSavingNarration ||
                        (!narrationDirty && (page.hasNarrationAudio || narrationDraft.trim().length === 0))
                      }
                      onClick={() => void savePageNarration(page)}
                      data-testid={`ad-studio-site-scroll-narration-save-${index + 1}`}
                      className="inline-flex h-7 items-center justify-center gap-1 self-end rounded-lg border border-border bg-card px-2.5 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                    >
                      {isSavingNarration ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Mic className="h-3 w-3" aria-hidden="true" />
                      )}
                      {t('siteScroll.saveNarration')}
                    </button>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                    <input
                      type="checkbox"
                      checked={page.selected}
                      disabled={savingSelection || busy}
                      onChange={() => void togglePageSelection(page.id)}
                      data-testid={`ad-studio-site-scroll-toggle-${index + 1}`}
                      className="h-4 w-4 rounded border-input"
                    />
                    <span>{t('siteScroll.includeInVideo')}</span>
                  </label>
                  {onUseInScene && scenes.length > 0 ? (
                    <div className="mt-auto flex items-center gap-1.5 pt-1">
                      {scenes.length > 1 ? (
                        <select
                          aria-label={t('siteScroll.sceneSelectLabel')}
                          value={targetScene}
                          onChange={(event) =>
                            setSceneByPage((cur) => ({ ...cur, [page.id]: event.target.value }))
                          }
                          disabled={busy || applyingPageId !== null}
                          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-xs text-foreground"
                        >
                          {scenes.map((scene, sceneIdx) => (
                            <option key={scene.id} value={scene.id}>
                              {t('sceneLabel', { number: sceneIdx + 1 })}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy || applyingPageId !== null}
                        onClick={() => void handleUseInScene(page.id)}
                        data-testid={`ad-studio-site-scroll-use-${index + 1}`}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-card px-2.5 text-xs font-semibold hover:bg-muted disabled:opacity-50"
                      >
                        {applyingPageId === page.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Film className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {t('siteScroll.useInScene')}
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
