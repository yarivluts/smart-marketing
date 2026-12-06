import { notFound, redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  assemblyPlan,
  can,
  sceneVideoStates,
  summarizeVideoProgress,
  totalSceneSeconds,
  voiceDescription,
  type AdShareAudioSuggestionView,
} from '@growthos/shared';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clapperboard,
  FileText,
  MessageSquareText,
  Mic,
  Share2,
  SlidersHorizontal,
  Workflow,
} from 'lucide-react';
import { getServerSession } from '@/lib/auth/get-server-session';
import { resolveOrgSessionContext } from '@/lib/orgs/session-context';
import { isMetaOAuthConfigured, metaConnectHref } from '@/lib/integrations/meta';
import { findActiveMembership } from '@/lib/orgs/access';
import { listOrgProjects } from '@/lib/orgs/queries';
import {
  getAdStudioKeywordDataStatus,
  getAdStudioSettings,
  getAdStudioUsageToday,
  listAdStudioBriefs,
  listAdStudioClips,
  listAdStudioUsage,
  listAdStudioVideos,
  listAdStudioExports,
  resolveAdStudioExportDestinations,
  toAdStudioExportView,
  toAdStudioBriefView,
  listAdStudioRunViews,
  loadAdStudioBrandKit,
} from '@/lib/ad-studio/store';
import {
  describeAdStudioProviders,
  toAdStudioClipView,
  toAdStudioVideoView,
  resolveAdStudioMediaStorage,
  isFfmpegAvailable,
  resolveAdStudioOmni,
  resolveAdStudioImageGenerator,
  listBriefImages,
  listBriefReferences,
  serverKms,
} from '@/lib/ad-studio/engine';
import {
  adStudioImageSlots,
  adStudioStages,
  currentAssembledVideo,
  summarizeAdStudio,
  type AdStudioRunView,
  type AdStudioStageStatus,
  type AdStudioVideoStageProgress,
} from '@/lib/ad-studio/view';
import { Link } from '@/i18n/navigation';
import { StudioStats } from '@/components/ad-studio/studio-stats';
import {
  FlowDiagram,
  PageHero,
  type FlowEdgeSpec,
  type FlowNodeSpec,
  type VizStatus,
} from '@/components/viz';
import { BriefForm } from '@/components/ad-studio/brief-form';
import { AdStudioAdsHub, type AdStudioListBrief } from '@/components/ad-studio/ad-studio-ads-hub';
import { PlanWorkspaceTabs } from '@/components/ad-studio/plan-workspace-tabs';
import {
  getAdStudioDemoAccess,
  getCurrentGrowthPilot,
  listAdShareAudioSuggestionsForProject,
  listAdStudioDemoRecordings,
  toAdStudioDemoRecordingView,
} from '@growthos/firebase-orm-models';
import { ScriptEditor } from '@/components/ad-studio/script-editor';
import { ReferenceLibrary } from '@/components/ad-studio/reference-library';
import { VideoStudio } from '@/components/ad-studio/video-studio';
import { ExportPanel } from '@/components/ad-studio/export-panel';
import { AdStudioAdminPanel } from '@/components/ad-studio/ad-studio-admin-panel';
import { BrandKitPanel } from '@/components/ad-studio/brand-kit-panel';
import { DemoAccessPanel } from '@/components/ad-studio/demo-access-panel';
import { MediaGalleryPanel } from '@/components/ad-studio/media-gallery-panel';
import { BrandLogoProvider } from '@/components/ad-studio/brand-logo';
import { PlanningPanel } from '@/components/ad-studio/planning-panel';
import { KeywordResearch } from '@/components/ad-studio/keyword-research';
import { SearchAdEditor } from '@/components/ad-studio/search-ad-editor';
import { AudiencePanel } from '@/components/ad-studio/audience-panel';
import { DeleteBriefButton } from '@/components/ad-studio/delete-brief-button';
import { AutopilotPanel } from '@/components/ad-studio/autopilot-panel';
import { ImageStudio } from '@/components/ad-studio/image-studio';
import { PublishPanel, type PublishCreative } from '@/components/ad-studio/publish-panel';
import {
  AdStudioStepper,
  type AdStudioStepId,
  type AdStudioStepNav,
} from '@/components/ad-studio/ad-studio-stepper';
import { ReviewOverview } from '@/components/ad-studio/review-overview';
import { AdHeader } from '@/components/ad-studio/ad-header';
import { adTextDirection, displayHost, parseReviewItem, reviewItemParam, summarizeImageCreatives, summarizeSearchCreative, summarizeVideoCreative, type ReviewItem } from '@/lib/ad-studio/review-overview';
import { PlanSection } from '@/components/ad-studio/plan-section';
import { ClaimSourcesProvider } from '@/components/ad-studio/claim-sources';
import { planAdStudioSteps, resolveAdStudioStep } from '@/lib/ad-studio/steps';
import { isPlatformOperator } from '@/lib/auth/platform-operator';
import { listShareLinks, loadClientRequestsState } from '@/lib/ad-studio/share';
import { AdPrepublishShareBar } from '@/components/ad-studio/ad-prepublish-share-bar';
import { ShareLinksPanel } from '@/components/ad-studio/share-links-panel';
import { ClientRequestsPanel } from '@/components/ad-studio/client-requests-panel';

type PageProps = Readonly<{
  params: Promise<{ locale: string; orgId: string; projectId: string }>;
  searchParams: Promise<{ brief?: string; step?: string; item?: string; open?: string }>;
}>;

export async function generateMetadata({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'AdStudio' });
  return { title: t('metaTitle') };
}

const STAGE_STATUS: Record<AdStudioStageStatus, VizStatus> = {
  done: 'ok',
  current: 'warn',
  upcoming: 'idle',
  skipped: 'idle',
};

/**
 * The AI Ad Studio (KAN-229): briefs, a deep analysis of the evidence behind each ad (KAN-230),
 * AI-written scripts split into scenes of 3-10 seconds (at most 60 seconds in all) that a person
 * edits scene by scene, and the studio's admin surface - which models it uses, whether keyword data
 * is available, and the project's daily AI limits. Gated on `ai.use`; limits need `project.configure`.
 */
/** The seeds a keyword lookup starts from: the plan's theme keywords, else the ad's name. */
function keywordSeedsFor(brief: { name: string; plan: { keywordThemes: { keywords: string[] }[] } | null }): string[] {
  const fromPlan = brief.plan?.keywordThemes.flatMap((theme) => theme.keywords) ?? [];
  return [...new Set(fromPlan.length ? fromPlan : [brief.name])].slice(0, 10);
}

export default async function AdStudioPage({
  params,
  searchParams,
}: PageProps): Promise<React.ReactElement> {
  const { locale, orgId, projectId } = await params;
  const { brief: selectedBriefId, step: requestedStep, item: requestedItem, open: requestedSection } = await searchParams;
  setRequestLocale(locale);

  const session = await getServerSession();
  if (!session) {
    redirect(`/${locale}/login?from=%2Forgs%2F${orgId}%2Fprojects%2F${projectId}%2Fad-studio`);
  }
  const { user, memberships, bindings } = await resolveOrgSessionContext(session);
  const principal = { type: 'user' as const, id: user.id };
  const membership = findActiveMembership(memberships, orgId);
  if (!membership || !can(bindings, principal, 'ai.use', { orgId, projectId })) {
    notFound();
  }
  // The daily AI limits cap platform spend, and the models/storage/ffmpeg are platform internals:
  // both belong to a GrowthOS platform operator, not to the customer's project admin (KAN-363).
  const canConfigure = can(bindings, principal, 'project.configure', { orgId, projectId }) && isPlatformOperator(user.email);
  const canExport = can(bindings, principal, 'automation.execute', { orgId, projectId });
  const canConnectAccounts =
    can(bindings, principal, 'resources.manage', { orgId, projectId }) && isMetaOAuthConfigured();

  const canEditBrand = can(bindings, principal, 'project.configure', { orgId, projectId });
  const vault = serverKms();
  const [projects, briefModels, settings, usageToday, recentUsage, keywordData, ffmpegAvailable, brandLoaded, growthPilot, shareLinks, demoAccessLoaded, demoRecordings, clientRequests, audioSuggestionsRaw] =
    await Promise.all([
      listOrgProjects(orgId),
      listAdStudioBriefs(orgId, projectId),
      getAdStudioSettings(orgId, projectId),
      getAdStudioUsageToday(orgId, projectId),
      listAdStudioUsage(orgId, projectId, 25),
      getAdStudioKeywordDataStatus(orgId, projectId),
      isFfmpegAvailable(),
      loadAdStudioBrandKit(orgId, projectId),
      getCurrentGrowthPilot(orgId, projectId).catch(() => null),
      // Sharing ads outside the team is a project admin's call, like the brand kit.
      canEditBrand ? listShareLinks(orgId, projectId) : Promise.resolve([]),
      // The trial account's username is shown only to those who may change it; the password never.
      getAdStudioDemoAccess(orgId, projectId, canEditBrand ? vault : null),
      listAdStudioDemoRecordings(orgId, projectId),
      loadClientRequestsState(orgId, projectId),
      listAdShareAudioSuggestionsForProject(orgId, projectId).catch(() => []),
    ]);
  const brandKit = brandLoaded.kit;
  const logoUrl = brandLoaded.logoVersion ? `/api/orgs/${orgId}/projects/${projectId}/ad-studio/brand-kit/logo?v=${encodeURIComponent(brandLoaded.logoVersion)}` : null;
  const project = projects.find((candidate) => candidate.id === projectId);
  if (!project) notFound();

  const t = await getTranslations('AdStudio');
  const tShare = await getTranslations('AdShare.manage');
  const tRequests = await getTranslations('AdShare.requests');
  const tVideoVersions = await getTranslations('AdStudio.videoVersions');
  const briefs = briefModels.map(toAdStudioBriefView);
  const audioSuggestions: AdShareAudioSuggestionView[] = audioSuggestionsRaw.map((item) => ({
    ...item,
    audioSrc: `/api/orgs/${orgId}/projects/${projectId}/ad-studio/briefs/${item.briefId}/audio-suggestions/${item.id}/media`,
  }));
  const pendingAudioSuggestions = audioSuggestions.filter((item) => item.status === 'pending');
  // The site this project already advertises - from an earlier ad or Growth Pilot - so a new ad needs no typing at all.
  const knownSite = briefs.find((brief) => brief.landingPageUrl)?.landingPageUrl ?? growthPilot?.site_url ?? null;
  const selected = selectedBriefId
    ? briefs.find((brief) => brief.id === selectedBriefId)
    : undefined;
  if (selectedBriefId && !selected) notFound();
  const selectedAudioSuggestions = selected
    ? audioSuggestions.filter((item) => item.briefId === selected.id)
    : [];
  const selectedPendingAudioCount = selectedAudioSuggestions.filter(
    (item) => item.status === 'pending',
  ).length;
  const overview = summarizeAdStudio(briefs);
  const providers = describeAdStudioProviders();
  const base = `/orgs/${orgId}/projects/${projectId}/ad-studio`;
  const videoAvailable = resolveAdStudioOmni() !== null;
  const imagesAvailable = resolveAdStudioImageGenerator() !== null;
  const storage = resolveAdStudioMediaStorage().describe();

  // The selected ad's clips and assembled videos, and how far its video stage has come.
  const [clipModels, videoModels, exportRows, exportDestinations, images, runs, references] =
    selected
      ? await Promise.all([
          listAdStudioClips(orgId, projectId, selected.id),
          listAdStudioVideos(orgId, projectId, selected.id),
          listAdStudioExports(orgId, projectId, selected.id),
          resolveAdStudioExportDestinations(orgId, projectId),
          listBriefImages({ organizationId: orgId, projectId, briefId: selected.id }),
          listAdStudioRunViews(orgId, projectId, selected.id),
          listBriefReferences({ organizationId: orgId, projectId, briefId: selected.id }),
        ])
      : [[], [], [], null, [], [], []];
  const latestRun = runs[0] ?? null;
  const fullAutopilotRun = runs.find((run) => !run.options.target || run.options.target === 'all') ?? null;
  const cardRuns: AdStudioRunView[] = [];
  const seenCardKeys = new Set<string>();
  for (const run of runs) {
    const target = run.options.target;
    if (!target || target === 'all') continue;
    const key = target === 'image' && run.options.targetConceptId ? `image:${run.options.targetConceptId}` : target;
    if (seenCardKeys.has(key)) continue;
    seenCardKeys.add(key);
    if (run.status === 'running' || run.status === 'failed') {
      cardRuns.push(run);
    }
  }
  const hasSiteUrl = Boolean(selected?.landingPageUrl || knownSite || demoAccessLoaded?.loginUrl);
  const exportsView = exportRows.map(toAdStudioExportView);
  const uploadedCount = exportsView.filter((row) => row.status === 'done').length;
  const videoExports = exportsView
    .filter((row) => row.mediaKind === 'video' && row.destination !== 'google_ads')
    .map((row) => ({ ...row, destination: row.destination as 'meta' | 'youtube' }));
  const imageExports = exportsView.filter((row) => row.mediaKind === 'image');
  const imageSlots = selected
    ? adStudioImageSlots(selected.imageConcepts, images, selected.language)
    : [];
  const imageProgress = {
    current: imageSlots.filter((slot) => slot.current).length,
    total: imageSlots.length,
  };
  const clips = clipModels.map(toAdStudioClipView);
  const videos = videoModels.map(toAdStudioVideoView);
  let videoStage: (AdStudioVideoStageProgress & { assembledSeconds: number | null }) | undefined;
  let exportableVideo: { id: string; durationSeconds: number } | null = null;
  let videoProgress: { rendered: number; outOfDate: number } | undefined;
  if (selected) {
    const context = { format: selected.format, language: selected.language, voice: voiceDescription(selected.voice), settings: selected.videoSettings };
    const progress = summarizeVideoProgress(
      sceneVideoStates(selected.scenes, clips, context),
      selected.scenes,
    );
    videoProgress = { rendered: progress.rendered, outOfDate: progress.outOfDate };
    const assembly = assemblyPlan(selected.scenes, clips, context);
    const assembled = currentAssembledVideo(
      videos,
      assembly?.map((entry) => entry.clip.id) ?? null,
    );
    videoStage = {
      rendered: progress.rendered,
      scenes: progress.scenes,
      assembled: assembled.current,
      assembledSeconds: assembled.current ? (assembled.latest?.durationSeconds ?? null) : null,
    };
    // Only the current assembled video is offered for export - never one made from out-of-date clips.
    if (assembled.current && assembled.latest)
      exportableVideo = {
        id: assembled.latest.id,
        durationSeconds: assembled.latest.durationSeconds,
      };
  }

  const stageNodes: FlowNodeSpec[] = selected
    ? adStudioStages(selected, videoStage, uploadedCount > 0, imageProgress).map((stage) => ({
        id: stage.id,
        label: t(`stage.${stage.id}`),
        sublabel: t(`stageStatus.${stage.status}`),
        value:
          stage.id === 'script' && selected.scenes.length > 0
            ? t('stageScriptValue', {
                scenes: selected.scenes.length,
                seconds: totalSceneSeconds(selected.scenes),
              })
            : stage.id === 'plan' && selected.plan
              ? t('stagePlanValue', { count: selected.plan.recommendations.length })
              : stage.id === 'brief'
                ? t(
                    selected.format === 'vertical'
                      ? 'formatVerticalShort'
                      : 'formatHorizontalShort',
                  )
                : stage.id === 'images' && imageProgress.total > 0
                  ? t('stageImagesValue', imageProgress)
                  : stage.id === 'video' && videoStage && selected.scenes.length > 0
                    ? videoStage.assembled
                      ? t('stageVideoAssembled', {
                          seconds: Math.round((videoStage.assembledSeconds ?? 0) * 10) / 10,
                        })
                      : t('stageVideoValue', {
                          rendered: videoStage.rendered,
                          total: videoStage.scenes,
                        })
                    : stage.id === 'export' && uploadedCount > 0
                      ? t('stageExportValue', { count: uploadedCount })
                      : undefined,
        status: STAGE_STATUS[stage.status],
      }))
    : [];
  const stageEdges: FlowEdgeSpec[] = stageNodes.slice(1).map((node, index) => ({
    source: stageNodes[index].id,
    target: node.id,
    animated: node.status === 'warn',
    status: node.status,
  }));

  // The stepper (Brief -> Plan -> Create -> Review -> Publish): each step's state, and which one to
  // open when the URL names none - the one that needs the person's attention next.
  const hasMedia =
    images.some((image) => image.status === 'ready') ||
    clips.some((clip) => clip.status === 'ready');
  // A saved script or saved ideas count as a plan: writing by hand must not depend on the autopilot.
  const hasContent = Boolean(selected && (selected.scenes.length > 0 || selected.imageConcepts.length > 0));
  const conceptIndex = (conceptId: string) =>
    (selected?.imageConcepts.findIndex((concept) => concept.id === conceptId) ?? 0) + 1;
  const mediaBase = `/api/orgs/${orgId}/projects/${projectId}/ad-studio/briefs/${selected?.id}`;
  const publishCreatives: PublishCreative[] = [
    ...imageSlots.flatMap((slot) =>
      slot.selected && slot.current
        ? [
            {
              key: `${slot.conceptId}-${slot.format}`,
              kind: 'image' as const,
              id: slot.selected.id,
              label: `${t('images.ideaLabel', { index: conceptIndex(slot.conceptId) })} · ${t(`images.format.${slot.format}`)}`,
              previewSrc: `${mediaBase}/images/${slot.selected.id}/media`,
              copy:
                selected?.imageConcepts.find((concept) => concept.id === slot.conceptId)?.copy ??
                null,
              format: slot.format,
            },
          ]
        : [],
    ),
    ...(exportableVideo
      ? [
          {
            key: 'video',
            kind: 'video' as const,
            id: exportableVideo.id,
            label: t('publish.video'),
            previewSrc: `${mediaBase}/videos/${exportableVideo.id}/media`,
            copy: selected?.videoCopy ?? null,
            vertical: selected?.format === 'vertical',
          },
        ]
      : []),
    // The search ad, once written: published to Google Search with its keywords.
    ...(selected?.searchAd
      ? [
          {
            key: 'search',
            kind: 'search' as const,
            id: 'search',
            label: t('publish.searchAd'),
            previewSrc: '',
            search: { ...selected.searchAd, keywordCount: selected.searchKeywords?.keywords.length ?? 0 },
          },
        ]
      : []),
  ];
  const publishedAds = exportsView.filter((row) => row.resultKind === 'ad');
  const steps = planAdStudioSteps({
    hasMedia,
    hasContent,
    run: latestRun ? { status: latestRun.status, planApproved: Boolean(latestRun.planApprovedOn) } : null,
    publishable: publishCreatives.length,
    published: publishedAds.length,
  });
  const { planConfirmed } = steps;
  const stepHref = (id: AdStudioStepId) => `${base}?brief=${selected?.id}&step=${id}`;
  // Review opens on an overview of the creatives; ?item= opens one of them (or all image ideas).
  const reviewItem = parseReviewItem(requestedItem);
  const reviewHref = (item: ReviewItem) => `${stepHref('review')}&item=${encodeURIComponent(reviewItemParam(item))}`;
  const stepNav: AdStudioStepNav[] | null = selected
    ? [
        {
          id: 'brief',
          label: t('stepper.brief.label'),
          hint: t('stepper.brief.hint'),
          state: 'done',
          href: stepHref('brief'),
        },
        {
          id: 'plan',
          label: t('stepper.plan.label'),
          hint: planConfirmed ? t('stepper.plan.hintDone') : t('stepper.plan.hint'),
          state: steps.states.plan,
          href: stepHref('plan'),
        },
        {
          id: 'review',
          label: t('stepper.review.label'),
          hint: steps.states.review !== 'locked' ? t('stepper.review.hint') : t('stepper.review.hintLocked'),
          state: steps.states.review,
          href: stepHref('review'),
        },
        {
          id: 'publish',
          label: t('stepper.publish.label'),
          hint: publishCreatives.length
            ? t('stepper.publish.hint')
            : t('stepper.publish.hintLocked'),
          state: steps.states.publish,
          href: stepHref('publish'),
        },
      ]
    : null;
  const activeStep: AdStudioStepId = resolveAdStudioStep(steps, requestedStep);
  const activeIndex = stepNav?.findIndex((entry) => entry.id === activeStep) ?? 0;
  const previousStep = stepNav && activeIndex > 0 ? stepNav[activeIndex - 1] : null;
  const nextStep = stepNav && activeIndex < stepNav.length - 1 ? stepNav[activeIndex + 1] : null;

  return (
    <div className="container mx-auto flex max-w-6xl flex-col gap-4 px-3 py-4 sm:gap-5 sm:px-6 sm:py-6">
      {selected ? (
        <AdHeader
          studioLabel={t('eyebrow')}
          allAds={{ label: t('backToAds'), href: base }}
          name={selected.name}
          objective={selected.objective}
          actions={<DeleteBriefButton orgId={orgId} projectId={projectId} briefId={selected.id} afterDeleteHref={base} />}
          usage={{
            label: t('adHeader.usageLabel'),
            limitReached: t('adHeader.limitReached'),
            meters: [
              { key: 'images', label: t('usageTodayImages'), used: usageToday.images, limit: settings.dailyImages, icon: 'images' },
              { key: 'text', label: t('kpiTextToday'), used: usageToday.textGenerations, limit: settings.dailyTextGenerations, icon: 'text' },
              { key: 'video', label: t('kpiVideoToday'), used: usageToday.videoSeconds, limit: settings.dailyVideoSeconds, icon: 'video' },
            ],
          }}
        />
      ) : (
      <PageHero
        icon={Clapperboard}
        eyebrow={t('eyebrow')}
        title={t('title', { project: project.name })}
        description={t('description')}
      >
        <StudioStats
          overview={overview}
          usageToday={usageToday}
          limits={{ text: settings.dailyTextGenerations, video: settings.dailyVideoSeconds, images: settings.dailyImages }}
        />
      </PageHero>
      )}

      {!providers.text ? (
        <p
          className="flex items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
          role="status"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          {t('providerNotConfigured')}
        </p>
      ) : null}

      {selected && stepNav ? (
        <BrandLogoProvider url={logoUrl}>
        <ClaimSourcesProvider sources={[selected.name, selected.objective, selected.productDescription, selected.plan?.landingPageSummary ?? '']}>
          <AdStudioStepper steps={stepNav} active={activeStep} label={t('stepper.label')} />
          {canEditBrand ? (
            <AdPrepublishShareBar
              orgId={orgId}
              projectId={projectId}
              briefId={selected.id}
              briefName={selected.name}
              initialLinks={shareLinks}
              defaultOpen={requestedSection === 'share'}
            />
          ) : null}

          {selectedPendingAudioCount > 0 && !(activeStep === 'review' && reviewItem?.kind === 'video') ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3"
              role="status"
              data-testid="ad-studio-pending-audio-banner"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-warning/20 text-warning">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{tVideoVersions('pendingBannerTitle')}</p>
                  <p className="text-xs text-muted-foreground">
                    {tVideoVersions('pendingBannerCount', { count: selectedPendingAudioCount })}
                  </p>
                </div>
              </div>
              <Link
                href={`${reviewHref({ kind: 'video' })}#video-versions`}
                className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {tVideoVersions('pendingBannerCta')}
              </Link>
            </div>
          ) : null}

          {activeStep === 'brief' ? (
            <section
              aria-labelledby="ad-studio-brief-step-heading"
              className="flex min-w-0 flex-col gap-4 rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-pp-primary-fixed text-pp-primary">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 id="ad-studio-brief-step-heading" className="font-pp-display text-lg font-bold tracking-tight">
                    {t('stepper.brief.title')}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {t('stepper.brief.description')}
                  </p>
                </div>
              </div>
              <BriefForm
                orgId={orgId}
                projectId={projectId}
                briefId={selected.id}
                initial={{
                  name: selected.name,
                  objective: selected.objective,
                  productDescription: selected.productDescription,
                  landingPageUrl: selected.landingPageUrl ?? '',
                  format: selected.format,
                  language: selected.language,
                  targetSeconds: selected.targetSeconds,
                }}
              />
            </section>
          ) : null}

          {activeStep === 'plan' ? (
            <PlanWorkspaceTabs
              scriptCount={selected.scenes.length}
              ideasCount={selected.imageConcepts.length}
              strategySlot={
                <>
                  <AutopilotPanel
                    mode="prepare"
                    orgId={orgId}
                    projectId={projectId}
                    briefId={selected.id}
                    initialRun={fullAutopilotRun}
                    has={{
                      plan: Boolean(selected.plan),
                      script: selected.scenes.length > 0,
                      concepts: selected.imageConcepts.length > 0,
                    }}
                    available={{
                      text: providers.text !== null,
                      images: imagesAvailable,
                      video: videoAvailable,
                    }}
                    stepHrefs={{ create: stepHref('review'), review: stepHref('review') }}
                  />
                  <PlanningPanel
                    orgId={orgId}
                    projectId={projectId}
                    briefId={selected.id}
                    plan={selected.plan}
                    sources={selected.planSources}
                    generatedBy={selected.planGeneratedBy}
                    aiAvailable={providers.text !== null}
                  />
                  {/* Research tools fold away behind one line each; the plan, script and ideas stay cleanly tabbed. */}
                  <PlanSection
                    title={t('planSections.keywords')}
                    state={selected.searchKeywords?.keywords.length ? t('planSections.keywordsChosen', { count: selected.searchKeywords.keywords.length }) : t('planSections.notSet')}
                    testId="ad-studio-plan-keywords"
                    defaultOpen={requestedSection === 'keywords'}
                  >
                    <KeywordResearch
                      orgId={orgId}
                      projectId={projectId}
                      briefId={selected.id}
                      language={selected.language}
                      landingPageUrl={selected.landingPageUrl}
                      initial={selected.searchKeywords}
                      suggestedSeeds={keywordSeedsFor(selected)}
                    />
                  </PlanSection>
                  <PlanSection
                    title={t('planSections.audience')}
                    state={selected.metaTargeting ? t('planSections.audienceSet') : t('planSections.notSet')}
                    testId="ad-studio-plan-audience"
                  >
                    <AudiencePanel
                      orgId={orgId}
                      projectId={projectId}
                      briefId={selected.id}
                      language={selected.language}
                      initial={selected.metaTargeting}
                    />
                  </PlanSection>
                  <PlanSection
                    title={t('planSections.references')}
                    state={references.length ? t('planSections.referencesCount', { count: references.length }) : t('planSections.notSet')}
                    testId="ad-studio-plan-references"
                  >
                    <ReferenceLibrary
                      orgId={orgId}
                      projectId={projectId}
                      briefId={selected.id}
                      initialReferences={references}
                      illustrationAvailable={imagesAvailable}
                    />
                  </PlanSection>
                </>
              }
              scriptSlot={
                <div className="rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5">
                  <ScriptEditor
                    orgId={orgId}
                    projectId={projectId}
                    briefId={selected.id}
                    initialScenes={selected.scenes}
                    generatedByModel={selected.scriptGeneratedBy?.model ?? null}
                    aiAvailable={providers.text !== null}
                    language={selected.language}
                    references={references}
                    narrationMode={selected.effectiveNarrationMode}
                  />
                </div>
              }
              ideasSlot={
                <ImageStudio
                  ideasOnly
                  orgId={orgId}
                  projectId={projectId}
                  briefId={selected.id}
                  briefName={selected.name}
                  advertiser={brandKit.brandName || selected.name}
                  language={selected.language}
                  initialConcepts={selected.imageConcepts}
                  initialImages={images}
                  imagesAvailable={imagesAvailable}
                  textAvailable={providers.text !== null}
                  imagesLeftToday={Math.max(0, settings.dailyImages - usageToday.images)}
                  canExport={canExport}
                  destinations={{
                    meta: Boolean(exportDestinations?.meta.available),
                    google_ads: Boolean(exportDestinations?.google_ads.available),
                  }}
                  exports={imageExports}
                  linkUrl={selected.landingPageUrl}
                />
              }
            />
          ) : null}

          {activeStep === 'review' && !reviewItem ? (
            <div className="flex min-w-0 flex-col gap-5">
              {fullAutopilotRun ? (
                <AutopilotPanel
                  mode="progress"
                  orgId={orgId}
                  projectId={projectId}
                  briefId={selected.id}
                  initialRun={fullAutopilotRun}
                  has={{
                    plan: Boolean(selected.plan),
                    script: selected.scenes.length > 0,
                    concepts: selected.imageConcepts.length > 0,
                  }}
                  available={{
                    text: providers.text !== null,
                    images: imagesAvailable,
                    video: videoAvailable,
                  }}
                  stepHrefs={{ create: stepHref('review'), review: stepHref('review') }}
                  pipelineDrawer={
                    <details className="group rounded-2xl border border-pp-outline-variant/35 bg-pp-surface-container-low/60">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold text-pp-primary [&::-webkit-details-marker]:hidden">
                        <span className="inline-flex items-center gap-1.5">
                          <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('stepWorkspace.pipelineToggle')}
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>
                      <div className="border-t border-pp-outline-variant/30 p-3">
                        <FlowDiagram
                          label={t('pipelineTitle')}
                          nodes={stageNodes}
                          edges={stageEdges}
                          height={190}
                        />
                      </div>
                    </details>
                  }
                />
              ) : null}
              <ReviewOverview
                mediaBase={mediaBase}
                videoFormat={selected.format}
                adDirection={adTextDirection(selected.language)}
                hrefs={{
                  image: Object.fromEntries(selected.imageConcepts.map((concept) => [concept.id, reviewHref({ kind: 'image', conceptId: concept.id })])),
                  images: reviewHref({ kind: 'images' }),
                  video: reviewHref({ kind: 'video' }),
                  search: reviewHref({ kind: 'search' }),
                }}
                images={summarizeImageCreatives(selected.imageConcepts, imageSlots)}
                video={summarizeVideoCreative({
                  scenes: selected.scenes,
                  clips,
                  assembled: Boolean(videoStage?.assembled),
                  assembledSeconds: videoStage?.assembledSeconds ?? 0,
                  hasCopy: Boolean(selected.videoCopy && (selected.videoCopy.headline.trim() || selected.videoCopy.primaryText.trim())),
                  progress: videoProgress,
                })}
                search={summarizeSearchCreative(selected.searchAd, selected.searchKeywords?.keywords.length ?? 0)}
                publishHref={steps.states.publish !== 'locked' ? stepHref('publish') : null}
                shareHref={canEditBrand ? `${stepHref('review')}&open=share` : null}
                searchHost={displayHost(selected.landingPageUrl)}
                initialRuns={cardRuns}
                hasSiteUrl={hasSiteUrl}
                available={{
                  text: providers.text !== null,
                  images: imagesAvailable,
                  video: videoAvailable,
                }}
              />
            </div>
          ) : null}

          {activeStep === 'review' && reviewItem ? (
            <>
              {/* One creative's own page: everything about it, editable, and the way back to all of them. */}
              <Link
                href={stepHref('review')}
                className="inline-flex items-center gap-1.5 self-start rounded-full border border-pp-outline-variant/45 bg-card px-4 py-2 text-xs font-semibold text-pp-primary shadow-sm transition-colors hover:bg-pp-primary-fixed sm:text-sm"
                data-testid="ad-studio-review-back"
              >
                <ArrowRight className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
                {t('review.back')}
              </Link>
              {reviewItem.kind === 'image' || reviewItem.kind === 'images' ? (
              <ImageStudio
                focusConceptId={reviewItem.kind === 'image' ? reviewItem.conceptId : undefined}
                orgId={orgId}
                projectId={projectId}
                briefId={selected.id}
                briefName={selected.name}
                advertiser={brandKit.brandName || selected.name}
                language={selected.language}
                initialConcepts={selected.imageConcepts}
                initialImages={images}
                imagesAvailable={imagesAvailable}
                textAvailable={providers.text !== null}
                imagesLeftToday={Math.max(0, settings.dailyImages - usageToday.images)}
                canExport={canExport}
                destinations={{
                  meta: Boolean(exportDestinations?.meta.available),
                  google_ads: Boolean(exportDestinations?.google_ads.available),
                }}
                exports={imageExports}
                linkUrl={selected.landingPageUrl}
                demoConfig={{
                  access: demoAccessLoaded,
                  canEdit: canEditBrand,
                  recordings: demoRecordings.slice(0, 5).map(toAdStudioDemoRecordingView),
                  recordingAvailable: providers.text !== null && vault !== null,
                }}
              />
              ) : null}
              {reviewItem.kind === 'video' ? (
                <VideoStudio
                  orgId={orgId}
                  projectId={projectId}
                  briefId={selected.id}
                  scenes={selected.scenes}
                  format={selected.format}
                  language={selected.language}
                  initialClips={clips}
                  initialVideos={videos}
                  initialAudioSuggestions={selectedAudioSuggestions}
                  videoAvailable={videoAvailable}
                  videoSecondsLeft={Math.max(
                    0,
                    settings.dailyVideoSeconds - usageToday.videoSeconds,
                  )}
                  videoCopy={selected.videoCopy}
                  voice={selected.voice}
                  videoSettings={selected.videoSettings}
                  narrationMode={selected.narrationMode}
                  effectiveNarrationMode={selected.effectiveNarrationMode}
                  advertiser={brandKit.brandName || selected.name}
                  textAvailable={providers.text !== null}
                  linkUrl={selected.landingPageUrl}
                  initialSitePages={selected.sitePages}
                  demoConfig={{
                    access: demoAccessLoaded,
                    canEdit: canEditBrand,
                    recordings: demoRecordings.slice(0, 5).map(toAdStudioDemoRecordingView),
                    recordingAvailable: providers.text !== null && vault !== null,
                    vaultAvailable: vault !== null,
                  }}
                />
              ) : null}
              {reviewItem.kind === 'search' ? (
              <div className="rounded-3xl border border-pp-outline-variant/40 bg-card p-4 shadow-pp-candy sm:p-5">
                <SearchAdEditor
                  orgId={orgId}
                  projectId={projectId}
                  briefId={selected.id}
                  initial={selected.searchAd}
                  keywordCount={selected.searchKeywords?.keywords.length ?? 0}
                  keywordsHref={`${stepHref('plan')}&open=keywords`}
                  linkUrl={selected.landingPageUrl}
                  advertiser={brandKit.brandName || selected.name}
                  aiAvailable={providers.text !== null}
                />
              </div>
              ) : null}
            </>
          ) : null}

          {activeStep === 'publish' ? (
            <>
              <PublishPanel
                orgId={orgId}
                projectId={projectId}
                briefId={selected.id}
                briefName={selected.name}
                defaultLink={selected.landingPageUrl ?? ''}
                defaultPrimaryText={selected.objective}
                metaTargeting={selected.metaTargeting}
                language={selected.language}
                businessName={brandKit.brandName || selected.name}
                creatives={publishCreatives}
                destinations={{
                  meta: Boolean(exportDestinations?.meta.available),
                  google_ads: Boolean(exportDestinations?.google_ads.available),
                }}
                canPublish={canExport}
                published={publishedAds}
                connectionsHref={`/${locale}/orgs/${orgId}/connections?${new URLSearchParams({ projectId, returnTo: `/${locale}/orgs/${orgId}/projects/${projectId}/ad-studio?brief=${selected.id}&step=publish` }).toString()}`}
                metaConnectHref={
                  canConnectAccounts
                    ? metaConnectHref({
                        orgId,
                        projectId,
                        locale,
                        returnTo: `/${locale}/orgs/${orgId}/projects/${projectId}/ad-studio?brief=${selected.id}&step=publish`,
                      })
                    : null
                }
              />
              {exportDestinations ? (
                <details className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-4 py-3.5 text-sm font-semibold transition-colors hover:bg-pp-surface-container-low/60 sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span>{t('stepper.publish.libraryUploads')}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="border-t border-border/50 p-4 sm:p-5">
                    <ExportPanel
                      orgId={orgId}
                      projectId={projectId}
                      briefId={selected.id}
                      video={exportableVideo}
                      destinations={{
                        meta: exportDestinations.meta.available
                          ? {
                              available: true,
                              credentialName: exportDestinations.meta.credentialName,
                            }
                          : { available: false, reason: exportDestinations.meta.reason },
                        youtube: exportDestinations.youtube.available
                          ? {
                              available: true,
                              credentialName: exportDestinations.youtube.credentialName,
                            }
                          : { available: false, reason: exportDestinations.youtube.reason },
                      }}
                      exports={videoExports}
                      canExport={canExport}
                      defaultTitle={selected.name}
                      defaultDescription={selected.objective}
                      resourcesHref={`/orgs/${orgId}/connections?projectId=${projectId}`}
                    />
                  </div>
                </details>
              ) : null}
              {canEditBrand ? (
                <details className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy" data-testid="ad-studio-share-shortcut">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-4 py-3.5 text-sm font-semibold transition-colors hover:bg-pp-surface-container-low/60 sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span>{tShare('shortcut')}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="border-t border-border/50 p-4 sm:p-5">
                    <ShareLinksPanel
                      orgId={orgId}
                      projectId={projectId}
                      briefs={[{ id: selected.id, name: selected.name }]}
                      initialLinks={shareLinks}
                      defaultBriefId={selected.id}
                      defaultIncludeDrafts
                      defaultIncludeResults={false}
                    />
                  </div>
                </details>
              ) : null}
              {clientRequests.feedback.length > 0 || clientRequests.proposals.length > 0 || pendingAudioSuggestions.length > 0 ? (
                <details
                  className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy"
                  data-testid="ad-studio-publish-client-requests"
                >
                  <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 rounded-3xl px-4 py-3.5 text-sm font-semibold transition-colors hover:bg-pp-surface-container-low/60 sm:px-5 [&::-webkit-details-marker]:hidden">
                    <span>{tRequests('title')}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="border-t border-border/50 p-4 sm:p-5">
                    <ClientRequestsPanel
                      orgId={orgId}
                      projectId={projectId}
                      projectName={project.name}
                      briefs={briefs.map((brief) => ({ id: brief.id, name: brief.name }))}
                      initialFeedback={clientRequests.feedback}
                      initialProposals={clientRequests.proposals}
                      audioSuggestions={audioSuggestions}
                      shareLinks={shareLinks}
                      canCreateShareLink={canEditBrand}
                      aiAvailable={providers.text !== null}
                    />
                  </div>
                </details>
              ) : null}
            </>
          ) : null}

          <nav
            className="sticky bottom-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-full border border-pp-outline-variant/45 bg-card/95 p-2 shadow-pp-candy backdrop-blur"
            aria-label={t('stepper.footerLabel')}
            data-testid="ad-studio-step-footer"
          >
            {previousStep ? (
              <Link
                href={stepHref(previousStep.id)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-pp-primary/25 bg-pp-primary-fixed/60 px-4 text-xs font-semibold text-pp-primary transition-colors hover:bg-pp-primary-fixed sm:h-11 sm:px-5 sm:text-sm"
              >
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                {t('stepper.back', { step: previousStep.label })}
              </Link>
            ) : (
              <span />
            )}
            {nextStep && nextStep.state !== 'locked' ? (
              <Link
                href={stepHref(nextStep.id)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-glow transition-transform hover:bg-primary/90 active:scale-95 sm:h-11 sm:px-6 sm:text-sm"
              >
                {t('stepper.next', { step: nextStep.label })}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            ) : nextStep ? (
              <span className="px-3 text-xs text-muted-foreground">{nextStep.hint}</span>
            ) : null}
          </nav>
        </ClaimSourcesProvider>
        </BrandLogoProvider>
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          {pendingAudioSuggestions.length > 0 ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3"
              role="status"
              data-testid="ad-studio-hub-pending-audio-banner"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-warning/20 text-warning">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{tVideoVersions('pendingBannerTitle')}</p>
                  <p className="text-xs text-muted-foreground">
                    {tVideoVersions('pendingBannerCount', { count: pendingAudioSuggestions.length })}
                  </p>
                </div>
              </div>
              <Link
                href={`${base}?brief=${encodeURIComponent(pendingAudioSuggestions[0].briefId)}&step=review&item=video#video-versions`}
                className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {tVideoVersions('pendingBannerCta')}
              </Link>
            </div>
          ) : null}
          <AdStudioAdsHub
            orgId={orgId}
            projectId={projectId}
            studioHref={base}
            knownSite={knownSite}
            canShare={canEditBrand}
            briefs={briefs.map((brief): AdStudioListBrief => ({
              id: brief.id,
              name: brief.name,
              objective: brief.objective,
              format: brief.format,
              language: brief.language,
              status: brief.status,
              host: displayHost(brief.landingPageUrl),
              scenes: brief.scenes.map((scene) => ({ id: scene.id, durationSeconds: scene.durationSeconds })),
              hasPlan: Boolean(brief.plan),
              imageConceptCount: brief.imageConcepts.length,
              hasSearchAd: Boolean(
                brief.searchAd &&
                  (brief.searchAd.headlines.some((line) => Boolean(line.trim())) ||
                    brief.searchAd.descriptions.some((line) => Boolean(line.trim()))),
              ),
              keywordCount: brief.searchKeywords?.keywords.length ?? 0,
              lastChangedOn: brief.lastChangedOn,
            }))}
          />
          {canEditBrand && briefs.length > 0 ? (
            <details
              className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy"
              data-testid="ad-studio-hub-share-drawer"
              open={requestedSection === 'share' || undefined}
            >
              <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 rounded-3xl px-4 py-3.5 transition-colors hover:bg-pp-surface-container-low/60 [&::-webkit-details-marker]:hidden">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pp-primary-fixed text-pp-primary">
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 text-start">
                    <p className="font-pp-display text-sm font-bold text-foreground">{tShare('title')}</p>
                    <p className="line-clamp-1 text-xs text-muted-foreground">{tShare('intro')}</p>
                  </div>
                </div>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <div className="border-t border-border/50 p-4">
                <ShareLinksPanel
                  orgId={orgId}
                  projectId={projectId}
                  briefs={briefs.map((brief) => ({ id: brief.id, name: brief.name }))}
                  initialLinks={shareLinks}
                  defaultIncludeDrafts
                  defaultIncludeResults={false}
                />
              </div>
            </details>
          ) : null}
          <details
            className="group rounded-3xl border border-pp-outline-variant/40 bg-card shadow-pp-candy"
            data-testid="ad-studio-client-requests-drawer"
            open={
              requestedSection === 'requests' ||
              pendingAudioSuggestions.length > 0 ||
              clientRequests.feedback.some((item) => item.status === 'open' || item.status === 'proposed' || item.status === 'applied') ||
              clientRequests.proposals.some((proposal) => proposal.status === 'pending' || proposal.status === 'applied')
            }
          >
            <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 rounded-3xl px-4 py-3.5 transition-colors hover:bg-pp-surface-container-low/60 [&::-webkit-details-marker]:hidden">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pp-primary-fixed text-pp-primary">
                  <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 text-start">
                  <p className="font-pp-display text-sm font-bold text-foreground">{tRequests('title')}</p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">
                    {tRequests('summaryToggle', {
                      openCount: clientRequests.feedback.filter((item) => item.status === 'open' || item.status === 'proposed').length,
                      pendingCount: clientRequests.proposals.filter((proposal) => proposal.status === 'pending').length,
                    })}
                  </p>
                </div>
              </div>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="border-t border-border/50 p-4">
              <ClientRequestsPanel
                orgId={orgId}
                projectId={projectId}
                projectName={project.name}
                briefs={briefs.map((brief) => ({ id: brief.id, name: brief.name }))}
                initialFeedback={clientRequests.feedback}
                initialProposals={clientRequests.proposals}
                audioSuggestions={audioSuggestions}
                shareLinks={shareLinks}
                canCreateShareLink={canEditBrand}
                aiAvailable={providers.text !== null}
              />
            </div>
          </details>
        </div>
      )}

      {/* Studio-wide settings, brand kit and AI usage collapse behind a thumb-friendly drawer on every screen. */}
      <details className="group rounded-3xl" data-testid="ad-studio-admin-details">
        <summary className="flex cursor-pointer list-none select-none items-center justify-between gap-3 rounded-3xl border border-pp-outline-variant/40 bg-card px-4 py-3.5 shadow-pp-candy transition-colors hover:border-pp-primary/40 [&::-webkit-details-marker]:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pp-primary-fixed text-pp-primary">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 text-start">
              <p className="font-pp-display text-sm font-bold text-foreground">{t('admin.collapsed')}</p>
              <p className="line-clamp-1 text-xs text-muted-foreground">{t('list.adminHint')}</p>
            </div>
          </div>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="mt-4 flex flex-col gap-4">
          <BrandKitPanel orgId={orgId} projectId={projectId} initial={brandKit} canEdit={canEditBrand} logoUrl={logoUrl} />
        <MediaGalleryPanel orgId={orgId} projectId={projectId} briefId={selected?.id} />
        <DemoAccessPanel
          orgId={orgId}
          projectId={projectId}
          access={demoAccessLoaded}
          canEdit={canEditBrand}
          recordings={demoRecordings.slice(0, 5).map(toAdStudioDemoRecordingView)}
          recordingAvailable={providers.text !== null && vault !== null}
        />
        <AdStudioAdminPanel
          orgId={orgId}
          projectId={projectId}
          canConfigure={canConfigure}
          textModel={providers.text}
          videoConfigured={providers.videoConfigured}
          keywordData={keywordData}
          storage={storage}
          ffmpegAvailable={ffmpegAvailable}
          limits={{
            dailyTextGenerations: settings.dailyTextGenerations,
            dailyVideoSeconds: settings.dailyVideoSeconds,
            dailyImages: settings.dailyImages,
          }}
          videoQa={settings.videoQa}
          imageSize={settings.imageSize}
          videoBrandBanner={settings.videoBrandBanner}
          usageToday={usageToday}
          recentUsage={recentUsage.map((row) => ({
            id: row.id,
            kind: row.kind,
            provider: row.provider,
            model: row.model,
            units: row.units,
            outcome: row.outcome,
            failureReason: row.failure_reason ?? null,
            occurredOn: row.occurred_on,
          }))}
        />
        </div>
      </details>
    </div>
  );
}
