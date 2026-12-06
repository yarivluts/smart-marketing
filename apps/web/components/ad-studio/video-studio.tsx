'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Info,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Save,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  AD_STUDIO_CLIP_TIMEOUT_MS,
  AD_STUDIO_MAX_TOTAL_SECONDS,
  AD_STUDIO_VIDEO_INSTRUCTIONS_MAX,
  assemblyPlan,
  isClipSlow,
  isDefaultVideoSettings,
  narrationPresenter,
  normalizeVideoSettings,
  renderAllCost,
  sceneFingerprint,
  sceneVideoStates,
  summarizeVideoProgress,
  videoSettingsIssue,
  voiceDescription,
  type AdShareAudioSuggestionView,
  type AdStudioAdCopy,
  type AdStudioDemoAccessView,
  type AdStudioDemoRecordingView,
  type AdStudioGalleryItemView,
  type AdStudioGallerySourceRef,
  type AdStudioNarrationMode,
  type AdStudioVoice,
  type AdStudioVideoSettings,
  type AdStudioFormat,
  type AdStudioScene,
  type AdStudioSceneVideoState,
  type AdStudioSiteScrollPageView,
} from '@growthos/shared';
import { MediaGalleryPanel } from './media-gallery-panel';
import { DemoAccessPanel } from './demo-access-panel';
import { SiteScrollPanel } from './site-scroll-panel';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import {
  buildSceneTimeline,
  currentAssembledVideo,
  formatElapsed,
  type AdStudioClipView,
  type AdStudioVideoView,
} from '@/lib/ad-studio/view';
import {
  useAdStudioErrorMessage,
  useAdStudioFailureReason,
  type AdStudioApiError,
} from './use-ad-studio-error';
import { ClipQaNote } from './clip-qa-note';
import { MobileAccordionItem } from './mobile-accordion';
import { AdCopyCard } from './ad-copy-card';
import { NarrationEditor } from './narration-editor';
import { VoicePicker } from './voice-picker';
import { NarrationModePicker } from './narration-mode-picker';
import { AdvancedVideoSettings } from './advanced-video-settings';
import { useLocalDateTime } from './use-local-date-time';

const MEDIUM = { dateStyle: 'medium', timeStyle: 'short' } as const;
import { withFirstFrame } from './media-src';
import { startStatusPolling } from './status-polling';
import { useUnsavedChangesGuard } from './use-editor-draft';
import { VideoVersionsPanel, type AdStudioVersionedVideoView } from './video-versions-panel';

export interface VideoStudioProps {
  orgId: string;
  projectId: string;
  briefId: string;
  /** The saved script - clips are made from what is saved, not from unsaved edits. */
  scenes: AdStudioScene[];
  format: AdStudioFormat;
  language: string;
  /** The ad copy that runs next to the video (KAN-278). */
  videoCopy?: AdStudioAdCopy | null;
  /** The name over the ad in the preview. */
  advertiser?: string;
  /** A text model is configured, so the AI can write the copy. */
  textAvailable?: boolean;
  /** The landing page, shown as its domain in the ad previews. */
  linkUrl?: string | null;
  /** The narrator voice of every scene; null lets the video model choose. */
  voice?: AdStudioVoice | null;
  /** The advanced video settings; null means the defaults. */
  videoSettings?: AdStudioVideoSettings | null;
  /** Who narrates the video as chosen; null is automatic. */
  narrationMode?: AdStudioNarrationMode | null;
  /** The mode the script follows now. */
  effectiveNarrationMode?: AdStudioNarrationMode;
  initialClips: AdStudioClipView[];
  initialVideos: AdStudioVideoView[];
  /** Client audio suggestions submitted on share links for this brief. */
  initialAudioSuggestions?: AdShareAudioSuggestionView[];
  /** False when no video model is configured for the deployment. */
  videoAvailable: boolean;
  /** Seconds of video the project may still generate today. */
  videoSecondsLeft: number;
  /** Scanned website pages ready to render or weave into scrolling clips. */
  initialSitePages?: AdStudioSiteScrollPageView[];
  /** Optional trial-site scanner config so scanned pages can be added directly here. */
  demoConfig?: {
    access: AdStudioDemoAccessView | null;
    canEdit: boolean;
    recordings: AdStudioDemoRecordingView[];
    recordingAvailable: boolean;
    vaultAvailable?: boolean;
  };
}

const POLL_MS = 4000;
const POLL_TIMEOUT_MS = 45_000;
const EMPTY_SUGGESTIONS: AdShareAudioSuggestionView[] = [];

const STATE_TONE: Record<AdStudioSceneVideoState, string> = {
  none: 'bg-muted-foreground/25',
  generating: 'bg-primary animate-pulse',
  ready: 'bg-success',
  out_of_date: 'bg-warning',
  failed: 'bg-destructive',
};

const STATE_BADGE: Record<AdStudioSceneVideoState, string> = {
  none: 'bg-muted text-muted-foreground',
  generating: 'bg-primary/10 text-primary',
  ready: 'bg-success/10 text-success',
  out_of_date: 'bg-warning/15 text-warning',
  failed: 'bg-destructive/10 text-destructive',
};

type Listing = { clips?: AdStudioClipView[]; videos?: AdStudioVideoView[] };

/**
 * The video stage of one ad (KAN-231): a clip per scene rendered by Gemini Omni, conversational
 * edits of a finished clip, the version history, and assembly of the current clips into the
 * finished video. Generation runs on Google's side; while anything is generating this polls the
 * status route, which also moves each clip along. Clips are made from the saved script, so a
 * scene edited after its clip was made shows as out of date.
 */
export function VideoStudio({
  orgId,
  projectId,
  briefId,
  scenes: sceneProp,
  format,
  language,
  initialClips,
  initialVideos,
  initialAudioSuggestions = EMPTY_SUGGESTIONS,
  videoAvailable,
  videoSecondsLeft,
  videoCopy = null,
  advertiser = '',
  textAvailable = false,
  linkUrl = null,
  voice = null,
  videoSettings = null,
  narrationMode = null,
  effectiveNarrationMode = 'voiceover',
  initialSitePages = [],
  demoConfig,
}: VideoStudioProps): React.ReactElement {
  const t = useTranslations('AdStudio');
  const locale = useLocale();
  // The script as saved: a narration edit here comes back vocalized before the page refreshes.
  const [scenes, setScenes] = React.useState(sceneProp);
  React.useEffect(() => setScenes(sceneProp), [sceneProp]);
  const formatWhen = useLocalDateTime(MEDIUM);
  const router = useRouter();
  const errorMessage = useAdStudioErrorMessage();
  const failure = useAdStudioFailureReason();
  const [clips, setClips] = React.useState(initialClips);
  const [videos, setVideos] = React.useState(initialVideos as AdStudioVersionedVideoView[]);
  const [audioSuggestions, setAudioSuggestions] = React.useState(initialAudioSuggestions);
  const [previewVideoId, setPreviewVideoId] = React.useState(null as string | null);
  const [pending, setPending] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [instructions, setInstructions] = React.useState<Record<string, string>>({});
  const [shown, setShown] = React.useState<Record<string, string>>({});
  const [galleryPicker, setGalleryPicker] = React.useState<{ sceneId: string; kind: 'video' | 'image' } | null>(null);
  const [mediaSourcesOpen, setMediaSourcesOpen] = React.useState(false);
  const [galleryRefresh, setGalleryRefresh] = React.useState(0);
  const sceneFileInputs = React.useRef<Record<string, HTMLInputElement | null>>({});
  const sceneScrollInputs = React.useRef<Record<string, HTMLInputElement | null>>({});
  // The clock starts in the browser: an elapsed time rendered on the server never matches the one the
  // browser renders a second later, and React rejects the page (hydration error #418).
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => setNow(new Date()), []);
  const base = `/api/orgs/${orgId}/projects/${projectId}/ad-studio/briefs/${briefId}`;

  React.useEffect(() => setClips(initialClips), [initialClips]);
  React.useEffect(() => setVideos(initialVideos), [initialVideos]);
  React.useEffect(() => setAudioSuggestions(initialAudioSuggestions), [initialAudioSuggestions]);

  const [voiceChoice, setVoiceChoice] = React.useState(voice);
  React.useEffect(() => setVoiceChoice(voice), [voice]);
  const [settingsChoice, setSettingsChoice] = React.useState(videoSettings);
  React.useEffect(() => setSettingsChoice(videoSettings), [videoSettings]);
  const savedInstructions = normalizeVideoSettings(settingsChoice).instructions ?? '';
  const [draftInstructions, setDraftInstructions] = React.useState(savedInstructions);
  const lastSavedInstructions = React.useRef(savedInstructions);
  React.useEffect(() => {
    if (savedInstructions !== lastSavedInstructions.current) {
      if (draftInstructions.replace(/\s+/g, ' ').trim() === lastSavedInstructions.current) {
        setDraftInstructions(savedInstructions);
      }
      lastSavedInstructions.current = savedInstructions;
    }
  }, [savedInstructions, draftInstructions]);
  const instructionsInputId = React.useId();
  const normalizedDraft = draftInstructions.replace(/\s+/g, ' ').trim();
  const instructionsDirty = normalizedDraft !== savedInstructions;
  const instructionsTooLong = videoSettingsIssue({ instructions: draftInstructions }) !== null;
  useUnsavedChangesGuard(instructionsDirty, t('editing.leaveUnsaved'));

  const context = { format, language, voice: voiceDescription(voiceChoice), settings: settingsChoice };
  const states = sceneVideoStates(scenes, clips, context);
  const progress = summarizeVideoProgress(states, scenes);
  const cost = renderAllCost(states, scenes);
  const prospectiveSettings = normalizeVideoSettings({
    ...normalizeVideoSettings(settingsChoice),
    instructions: normalizedDraft,
  });
  const prospectiveContext = {
    format,
    language,
    voice: voiceDescription(voiceChoice),
    settings: isDefaultVideoSettings(prospectiveSettings) ? null : prospectiveSettings,
  };
  const prospectiveStates = sceneVideoStates(scenes, clips, prospectiveContext);
  const prospectiveCost = renderAllCost(prospectiveStates, scenes);
  const plan = assemblyPlan(scenes, clips, context);
  const { latest: finalVideo, current: finalCurrent } = currentAssembledVideo(
    videos,
    plan?.map((entry) => entry.clip.id) ?? null,
  );
  const chosenReadyVideo =
    videos.find((video) => video.status === 'ready' && video.chosen === true) ?? null;
  const activeFinalVideo = chosenReadyVideo ?? finalVideo;
  const displayedVideo =
    (previewVideoId ? videos.find((video) => video.id === previewVideoId && video.status === 'ready') : null) ??
    activeFinalVideo;
  const isPreviewingNonActive = Boolean(
    displayedVideo && activeFinalVideo && displayedVideo.id !== activeFinalVideo.id,
  );
  const pendingAudioCount = audioSuggestions.filter((item) => item.status === 'pending').length;
  const newestVideo = videos[0] ?? null;
  const generating = clips.some((clip) => clip.status === 'generating');
  // A scene's current clip waiting for its AI check keeps the page polling too: the status route runs the check.
  const awaitingCheck = states.some(
    (state) => state.usable?.status === 'ready' && !state.usable.qa,
  );
  const assembling = pending === 'assemble' || newestVideo?.status === 'assembling';
  // Scenes whose clip in the video failed the AI check: assembling asks first instead of shipping them silently.
  const flaggedScenes = states.flatMap((state, index) => (state.usable?.qa?.status === 'issues' ? [index + 1] : []));
  const flaggedScenesText = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(flaggedScenes.map(String));
  const [confirmAssemble, setConfirmAssemble] = React.useState(false);

  const apply = React.useCallback((listing: Listing) => {
    if (listing.clips) setClips(listing.clips);
    if (listing.videos) setVideos(listing.videos);
  }, []);

  const refreshStatus = React.useCallback(async () => {
    try {
      // A status call that hangs is given up on, so it never holds the next poll back.
      const response = await fetch(`${base}/render-status`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(POLL_TIMEOUT_MS),
      });
      if (response.ok) apply((await response.json()) as Listing);
    } catch {
      // The next poll tries again.
    }
  }, [apply, base]);

  // Poll while anything is generating, waits for its check, or the final video is being joined; the
  // status route advances each clip and gives up on work that died with its request.
  const finalAssembling = newestVideo?.status === 'assembling';
  const shouldPoll = generating || (awaitingCheck && videoAvailable) || finalAssembling;
  React.useEffect(() => {
    if (!shouldPoll) return;
    return startStatusPolling(refreshStatus, POLL_MS, () => setNow(new Date()));
  }, [shouldPoll, refreshStatus]);

  // When the last clip finishes, refresh the server parts of the page (pipeline stage, usage).
  const wasGenerating = React.useRef(generating);
  React.useEffect(() => {
    if (wasGenerating.current && !generating) {
      setMessage((current) => (current?.tone === 'ok' ? null : current));
      router.refresh();
    }
    wasGenerating.current = generating;
  }, [generating, router]);

  async function act(
    key: string,
    path: string,
    body?: unknown,
    successText?: string,
  ): Promise<boolean> {
    setPending(key);
    setMessage(null);
    try {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        ...(body === undefined
          ? {}
          : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      const result = (await response.json().catch(() => ({}))) as AdStudioApiError & Listing;
      apply(result);
      if (!response.ok) {
        setMessage({ tone: 'error', text: errorMessage(result) });
        await refreshStatus();
      } else if (successText) {
        setMessage({ tone: 'ok', text: successText });
      }
      setNow(new Date());
      router.refresh();
      return response.ok;
    } catch {
      setMessage({ tone: 'error', text: t('errorGeneric') });
      return false;
    } finally {
      setPending(null);
    }
  }

  async function submitSceneCustomMedia(
    sceneId: string,
    kind: 'video' | 'image',
    payload: { file?: File; source?: AdStudioGallerySourceRef; alsoSaveToGallery?: boolean },
  ): Promise<void> {
    const key = `custom-${kind}:${sceneId}`;
    setPending(key);
    setMessage(null);
    try {
      const endpoint = kind === 'video' ? `/scenes/${sceneId}/upload-clip` : `/scenes/${sceneId}/attach-image`;
      let init: RequestInit;
      if (payload.file) {
        const form = new FormData();
        form.set('file', payload.file);
        if (payload.alsoSaveToGallery !== false) form.set('alsoSaveToGallery', 'true');
        if (kind === 'image') form.set('use', 'screen');
        init = { method: 'POST', body: form };
      } else {
        init = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: payload.source,
            ...(kind === 'image' ? { use: 'screen' } : {}),
          }),
        };
      }
      const response = await fetch(`${base}${endpoint}`, init);
      const result = (await response.json().catch(() => ({}))) as AdStudioApiError & Listing & { scenes?: AdStudioScene[] };
      apply(result);
      if (result.scenes) setScenes(result.scenes);
      if (!response.ok) {
        setMessage({ tone: 'error', text: errorMessage(result) });
        return;
      }
      setGalleryPicker(null);
      setGalleryRefresh((n) => n + 1);
      setMessage({
        tone: 'ok',
        text: kind === 'video' ? t('video.customClipReady') : t('video.imageAttached'),
      });
      router.refresh();
    } catch {
      setMessage({ tone: 'error', text: t('errorGeneric') });
    } finally {
      setPending(null);
    }
  }

  async function submitSceneScrollClip(
    sceneId: string,
    payload: { sitePageId?: string; file?: File; alsoSaveToGallery?: boolean },
  ): Promise<void> {
    const key = `scroll-clip:${sceneId}`;
    setPending(key);
    setMessage(null);
    try {
      let init: RequestInit;
      if (payload.file) {
        const form = new FormData();
        form.set('file', payload.file);
        if (payload.alsoSaveToGallery !== false) form.set('alsoSaveToGallery', 'true');
        init = { method: 'POST', body: form };
      } else {
        init = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sitePageId: payload.sitePageId }),
        };
      }
      const response = await fetch(`${base}/scenes/${sceneId}/scroll-clip`, init);
      const result = (await response.json().catch(() => ({}))) as AdStudioApiError & Listing;
      apply(result);
      if (!response.ok) {
        setMessage({ tone: 'error', text: errorMessage(result) });
        return;
      }
      setGalleryRefresh((n) => n + 1);
      setMessage({ tone: 'ok', text: t('video.scrollClipReady') });
      router.refresh();
    } catch {
      setMessage({ tone: 'error', text: t('errorGeneric') });
    } finally {
      setPending(null);
    }
  }

  async function persistInstructions(): Promise<boolean> {
    const response = await fetch(`${base}/video-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: { instructions: draftInstructions } }),
    });
    const result = (await response.json().catch(() => ({}))) as AdStudioApiError & {
      brief?: { videoSettings?: AdStudioVideoSettings | null };
    };
    if (!response.ok) {
      setMessage({ tone: 'error', text: errorMessage(result) });
      return false;
    }
    const savedSettings = result.brief?.videoSettings ?? null;
    const nextSaved = normalizeVideoSettings(savedSettings).instructions ?? '';
    lastSavedInstructions.current = nextSaved;
    setSettingsChoice(savedSettings);
    setDraftInstructions(nextSaved);
    return true;
  }

  async function handleInstructionsSaveOnly(): Promise<void> {
    setPending('instructions-save');
    setMessage(null);
    try {
      if (await persistInstructions()) {
        setMessage({ tone: 'ok', text: t('video.instructionsSaved') });
        setNow(new Date());
        router.refresh();
      }
    } catch {
      setMessage({ tone: 'error', text: t('errorGeneric') });
    } finally {
      setPending(null);
    }
  }

  async function handleRenderAll(source: 'all' | 'instructions-run'): Promise<void> {
    const willSave = instructionsDirty;
    const runSeconds = willSave ? prospectiveCost.seconds : cost.seconds;
    setPending(source);
    setMessage(null);
    try {
      if (willSave) {
        const savedOk = await persistInstructions();
        if (!savedOk) return;
      }
      if (runSeconds === 0) {
        setMessage({ tone: 'ok', text: t('video.instructionsSaved') });
        setNow(new Date());
        router.refresh();
        return;
      }
      const response = await fetch(`${base}/render-all`, { method: 'POST' });
      const result = (await response.json().catch(() => ({}))) as AdStudioApiError & Listing;
      apply(result);
      if (!response.ok) {
        setMessage({ tone: 'error', text: errorMessage(result) });
        await refreshStatus();
      } else {
        setMessage({ tone: 'ok', text: t('video.started') });
      }
      setNow(new Date());
      router.refresh();
    } catch {
      setMessage({ tone: 'error', text: t('errorGeneric') });
    } finally {
      setPending(null);
    }
  }

  async function handleSceneRender(sceneId: string): Promise<void> {
    if (instructionsDirty) {
      setPending(`render:${sceneId}`);
      setMessage(null);
      try {
        if (!(await persistInstructions())) return;
      } catch {
        setMessage({ tone: 'error', text: t('errorGeneric') });
        return;
      } finally {
        setPending(null);
      }
    }
    await act(`render:${sceneId}`, `/scenes/${sceneId}/render`, undefined, t('video.started'));
  }

  if (scenes.length === 0) {
    return (
      <section
        className="flex flex-col gap-3 rounded-3xl border border-pp-outline-variant/40 bg-card p-5 shadow-pp-candy"
        aria-labelledby="ad-studio-video-heading"
        data-testid="ad-studio-video"
      >
        <h2 id="ad-studio-video-heading" className="font-pp-display text-lg font-bold">
          {t('video.title')}
        </h2>
        <p className="rounded-2xl border border-dashed border-pp-outline-variant/60 bg-pp-surface-container-low/60 px-4 py-6 text-center text-sm text-muted-foreground">
          {t('video.saveScriptFirst')}
        </p>
      </section>
    );
  }

  const segments = buildSceneTimeline(scenes);
  const effectiveCost = prospectiveCost;
  const overLimit = effectiveCost.seconds > videoSecondsLeft;
  const prospectiveOverLimit = prospectiveCost.seconds > videoSecondsLeft;
  const canConfirmInstructions =
    pending === null &&
    !instructionsTooLong &&
    ((instructionsDirty && prospectiveCost.seconds === 0) ||
      (prospectiveCost.seconds > 0 &&
        (instructionsDirty || savedInstructions.length > 0) &&
        videoAvailable &&
        !generating &&
        !prospectiveOverLimit));
  const canSaveInstructionsOnly =
    pending === null && !instructionsTooLong && instructionsDirty && prospectiveCost.seconds > 0;
  const frameClass =
    format === 'vertical' ? 'aspect-[9/16] w-44' : 'aspect-video w-full max-w-sm md:w-80';
  const clipUrl = (clipId: string) => `${base}/clips/${clipId}/media`;

  return (
    <section
      className="flex flex-col gap-5"
      aria-labelledby="ad-studio-video-heading"
      data-testid="ad-studio-video"
    >
      <div className="flex flex-col gap-4 rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-pp-primary-fixed text-pp-primary">
            <Clapperboard className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="ad-studio-video-heading" className="font-pp-display text-lg font-bold sm:text-xl">
              {t('video.title')}
            </h2>
            <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">{t('video.description')}</p>
          </div>
        </div>
        <div className="flex flex-col items-stretch gap-1.5 sm:max-w-xs sm:items-end sm:text-end">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <AdvancedVideoSettings
              base={base}
              settings={settingsChoice}
              disabled={pending !== null || generating}
              onSaved={(saved) => {
                setSettingsChoice(saved);
                router.refresh();
              }}
            />
            <button
              type="button"
              onClick={() => void handleRenderAll('all')}
              disabled={!videoAvailable || pending !== null || effectiveCost.seconds === 0 || overLimit || instructionsTooLong}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {pending === 'all' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Clapperboard className="h-4 w-4" aria-hidden="true" />
              )}
              {effectiveCost.seconds > 0
                ? t('video.renderAll', { seconds: effectiveCost.seconds })
                : t('video.renderAllIdle')}
            </button>
          </div>
          <span
            className={cn('text-xs', overLimit ? 'text-destructive' : 'text-muted-foreground')}
            data-testid="ad-studio-render-all-cost"
          >
            {effectiveCost.seconds === 0
              ? t('video.renderAllNothing')
              : overLimit
                ? t('video.renderAllOverLimit', { seconds: effectiveCost.seconds, left: videoSecondsLeft })
                : t('video.renderAllCost', { seconds: effectiveCost.seconds, left: videoSecondsLeft })}
          </span>
        </div>
      </div>

      {!videoAvailable ? (
        <p
          className="flex items-center gap-2 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
          role="status"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          {t('video.notConfigured')}
        </p>
      ) : null}

      {pendingAudioCount > 0 ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3"
          role="status"
          data-testid="video-studio-pending-audio-banner"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-warning/20 text-warning">
              <Mic className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                {t('videoVersions.pendingBannerTitle')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('videoVersions.pendingBannerCount', { count: pendingAudioCount })}
              </p>
            </div>
          </div>
          <a
            href="#video-versions"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {t('videoVersions.pendingBannerCta')}
          </a>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_370px] lg:items-start">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          {videos.length > 0 || audioSuggestions.length > 0 ? (
            <VideoVersionsPanel
              id="video-versions"
              orgId={orgId}
              projectId={projectId}
              briefId={briefId}
              videos={videos}
              initialSuggestions={audioSuggestions}
              previewVideoId={previewVideoId}
              onPreviewVideo={setPreviewVideoId}
              onVideosChange={setVideos}
              onSuggestionsChange={setAudioSuggestions}
            />
          ) : null}
          <details className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-4 py-3.5 transition-colors hover:bg-pp-surface-container-low/60 sm:px-5 [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pp-primary-fixed text-pp-primary">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="font-pp-display text-sm font-bold text-foreground">
                    {t('video.voiceSectionTitle')}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {t('video.voiceSectionHint')}
                  </span>
                </span>
              </span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="flex flex-col gap-3 border-t border-border/50 p-4 sm:p-5">
              <NarrationModePicker
                base={base}
                mode={narrationMode}
                effective={effectiveNarrationMode}
                presenter={narrationPresenter(scenes)}
                disabled={pending !== null || generating}
                onSaved={(saved) => {
                  if (saved.scenes) setScenes(saved.scenes);
                  router.refresh();
                }}
              />
              <VoicePicker
                base={base}
                voice={voiceChoice}
                disabled={pending !== null || generating}
                onSaved={(saved) => {
                  setVoiceChoice(saved);
                  router.refresh();
                }}
              />
              <p className="flex items-start gap-2 rounded-2xl bg-pp-surface-container-low/80 px-3 py-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('video.textNote')}
              </p>
            </div>
          </details>

          <div className="flex flex-col gap-2.5 rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <span className="font-pp-display text-sm font-bold" data-testid="ad-studio-video-progress">
                {t('video.progress', { rendered: progress.rendered, total: progress.scenes })}
              </span>
              <span className="flex flex-wrap gap-3 text-muted-foreground">
                {(['ready', 'generating', 'out_of_date', 'failed', 'none'] as const).map((state) => (
                  <span key={state} className="inline-flex items-center gap-1">
                    <span
                      className={cn('h-2 w-2 rounded-full', STATE_TONE[state])}
                      aria-hidden="true"
                    />
                    {t(`video.legend.${state}`)}
                  </span>
                ))}
              </span>
            </div>
            <div
              className="flex h-6 w-full overflow-hidden rounded-xl bg-muted"
              dir="ltr"
              role="img"
              aria-label={t('video.rulerLabel')}
            >
              {segments.map((segment, index) => (
                <div
                  key={segment.id}
                  className={cn(
                    'flex h-full items-center justify-center border-e border-background text-[10px] font-semibold text-white',
                    STATE_TONE[states[index].state],
                  )}
                  style={{ width: `${Math.min(segment.widthPercent, 100)}%` }}
                  title={`${t('sceneLabel', { number: segment.position })} · ${t(`video.legend.${states[index].state}`)}`}
                >
                  {segment.widthPercent >= 6 ? segment.position : null}
                </div>
              ))}
            </div>
            <div
              className="flex justify-between text-[10px] text-muted-foreground tabular-nums"
              dir="ltr"
              aria-hidden="true"
            >
              {[0, 15, 30, 45, AD_STUDIO_MAX_TOTAL_SECONDS].map((mark) => (
                <span key={mark} dir="auto">
                  {t('secondsShort', { seconds: mark })}
                </span>
              ))}
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!canConfirmInstructions) return;
              void handleRenderAll('instructions-run');
            }}
            className="flex flex-col gap-2.5 rounded-3xl border border-pp-primary/30 bg-pp-primary-fixed/25 p-4 shadow-pp-candy sm:p-5"
            data-testid="ad-studio-video-instructions"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={instructionsInputId}
                className="inline-flex items-center gap-2 font-pp-display text-sm font-bold text-foreground"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                {t('video.instructionsLabel')}
              </label>
              {instructionsDirty ? (
                <span
                  className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-medium text-warning"
                  data-testid="ad-studio-video-instructions-status"
                >
                  {t('video.instructionsUnsavedBadge')}
                </span>
              ) : savedInstructions ? (
                <span
                  className="rounded-full bg-success/10 px-2.5 py-0.5 text-[11px] font-medium text-success"
                  data-testid="ad-studio-video-instructions-status"
                >
                  {t('video.instructionsSavedBadge')}
                </span>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <textarea
                id={instructionsInputId}
                value={draftInstructions}
                onChange={(event) => setDraftInstructions(event.target.value)}
                placeholder={t('video.instructionsPlaceholder')}
                maxLength={AD_STUDIO_VIDEO_INSTRUCTIONS_MAX}
                rows={2}
                dir="auto"
                data-testid="ad-studio-video-instructions-input"
                className="min-h-[3.5rem] min-w-0 flex-1 rounded-2xl border border-pp-outline-variant/60 bg-card px-3.5 py-2 text-sm text-foreground"
              />
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                {instructionsDirty && prospectiveCost.seconds > 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleInstructionsSaveOnly()}
                    disabled={!canSaveInstructionsOnly}
                    data-testid="ad-studio-video-instructions-save"
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-pp-outline-variant/60 bg-card px-4 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    {pending === 'instructions-save' ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="h-4 w-4" aria-hidden="true" />
                    )}
                    {pending === 'instructions-save'
                      ? t('video.instructionsSaving')
                      : t('video.instructionsSaveOnly')}
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={!canConfirmInstructions}
                  data-testid="ad-studio-video-instructions-run"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
                >
                  {pending === 'instructions-run' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  )}
                  {pending === 'instructions-run'
                    ? t('video.instructionsSaving')
                    : prospectiveCost.seconds > 0
                      ? t('video.instructionsConfirmRun', { seconds: prospectiveCost.seconds })
                      : t('video.instructionsConfirmSave')}
                </button>
              </div>
            </div>
            <p
              className={cn(
                'text-xs',
                prospectiveCost.seconds > 0 &&
                  (instructionsDirty || savedInstructions.length > 0) &&
                  !generating &&
                  prospectiveOverLimit
                  ? 'text-destructive'
                  : 'text-muted-foreground',
              )}
              data-testid="ad-studio-video-instructions-hint"
            >
              {generating
                ? t('video.instructionsHintBusy')
                : prospectiveCost.seconds === 0
                  ? t('video.instructionsHintUpToDate')
                  : !instructionsDirty && savedInstructions.length === 0
                    ? t('video.instructionsHintIdle')
                    : prospectiveOverLimit
                      ? t('video.instructionsHintOverLimit', {
                          seconds: prospectiveCost.seconds,
                          count: prospectiveCost.sceneIds.length,
                          left: videoSecondsLeft,
                        })
                      : t('video.instructionsHintCost', {
                          count: prospectiveCost.sceneIds.length,
                          seconds: prospectiveCost.seconds,
                          left: videoSecondsLeft,
                        })}
            </p>
          </form>

      <SiteScrollPanel
        orgId={orgId}
        projectId={projectId}
        briefId={briefId}
        linkUrl={linkUrl}
        initialPages={initialSitePages}
        scenes={scenes.map((scene) => ({ id: scene.id }))}
        demoAccess={demoConfig?.access ?? null}
        canEditDemoAccess={demoConfig?.canEdit ?? false}
        vaultAvailable={demoConfig?.vaultAvailable ?? demoConfig?.recordingAvailable ?? true}
        busy={pending !== null}
        onScanned={() => {
          setGalleryRefresh((n) => n + 1);
          router.refresh();
        }}
        onUseInScene={(sitePageId, sceneId) => submitSceneScrollClip(sceneId, { sitePageId })}
      />

      <details
        open={mediaSourcesOpen}
        onToggle={(event) => setMediaSourcesOpen(event.currentTarget.open)}
        className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy"
        data-testid="ad-studio-video-media-sources"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-4 py-3 text-sm font-semibold hover:bg-pp-surface-container-low/60 [&::-webkit-details-marker]:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 text-start">
              <p className="font-pp-display text-sm font-semibold">{t('video.mediaSourcesTitle')}</p>
              <p className="line-clamp-1 text-xs font-normal text-muted-foreground">{t('video.mediaSourcesHint')}</p>
            </div>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        {mediaSourcesOpen ? (
          <div className="flex flex-col gap-4 border-t border-border/50 p-4">
            <MediaGalleryPanel
              orgId={orgId}
              projectId={projectId}
              briefId={briefId}
              refreshKey={galleryRefresh}
              busy={pending !== null}
              onSelect={(item: AdStudioGalleryItemView) => {
                const targetScene = galleryPicker?.sceneId ?? scenes[0]?.id;
                if (!targetScene) return;
                void submitSceneCustomMedia(targetScene, item.kind, { source: item.sourceRef });
              }}
            />
            {demoConfig ? (
              <DemoAccessPanel
                orgId={orgId}
                projectId={projectId}
                access={demoConfig.access}
                canEdit={demoConfig.canEdit}
                recordings={demoConfig.recordings}
                recordingAvailable={demoConfig.recordingAvailable}
                onUseSegmentVideo={(recordingId, segmentId) => {
                  const targetScene = galleryPicker?.sceneId ?? scenes[0]?.id;
                  if (!targetScene) return;
                  return submitSceneCustomMedia(targetScene, 'video', {
                    source: { type: 'demo_segment', recordingId, segmentId },
                  });
                }}
                onUseSegmentImage={(recordingId, segmentId) => {
                  const targetScene = galleryPicker?.sceneId ?? scenes[0]?.id;
                  if (!targetScene) return;
                  return submitSceneCustomMedia(targetScene, 'image', {
                    source: { type: 'demo_segment', recordingId, segmentId },
                  });
                }}
              />
            ) : null}
          </div>
        ) : null}
      </details>

      <ol className="flex flex-col gap-3">
        {scenes.map((scene, index) => {
          const state = states[index];
          const history = clips
            .filter((clip) => clip.sceneId === scene.id)
            .sort((a, b) => b.version - a.version);
          const inFlight = history.find((clip) => clip.status === 'generating') ?? null;
          const readyClips = history.filter((clip) => clip.status === 'ready');
          const shownClip =
            readyClips.find((clip) => clip.id === shown[scene.id]) ??
            state.usable ??
            readyClips[0] ??
            null;
          const shownIsStale =
            shownClip !== null && shownClip.sceneFingerprint !== sceneFingerprint(scene, context);
          const instruction = instructions[scene.id] ?? '';
          const canRender =
            videoAvailable &&
            pending === null &&
            !inFlight &&
            !instructionsTooLong &&
            scene.durationSeconds <= videoSecondsLeft;
          const lastFailed = history[0]?.status === 'failed' ? history[0] : null;
          // A clip the AI check flagged is usable but not "Ready" - the badge must not say green next to a red finding.
          const checkFlagged = state.state === 'ready' && state.usable?.qa?.status === 'issues';
          const badgeClass = checkFlagged ? 'bg-warning/15 text-warning' : STATE_BADGE[state.state];
          const badgeText = checkFlagged ? t('video.legend.needsLook') : t(`video.legend.${state.state}`);
          return (
            <MobileAccordionItem
              key={scene.id}
              defaultOpen={index === 0}
              toggleLabel={t('sceneLabel', { number: index + 1 })}
              className="rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5"
              bodyClassName="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]"
              testId={`ad-studio-video-scene-${index + 1}`}
              summary={
                <>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {index + 1}
                  </span>
                  <span className="text-sm font-semibold">
                    {t('sceneLabel', { number: index + 1 })}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t('video.sceneSeconds', { seconds: scene.durationSeconds })}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      badgeClass,
                    )}
                  >
                    {badgeText}
                  </span>
                  {shownClip?.qa ? (
                    <span className="text-[11px] text-muted-foreground">
                      {t(`video.qa.short.${shownClip.qa.status}`)}
                    </span>
                  ) : null}
                </>
              }
            >
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 max-md:hidden">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {index + 1}
                  </span>
                  <span className="text-sm font-semibold">
                    {t('sceneLabel', { number: index + 1 })}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {t('video.sceneSeconds', { seconds: scene.durationSeconds })}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      badgeClass,
                    )}
                    data-testid="ad-studio-scene-video-state"
                  >
                    {badgeText}
                  </span>
                </div>
                <NarrationEditor
                  orgId={orgId}
                  projectId={projectId}
                  briefId={briefId}
                  scenes={scenes}
                  sceneId={scene.id}
                  language={language}
                  onSaved={setScenes}
                  narrationMode={effectiveNarrationMode}
                />

                {inFlight ? (
                  <div
                    className="flex flex-col gap-1 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2"
                    role="status"
                  >
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-primary">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {t('video.generating', { elapsed: now ? formatElapsed(inFlight.requestedOn, now) : '…' })}
                    </span>
                    <span
                      className="h-1 overflow-hidden rounded-full bg-primary/15"
                      aria-hidden="true"
                    >
                      <span className="block h-full w-1/3 animate-pulse rounded-full bg-primary" />
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t('video.generatingHint')}
                    </span>
                    {now && isClipSlow(inFlight.requestedOn, now) ? (
                      <span className="text-xs text-warning" data-testid="ad-studio-clip-slow">
                        {t('video.slowHint', { minutes: Math.round(AD_STUDIO_CLIP_TIMEOUT_MS / 60_000) })}
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {!inFlight && lastFailed ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2" role="alert">
                    <p className="text-sm text-destructive" data-testid="ad-studio-clip-failure">
                      {t('video.failed', { reason: failure.clip(lastFailed.failureReason) })}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleSceneRender(scene.id)}
                      disabled={!canRender}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
                      data-testid="ad-studio-clip-retry"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('video.retry')}
                    </button>
                  </div>
                ) : null}
                {shownClip && !inFlight ? <ClipQaNote clip={shownClip} /> : null}
                {state.state === 'out_of_date' ? (
                  <p
                    className="flex items-start gap-1.5 text-xs text-warning"
                    data-testid="ad-studio-out-of-date"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t('video.outOfDateHint')}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSceneRender(scene.id)}
                    disabled={!canRender}
                    data-testid={`ad-studio-scene-render-${index + 1}`}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50',
                      // The one thing to do next on an out-of-date or failed scene: make it stand out.
                      state.state === 'out_of_date' || state.state === 'failed' || state.state === 'none'
                        ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                        : 'border border-border hover:bg-muted',
                    )}
                  >
                    {pending === `render:${scene.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {readyClips.length > 0 || lastFailed
                      ? t('video.rerender', { seconds: scene.durationSeconds })
                      : t('video.render', { seconds: scene.durationSeconds })}
                  </button>
                  {videoAvailable && !inFlight && scene.durationSeconds > videoSecondsLeft ? (
                    <span className="text-xs text-destructive">{t('video.overLimitScene')}</span>
                  ) : null}
                </div>
                {/* Bringing your own footage is the less common path: one line that opens to four ways. */}
                <details className="group text-xs" data-testid={`ad-studio-scene-own-media-${index + 1}`} open={galleryPicker?.sceneId === scene.id || undefined}>
                  <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">{t('video.ownMedia')}</summary>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    ref={(el) => {
                      sceneFileInputs.current[scene.id] = el;
                    }}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void submitSceneCustomMedia(scene.id, 'video', { file, alsoSaveToGallery: true });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => sceneFileInputs.current[scene.id]?.click()}
                    disabled={pending !== null || inFlight !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    data-testid={`ad-studio-scene-upload-clip-${index + 1}`}
                  >
                    {pending === `custom-video:${scene.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {t('video.uploadClip')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryPicker((cur) =>
                        cur?.sceneId === scene.id && cur.kind === 'video' ? null : { sceneId: scene.id, kind: 'video' },
                      )
                    }
                    disabled={pending !== null || inFlight !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    data-testid={`ad-studio-scene-pick-clip-${index + 1}`}
                  >
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('video.chooseFromGallery')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setGalleryPicker((cur) =>
                        cur?.sceneId === scene.id && cur.kind === 'image' ? null : { sceneId: scene.id, kind: 'image' },
                      )
                    }
                    disabled={pending !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    data-testid={`ad-studio-scene-attach-image-${index + 1}`}
                  >
                    {pending === `custom-image:${scene.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {t('video.attachImage')}
                  </button>
                  <input
                    ref={(el) => {
                      sceneScrollInputs.current[scene.id] = el;
                    }}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void submitSceneScrollClip(scene.id, { file, alsoSaveToGallery: true });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => sceneScrollInputs.current[scene.id]?.click()}
                    disabled={pending !== null || inFlight !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    data-testid={`ad-studio-scene-scroll-upload-${index + 1}`}
                  >
                    {pending === `scroll-clip:${scene.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Film className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {t('video.scrollFromImage')}
                  </button>
                  </div>
                </details>

                {galleryPicker?.sceneId === scene.id ? (
                  <MediaGalleryPanel
                    orgId={orgId}
                    projectId={projectId}
                    briefId={briefId}
                    acceptKind={galleryPicker.kind}
                    title={galleryPicker.kind === 'video' ? t('mediaGallery.pickerTitleVideo') : t('mediaGallery.pickerTitleImage')}
                    refreshKey={galleryRefresh}
                    busy={pending !== null}
                    onSelect={(item) => void submitSceneCustomMedia(scene.id, galleryPicker.kind, { source: item.sourceRef })}
                    onUploadFile={(file, save) => submitSceneCustomMedia(scene.id, galleryPicker.kind, { file, alsoSaveToGallery: save })}
                    onClose={() => setGalleryPicker(null)}
                  />
                ) : null}

                {readyClips.length > 0 ? (
                  <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                    {t('video.editLabel')}
                    <span className="flex gap-2">
                      <input
                        value={instruction}
                        onChange={(event) =>
                          setInstructions((current) => ({
                            ...current,
                            [scene.id]: event.target.value,
                          }))
                        }
                        placeholder={t('video.editPlaceholder')}
                        maxLength={500}
                        dir="auto"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await act(
                            `edit:${scene.id}`,
                            `/scenes/${scene.id}/edit`,
                            { instruction },
                            t('video.started'),
                          );
                          // Keep the instruction when the edit failed, so it can be retried without retyping.
                          if (ok) setInstructions((current) => ({ ...current, [scene.id]: '' }));
                        }}
                        disabled={
                          !videoAvailable ||
                          pending !== null ||
                          inFlight !== null ||
                          instruction.trim().length === 0
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        {pending === `edit:${scene.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {pending === `edit:${scene.id}` ? t('video.editing') : t('video.editRun')}
                      </button>
                    </span>
                  </label>
                ) : null}

                {history.length > 0 ? (
                  <details className="text-xs" data-testid="ad-studio-versions">
                    <summary className="cursor-pointer font-medium text-muted-foreground">
                      {t('video.versions', { count: history.length })}
                    </summary>
                    <ul className="mt-2 flex flex-col gap-1">
                      {history.map((clip) => (
                        <li
                          key={clip.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-2 py-1.5"
                        >
                          <span className="min-w-0">
                            <span className="font-semibold">
                              {t('video.versionLabel', { version: clip.version })}
                            </span>
                            <span className="text-muted-foreground"> · </span>
                            <span className="text-muted-foreground" dir="auto">
                              {clip.kind === 'edit'
                                ? t('video.versionEdit', { instruction: clip.instruction ?? '' })
                                : clip.kind === 'upload'
                                  ? t('video.versionUpload')
                                  : t('video.versionRender')}
                            </span>
                          </span>
                          <span className="flex items-center gap-2">
                            <span
                              className={cn(
                                clip.status === 'failed'
                                  ? 'text-destructive'
                                  : clip.status === 'ready'
                                    ? 'text-success'
                                    : 'text-primary',
                              )}
                            >
                              {t(`video.versionStatus.${clip.status}`)}
                            </span>
                            {clip.status === 'ready' ? (
                              shownClip?.id === clip.id ? (
                                <span className="text-muted-foreground">{t('video.showing')}</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShown((current) => ({ ...current, [scene.id]: clip.id }))
                                  }
                                  className="inline-flex items-center gap-1 text-primary hover:underline"
                                >
                                  <Play className="h-3 w-3" aria-hidden="true" />
                                  {t('video.show')}
                                </button>
                              )
                            ) : null}
                            {/* Any ready version of the scene as it is now can be the one the final video uses. */}
                            {clip.status === 'ready' && state.usable && clip.sceneFingerprint === state.usable.sceneFingerprint ? (
                              state.usable.id === clip.id ? (
                                <span className="font-medium text-success" data-testid={`ad-studio-clip-in-video-${clip.id}`}>
                                  {t('video.inVideo')}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={pending !== null}
                                  onClick={() => void act(`choose:${clip.id}`, `/clips/${clip.id}/choose`, undefined, t('video.chosen'))}
                                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-50"
                                >
                                  {t('video.useInVideo')}
                                </button>
                              )
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>

              <div className="flex justify-center md:justify-end">
                {shownClip ? (
                  <div className="relative">
                    <video
                      key={shownClip.id}
                      src={withFirstFrame(clipUrl(shownClip.id))}
                      controls
                      playsInline
                      preload="metadata"
                      className={cn('rounded-xl bg-black object-cover', frameClass)}
                      aria-label={t('video.clipPlayer', {
                        number: index + 1,
                        version: shownClip.version,
                      })}
                      data-testid="ad-studio-clip-player"
                    />
                    {shownIsStale ? (
                      <span
                        className="absolute start-2 top-2 rounded-full bg-warning px-2 py-0.5 text-[11px] font-semibold text-warning-foreground shadow"
                        data-testid="ad-studio-out-of-date-badge"
                      >
                        {t('video.outOfDate')}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div
                    className={cn(
                      'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-2 text-center text-xs',
                      inFlight
                        ? 'border-primary/40 bg-primary/5 text-primary'
                        : 'border-border bg-muted/30 text-muted-foreground',
                      frameClass,
                    )}
                  >
                    {inFlight ? (
                      <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                    ) : (
                      <Film className="h-6 w-6" aria-hidden="true" />
                    )}
                    {inFlight ? t('video.legend.generating') : t('video.noClip')}
                  </div>
                )}
              </div>
            </MobileAccordionItem>
          );
        })}
      </ol>
        </div>

        <aside className="order-1 lg:order-2 lg:sticky lg:top-4">
      <div
        className="flex flex-col gap-4 rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5"
        data-testid="ad-studio-final"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="font-pp-display text-base font-bold">{t('video.finalTitle')}</h3>
            {!progress.canAssemble ? (
              <p className="text-xs text-muted-foreground">{t('video.assembleHint')}</p>
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="ad-studio-final-transition-hint">
                {t('video.assembleTransitionHint')}
              </p>
            )}
          </div>
          {confirmAssemble ? (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-warning/40 bg-warning/10 px-3 py-1.5 text-sm" role="alertdialog" aria-label={t('video.assembleFlagged', { scenes: flaggedScenesText, count: flaggedScenes.length })}>
              <span>{t('video.assembleFlagged', { scenes: flaggedScenesText, count: flaggedScenes.length })}</span>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setConfirmAssemble(false);
                  void act('assemble', '/assemble', undefined, t('video.assembled'));
                }}
                className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground"
              >
                {t('video.assembleAnyway')}
              </button>
              <button type="button" onClick={() => setConfirmAssemble(false)} className="rounded-full border border-border px-3 py-1 text-xs">
                {t('cancel')}
              </button>
            </div>
          ) : (
          <button
            type="button"
            onClick={() => (flaggedScenes.length ? setConfirmAssemble(true) : void act('assemble', '/assemble', undefined, t('video.assembled')))}
            disabled={!progress.canAssemble || pending !== null || assembling || generating}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {assembling ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Film className="h-4 w-4" aria-hidden="true" />
            )}
            {assembling ? t('video.assembling') : t('video.assemble')}
          </button>
          )}
        </div>
        {newestVideo?.status === 'failed' ? (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3 py-2" role="alert">
            <p className="text-sm text-destructive" data-testid="ad-studio-final-failure">
              {t('video.finalFailed', { reason: failure.video(newestVideo.failureReason) })}
            </p>
            <button
              type="button"
              onClick={() => void act('assemble', '/assemble', undefined, t('video.assembled'))}
              disabled={!progress.canAssemble || pending !== null || assembling || generating}
              className="inline-flex items-center gap-1.5 rounded-full bg-destructive px-3 py-1 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
              data-testid="ad-studio-final-retry"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('video.retry')}
            </button>
          </div>
        ) : null}
        {finalAssembling && pending !== 'assemble' ? (
          <p className="text-xs text-muted-foreground" role="status" data-testid="ad-studio-final-assembling">
            {t('video.assemblingHint')}
          </p>
        ) : null}
        {displayedVideo ? (
          <div className="flex flex-col items-center gap-2">
            {isPreviewingNonActive ? (
              <div
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs"
                data-testid="ad-studio-final-previewing-banner"
              >
                <span className="font-medium text-primary">
                  {t('videoVersions.previewingLabel')}{' '}
                  {displayedVideo.version != null
                    ? t('videoVersions.versionBadge', { version: displayedVideo.version })
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewVideoId(null)}
                  className="font-semibold text-primary underline"
                >
                  {t('videoVersions.activeBadge')}
                </button>
              </div>
            ) : null}
            <div className={cn('w-full', format === 'vertical' ? 'max-w-xs' : 'max-w-2xl')}>
              <AdCopyCard
                orgId={orgId}
                projectId={projectId}
                briefId={briefId}
                copyKey="video"
                copy={videoCopy}
                advertiser={advertiser}
                aiAvailable={textAvailable}
                linkUrl={linkUrl}
                preview={{
                  kind: 'video',
                  src: `${base}/videos/${displayedVideo.id}/media`,
                  vertical: format === 'vertical',
                  label: t('video.finalTitle'),
                  testId: 'ad-studio-final-player',
                }}
              />
            </div>
            <p
              className="text-xs text-muted-foreground tabular-nums"
              data-testid="ad-studio-final-meta"
            >
              {t('video.finalMeta', {
                seconds: Math.round(displayedVideo.durationSeconds * 10) / 10,
                when: formatWhen(displayedVideo.assembledOn),
              })}
            </p>
            {!finalCurrent && !isPreviewingNonActive ? (
              <p className="flex items-center gap-1.5 text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('video.finalOutOfDate')}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t('video.noFinal')}</p>
            <div className="w-full max-w-md">
              <AdCopyCard
                orgId={orgId}
                projectId={projectId}
                briefId={briefId}
                copyKey="video"
                copy={videoCopy}
                advertiser={advertiser}
                aiAvailable={textAvailable}
              />
            </div>
          </div>
        )}
      </div>
        </aside>
      </div>

      {message ? (
        <p
          role="status"
          className={cn('text-sm', message.tone === 'ok' ? 'text-success' : 'text-destructive')}
          data-testid="ad-studio-video-message"
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
