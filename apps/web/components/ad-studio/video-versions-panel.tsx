'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  Archive,
  Check,
  Clock,
  Film,
  Loader2,
  Mic,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AD_SHARE_AUDIO_LABEL_MAX,
  AD_SHARE_AUDIO_REJECTION_NOTE_MAX,
  type AdShareAudioDecisionAction,
  type AdShareAudioSuggestionView,
  type AdStudioVideoSource,
} from '@growthos/shared';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { AdStudioVideoView } from '@/lib/ad-studio/view';
import { useLocalDateTime } from './use-local-date-time';

const MEDIUM = { dateStyle: 'medium', timeStyle: 'short' } as const;

/** Extends `AdStudioVideoView` with optional versioning metadata added by the versioning backend. */
export type AdStudioVersionedVideoView = AdStudioVideoView & {
  version?: number | null;
  label?: string | null;
  chosen?: boolean | null;
  source?: AdStudioVideoSource | null;
  parentVideoId?: string | null;
  audioSuggestionId?: string | null;
};

export interface VideoVersionsPanelProps {
  orgId: string;
  projectId: string;
  briefId: string;
  videos: AdStudioVersionedVideoView[];
  initialSuggestions: AdShareAudioSuggestionView[];
  previewVideoId: string | null;
  onPreviewVideo: (videoId: string | null) => void;
  onVideosChange?: (videos: AdStudioVersionedVideoView[]) => void;
  onSuggestionsChange?: (suggestions: AdShareAudioSuggestionView[]) => void;
  id?: string;
}

type SuggestionTab = 'pending' | 'rejected';

/** The server answered but refused; a dropped connection is a TypeError from fetch instead. */
class ServerRefusedError extends Error {}

function failureMessageKey(error: unknown): 'actionError' | 'actionServerError' {
  return error instanceof ServerRefusedError ? 'actionServerError' : 'actionError';
}

function suggestionMediaFallback(
  orgId: string,
  projectId: string,
  briefId: string,
  suggestionId: string,
): string {
  return `/api/orgs/${orgId}/projects/${projectId}/ad-studio/briefs/${briefId}/audio-suggestions/${suggestionId}/media`;
}

export function resolveActiveVideoId(videos: readonly AdStudioVersionedVideoView[]): string | null {
  const ready = videos.filter((video) => video.status === 'ready');
  if (ready.length === 0) return null;
  return (ready.find((video) => video.chosen === true) ?? ready[0]).id;
}

export function sortVideoVersions(
  videos: readonly AdStudioVersionedVideoView[],
): AdStudioVersionedVideoView[] {
  return videos
    .filter((video) => video.status === 'ready' || video.status === 'assembling')
    .slice()
    .sort((a, b) => {
      const versionDiff = (b.version ?? 0) - (a.version ?? 0);
      if (versionDiff !== 0) return versionDiff;
      return (b.requestedOn ?? '').localeCompare(a.requestedOn ?? '');
    });
}

/**
 * Admin panel inside VideoStudio for switching the active assembled video version, renaming
 * versions, previewing any version in the player, and reviewing client audio suggestions
 * (Approve & set active, Create new version, Reject while keeping archive, or Reopen).
 */
export function VideoVersionsPanel({
  orgId,
  projectId,
  briefId,
  videos: videosProp,
  initialSuggestions,
  previewVideoId,
  onPreviewVideo,
  onVideosChange,
  onSuggestionsChange,
  id = 'video-versions',
}: VideoVersionsPanelProps): React.ReactElement {
  const t = useTranslations('AdStudio.videoVersions');
  const tStudio = useTranslations('AdStudio');
  const tPublic = useTranslations('AdShare.public');
  const router = useRouter();
  const formatWhen = useLocalDateTime(MEDIUM);
  const base = `/api/orgs/${orgId}/projects/${projectId}/ad-studio/briefs/${briefId}`;

  const [videos, setVideos] = React.useState<AdStudioVersionedVideoView[]>(videosProp);
  const [suggestions, setSuggestions] = React.useState<AdShareAudioSuggestionView[]>(initialSuggestions);
  const [activeTab, setActiveTab] = React.useState<SuggestionTab>('pending');

  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState('');
  const [activatingId, setActivatingId] = React.useState<string | null>(null);
  const [savingRenameId, setSavingRenameId] = React.useState<string | null>(null);

  const [labelDrafts, setLabelDrafts] = React.useState<Record<string, string>>({});
  const [rejectionNotes, setRejectionNotes] = React.useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = React.useState<string | null>(null);
  const [createdVersionId, setCreatedVersionId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  React.useEffect(() => setVideos(videosProp), [videosProp]);
  React.useEffect(() => setSuggestions(initialSuggestions), [initialSuggestions]);

  const sortedVersions = React.useMemo(() => sortVideoVersions(videos), [videos]);
  const activeVideoId = React.useMemo(() => resolveActiveVideoId(videos), [videos]);

  const pendingSuggestions = React.useMemo(
    () => suggestions.filter((item) => item.status === 'pending'),
    [suggestions],
  );
  const rejectedSuggestions = React.useMemo(
    () => suggestions.filter((item) => item.status === 'rejected'),
    [suggestions],
  );

  const versionLookup = React.useMemo(() => {
    const map = new Map<string, { version: number; label: string | null; status: string }>();
    sortedVersions.forEach((video, index) => {
      const versionNum = video.version ?? sortedVersions.length - index;
      map.set(video.id, {
        version: versionNum,
        label: video.label ?? null,
        status: video.status,
      });
    });
    return map;
  }, [sortedVersions]);

  function commitVideos(next: AdStudioVersionedVideoView[]): void {
    setVideos(next);
    onVideosChange?.(next);
  }

  function commitSuggestions(next: AdShareAudioSuggestionView[]): void {
    setSuggestions(next);
    onSuggestionsChange?.(next);
  }

  async function handleSetActive(videoId: string): Promise<void> {
    setActivatingId(videoId);
    setFeedback(null);
    try {
      const response = await fetch(`${base}/videos/${encodeURIComponent(videoId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chosen: true }),
      });
      if (!response.ok) throw new ServerRefusedError();
      const data = (await response.json()) as { video?: AdStudioVersionedVideoView };
      const nextVideos = videos.map((video) => {
        if (video.id === videoId) {
          return { ...video, ...(data.video ?? {}), chosen: true };
        }
        return { ...video, chosen: false };
      });
      commitVideos(nextVideos);
      onPreviewVideo(null);
      setFeedback({ tone: 'ok', text: t('actionSuccess') });
      router.refresh();
    } catch (error) {
      setFeedback({ tone: 'error', text: t(failureMessageKey(error)) });
    } finally {
      setActivatingId(null);
    }
  }

  async function handleSaveRename(videoId: string): Promise<void> {
    setSavingRenameId(videoId);
    setFeedback(null);
    const trimmed = renameDraft.trim();
    const label = trimmed.length > 0 ? trimmed : null;
    try {
      const response = await fetch(`${base}/videos/${encodeURIComponent(videoId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ label }),
      });
      if (!response.ok) throw new ServerRefusedError();
      const data = (await response.json()) as { video?: AdStudioVersionedVideoView };
      const nextVideos = videos.map((video) =>
        video.id === videoId ? { ...video, ...(data.video ?? {}), label } : video,
      );
      commitVideos(nextVideos);
      setRenamingId(null);
      setRenameDraft('');
      setFeedback({ tone: 'ok', text: t('actionSuccess') });
      router.refresh();
    } catch (error) {
      setFeedback({ tone: 'error', text: t(failureMessageKey(error)) });
    } finally {
      setSavingRenameId(null);
    }
  }

  async function handleDecide(
    suggestion: AdShareAudioSuggestionView,
    action: AdShareAudioDecisionAction,
  ): Promise<void> {
    setDecidingId(suggestion.id);
    setFeedback(null);
    setCreatedVersionId(null);
    const label = (labelDrafts[suggestion.id] ?? '').trim();
    const rejectionNote = (rejectionNotes[suggestion.id] ?? '').trim();

    try {
      const response = await fetch(
        `${base}/audio-suggestions/${encodeURIComponent(suggestion.id)}/decide`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            action,
            ...(action !== 'reject' && action !== 'reopen' && label ? { label } : {}),
            ...(action === 'reject' && rejectionNote ? { rejectionNote } : {}),
          }),
        },
      );
      if (!response.ok) throw new ServerRefusedError();
      const data = (await response.json()) as {
        suggestion: AdShareAudioSuggestionView;
        video?: AdStudioVersionedVideoView;
      };

      const preservedAudioSrc =
        data.suggestion.audioSrc ??
        suggestion.audioSrc ??
        suggestionMediaFallback(orgId, projectId, briefId, suggestion.id);

      const updatedSuggestion: AdShareAudioSuggestionView = {
        ...data.suggestion,
        audioSrc: preservedAudioSrc,
      };
      commitSuggestions(
        suggestions.map((item) => (item.id === suggestion.id ? updatedSuggestion : item)),
      );

      if (data.video) {
        const returnedVideo = data.video;
        const makeActive = action === 'approve_active' || returnedVideo.chosen === true;
        const exists = videos.some((video) => video.id === returnedVideo.id);
        const mapped = videos.map((video) => {
          if (video.id === returnedVideo.id) {
            return { ...video, ...returnedVideo, chosen: makeActive };
          }
          return makeActive ? { ...video, chosen: false } : video;
        });
        const nextVideos = exists
          ? mapped
          : [{ ...returnedVideo, chosen: makeActive }, ...mapped];
        commitVideos(nextVideos);
        setCreatedVersionId(returnedVideo.id);
        if (makeActive) {
          onPreviewVideo(null);
        }
      }

      if (action === 'reopen') {
        setActiveTab('pending');
      }

      setFeedback({ tone: 'ok', text: t('actionSuccess') });
      router.refresh();
    } catch (error) {
      setFeedback({ tone: 'error', text: t(failureMessageKey(error)) });
    } finally {
      setDecidingId(null);
    }
  }

  const displayedSuggestions = activeTab === 'pending' ? pendingSuggestions : rejectedSuggestions;
  const previewingVersionInfo =
    previewVideoId && previewVideoId !== activeVideoId ? versionLookup.get(previewVideoId) ?? null : null;

  return (
    <section
      id={id}
      className="flex min-w-0 flex-col gap-5 rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5"
      aria-labelledby="video-versions-heading"
      data-testid="video-versions-panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pp-primary-fixed text-pp-primary">
            <Film className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 id="video-versions-heading" className="font-pp-display text-base font-bold text-foreground">
              {t('heading')}
            </h3>
            <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
          </div>
        </div>
        {pendingSuggestions.length > 0 ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-3 py-1 text-xs font-semibold text-warning"
            data-testid="video-versions-pending-pill"
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            {t('pendingBannerCount', { count: pendingSuggestions.length })}
          </span>
        ) : null}
      </div>

      {previewingVersionInfo ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs"
          data-testid="video-versions-preview-banner"
        >
          <span className="font-medium text-primary">
            {t('previewingLabel')}{' '}
            <span className="font-bold">
              {t('versionBadge', { version: previewingVersionInfo.version })}
              {previewingVersionInfo.label ? ` · ${previewingVersionInfo.label}` : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onPreviewVideo(null)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-primary/30 bg-background px-3 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            {t('cancelBtn')}
          </button>
        </div>
      ) : null}

      {sortedVersions.length > 0 ? (
        <ul className="flex flex-col gap-2" data-testid="video-versions-list">
          {sortedVersions.map((video, index) => {
            const displayVersion = video.version ?? sortedVersions.length - index;
            const isActive = video.id === activeVideoId;
            const isPreviewing = previewVideoId === video.id;
            const isRenaming = renamingId === video.id;
            const isAssembling = video.status === 'assembling';
            const whenIso = video.assembledOn ?? video.requestedOn;
            const formattedDate = formatWhen(whenIso);
            const seconds = Math.round(video.durationSeconds * 10) / 10;

            return (
              <li
                key={video.id}
                data-testid={`video-version-row-${video.id}`}
                className={cn(
                  'flex flex-col gap-2.5 rounded-2xl border p-3 transition-colors',
                  isActive
                    ? 'border-primary/40 bg-primary/5'
                    : isPreviewing
                      ? 'border-primary/25 bg-muted/40'
                      : 'border-border bg-background/60',
                )}
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 w-full flex-col gap-1 sm:w-auto sm:flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground">
                        {t('versionBadge', { version: displayVersion })}
                      </span>
                      {video.label ? (
                        <span className="truncate text-sm font-semibold text-foreground" dir="auto">
                          {video.label}
                        </span>
                      ) : null}
                      {isActive ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-semibold text-success"
                          data-testid={`video-version-active-badge-${video.id}`}
                        >
                          <Check className="h-3 w-3" aria-hidden="true" />
                          {t('activeBadge')}
                        </span>
                      ) : null}
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {video.source === 'audio_suggestion'
                          ? t('sourceAudioSuggestion')
                          : t('sourceAssembled')}
                      </span>
                      {isAssembling ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          {tStudio('video.assembling')}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {tStudio('secondsShort', { seconds })}
                      </span>
                      {formattedDate ? <span>· {formattedDate}</span> : null}
                    </div>
                  </div>

                  {!isAssembling ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPreviewVideo(video.id)}
                        data-testid={`video-version-preview-${video.id}`}
                        className={cn(
                          'inline-flex min-h-9 items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                          isPreviewing
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-foreground hover:bg-muted',
                        )}
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        {tStudio('video.show')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(video.id);
                          setRenameDraft(video.label ?? '');
                        }}
                        data-testid={`video-version-rename-${video.id}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        {t('renameBtn')}
                      </button>
                      {!isActive ? (
                        <button
                          type="button"
                          disabled={activatingId === video.id}
                          onClick={() => void handleSetActive(video.id)}
                          data-testid={`video-version-activate-${video.id}`}
                          className="inline-flex min-h-9 items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          {activatingId === video.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          )}
                          {activatingId === video.id ? t('settingActive') : t('setActiveBtn')}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {isRenaming ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleSaveRename(video.id);
                    }}
                    className="flex flex-col gap-2 border-t border-border/60 pt-2 sm:flex-row sm:items-center"
                    data-testid={`video-version-rename-form-${video.id}`}
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      placeholder={t('renamePlaceholder')}
                      aria-label={t('renameBtn')}
                      maxLength={AD_SHARE_AUDIO_LABEL_MAX}
                      dir="auto"
                      className="min-h-10 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-base sm:text-sm"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={savingRenameId === video.id}
                        className="inline-flex min-h-9 items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        {savingRenameId === video.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        )}
                        {t('saveLabelBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(null);
                          setRenameDraft('');
                        }}
                        className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-xs font-medium hover:bg-muted"
                      >
                        {t('cancelBtn')}
                      </button>
                    </div>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Mic className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('suggestionsTab')}
          </h4>
          <div
            className="inline-flex rounded-full border border-border bg-muted/40 p-1"
            role="tablist"
            aria-label={t('suggestionsTab')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pending'}
              onClick={() => setActiveTab('pending')}
              data-testid="audio-suggestions-tab-pending"
              className={cn(
                'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors',
                activeTab === 'pending'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{t('pendingTab')}</span>
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-primary">
                {pendingSuggestions.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rejected'}
              onClick={() => setActiveTab('rejected')}
              data-testid="audio-suggestions-tab-rejected"
              className={cn(
                'inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors',
                activeTab === 'rejected'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Archive className="h-3 w-3" aria-hidden="true" />
              <span>{t('rejectedArchiveTab')}</span>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground">
                {rejectedSuggestions.length}
              </span>
            </button>
          </div>
        </div>

        {displayedSuggestions.length === 0 ? (
          <p
            className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-5 text-center text-xs text-muted-foreground"
            data-testid="audio-suggestions-empty"
          >
            {activeTab === 'pending' ? t('noPending') : t('noRejected')}
          </p>
        ) : (
          <ul className="flex flex-col gap-3" data-testid="audio-suggestions-list">
            {displayedSuggestions.map((suggestion) => {
              const audioSrc =
                suggestion.audioSrc ||
                suggestionMediaFallback(orgId, projectId, briefId, suggestion.id);
              const baseMeta = versionLookup.get(suggestion.baseVideoId);
              const baseVersionLabel = baseMeta
                ? t('versionBadge', { version: baseMeta.version })
                : suggestion.baseVideoId.slice(0, 8);
              const isDeciding = decidingId === suggestion.id;
              const trimEnd =
                suggestion.edits.trimEndSec ?? Math.round(suggestion.durationSeconds * 10) / 10;
              const hasTrim =
                suggestion.edits.trimStartSec > 0 || suggestion.edits.trimEndSec !== null;
              const speedRate = Math.round((suggestion.edits.playbackRate ?? 1) * 100) / 100;
              const hasSpeedFit = suggestion.edits.fitToVideo || speedRate !== 1;
              const suggestionDate = formatWhen(suggestion.createdOn);

              return (
                <li
                  key={suggestion.id}
                  data-testid={`audio-suggestion-card-${suggestion.id}`}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-background/80 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-sm font-semibold text-foreground" dir="auto">
                        {t('suggestedBy', {
                          author: suggestion.authorName || tPublic('defaultClientAuthor'),
                        })}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {baseMeta?.status === 'ready' ? (
                          <button
                            type="button"
                            onClick={() => onPreviewVideo(suggestion.baseVideoId)}
                            data-testid={`audio-suggestion-base-${suggestion.id}`}
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            {t('baseVersionRef', { version: baseVersionLabel })}
                          </button>
                        ) : (
                          <span>{t('baseVersionRef', { version: baseVersionLabel })}</span>
                        )}
                        <span className="tabular-nums">
                          · {tStudio('secondsShort', { seconds: Math.round(suggestion.durationSeconds * 10) / 10 })}
                        </span>
                        {suggestionDate ? <span>· {suggestionDate}</span> : null}
                      </div>
                    </div>
                    {suggestion.resultingVideoId && versionLookup.has(suggestion.resultingVideoId) ? (
                      <button
                        type="button"
                        onClick={() => onPreviewVideo(suggestion.resultingVideoId)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-3 text-xs font-semibold text-primary hover:bg-primary/10"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        {t('resultingVersionLink')}
                      </button>
                    ) : null}
                  </div>

                  {suggestion.note ? (
                    <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs text-foreground" dir="auto">
                      {suggestion.note}
                    </p>
                  ) : null}

                  <audio
                    controls
                    preload="metadata"
                    src={audioSrc}
                    className="w-full"
                    data-testid={`audio-suggestion-player-${suggestion.id}`}
                  />

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-medium text-muted-foreground">{t('editsSummary')}</span>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                      {suggestion.edits.mixMode === 'replace'
                        ? t('mixReplaceLabel')
                        : t('mixBlendLabel')}
                    </span>
                    {hasTrim ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 tabular-nums text-foreground">
                        {t('trimBadge', {
                          start: suggestion.edits.trimStartSec,
                          end: trimEnd,
                        })}
                      </span>
                    ) : null}
                    {suggestion.edits.offsetSec > 0 ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 tabular-nums text-foreground">
                        {t('offsetBadge', { seconds: suggestion.edits.offsetSec })}
                      </span>
                    ) : null}
                    {hasSpeedFit ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 tabular-nums text-foreground">
                        {t('speedFitBadge', { rate: speedRate })}
                      </span>
                    ) : null}
                  </div>

                  {suggestion.status === 'rejected' && suggestion.rejectionNote ? (
                    <p
                      className="rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-1.5 text-xs text-destructive"
                      dir="auto"
                    >
                      {suggestion.rejectionNote}
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-2 border-t border-border/60 pt-2.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={labelDrafts[suggestion.id] ?? ''}
                        onChange={(event) =>
                          setLabelDrafts((current) => ({
                            ...current,
                            [suggestion.id]: event.target.value,
                          }))
                        }
                        placeholder={t('renamePlaceholder')}
                        aria-label={t('renamePlaceholder')}
                        maxLength={AD_SHARE_AUDIO_LABEL_MAX}
                        dir="auto"
                        disabled={isDeciding}
                        data-testid={`audio-suggestion-label-${suggestion.id}`}
                        className="min-h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-base sm:text-sm"
                      />
                      {suggestion.status === 'pending' ? (
                        <input
                          type="text"
                          value={rejectionNotes[suggestion.id] ?? ''}
                          onChange={(event) =>
                            setRejectionNotes((current) => ({
                              ...current,
                              [suggestion.id]: event.target.value,
                            }))
                          }
                          placeholder={t('rejectionNotePlaceholder')}
                          aria-label={t('rejectionNotePlaceholder')}
                          maxLength={AD_SHARE_AUDIO_REJECTION_NOTE_MAX}
                          dir="auto"
                          disabled={isDeciding}
                          data-testid={`audio-suggestion-rejection-note-${suggestion.id}`}
                          className="min-h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-base sm:text-sm"
                        />
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {suggestion.status === 'rejected' ? (
                        <button
                          type="button"
                          disabled={isDeciding}
                          onClick={() => void handleDecide(suggestion, 'reopen')}
                          data-testid={`audio-suggestion-reopen-${suggestion.id}`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('reopenBtn')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={isDeciding}
                        onClick={() => void handleDecide(suggestion, 'approve_active')}
                        data-testid={`audio-suggestion-approve-${suggestion.id}`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                      >
                        {isDeciding ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {isDeciding ? t('decidingState') : t('approveActiveBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={isDeciding}
                        onClick={() => void handleDecide(suggestion, 'create_version')}
                        data-testid={`audio-suggestion-create-version-${suggestion.id}`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('createVersionBtn')}
                      </button>
                      {suggestion.status === 'pending' ? (
                        <button
                          type="button"
                          disabled={isDeciding}
                          onClick={() => void handleDecide(suggestion, 'reject')}
                          data-testid={`audio-suggestion-reject-${suggestion.id}`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-destructive/30 px-3.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('rejectKeepBtn')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {feedback ? (
        <div
          role="status"
          data-testid="video-versions-feedback"
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs font-medium',
            feedback.tone === 'ok'
              ? 'bg-success/10 text-success'
              : 'bg-destructive/10 text-destructive',
          )}
        >
          <span>{feedback.text}</span>
          {createdVersionId && feedback.tone === 'ok' ? (
            <button
              type="button"
              onClick={() => onPreviewVideo(createdVersionId)}
              data-testid="video-versions-open-created"
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              {t('resultingVersionLink')}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
