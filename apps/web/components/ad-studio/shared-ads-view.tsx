'use client';

import * as React from 'react';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { AdShareAudioSuggestionView, AdShareFeedbackItem } from '@growthos/shared';
import { Eye, Film, LinkIcon, Mic, Sparkles } from 'lucide-react';
import { formatShareDate, type SharedAdsPage, type SharedBriefAds, type SharedImageAd } from '@/lib/ad-studio/share-view';
import { AdPlacementPreview, IMAGE_PLACEMENTS, imageForPlacement, type AdPlacement } from './ad-placement-preview';
import { BrandLogoProvider } from './brand-logo';
import { SearchResultPreview } from './search-result-preview';
import {
  SharedBriefFeedbackBar,
  SharedGeneralRequestSection,
  SharedResultsSection,
} from './shared-ads-feedback';
import {
  SharedAudioEditor,
  SubmittedAudioSuggestionsList,
  type SharedVideoAdWithAudio,
} from './shared-audio-editor';

export type SharedAdsPageWithAudio = SharedAdsPage & {
  allowAudioSuggestions?: boolean;
  audioSuggestions?: AdShareAudioSuggestionView[];
};

/** The placements an idea has its own image for; every image placement when it has none exactly. */
export function sharedImagePlacements(byFormat: SharedImageAd['byFormat']): readonly AdPlacement[] {
  const exact = IMAGE_PLACEMENTS.filter((placement) => imageForPlacement(byFormat, placement)?.exact);
  return exact.length ? exact : IMAGE_PLACEMENTS;
}

function BriefMetaCard({ brief }: { brief: SharedBriefAds }): React.ReactElement | null {
  const t = useTranslations('AdShare.public');
  if (!brief.draftMeta) return null;
  const { objective, productDescription, audienceSummary, keywords } = brief.draftMeta;
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/25 p-5 text-xs leading-relaxed"
      data-testid="shared-brief-meta"
      dir="auto"
    >
      {objective ? (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">{t('metaObjectiveLabel')}</span>
          <p className="text-sm font-medium text-foreground">{objective}</p>
        </div>
      ) : null}
      {productDescription ? <p className="text-muted-foreground">{productDescription}</p> : null}
      {audienceSummary || keywords.length > 0 ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {audienceSummary ? (
            <span className="rounded-full border border-border/60 bg-card px-3 py-1 text-[11px] font-medium text-foreground shadow-xs">
              {t('metaAudienceLabel')} {audienceSummary}
            </span>
          ) : null}
          {keywords.length > 0 ? (
            <span className="rounded-full border border-border/60 bg-card px-3 py-1 text-[11px] font-medium text-foreground shadow-xs">
              {t('metaKeywordsLabel')} {keywords.slice(0, 6).join(', ')}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function BriefCreatives({
  brief,
  advertiser,
  spotlight,
  allowAudioSuggestions,
  audioSuggestions,
  onOpenAudioEditor,
}: {
  brief: SharedBriefAds;
  advertiser: string;
  spotlight: boolean;
  allowAudioSuggestions: boolean;
  audioSuggestions: readonly AdShareAudioSuggestionView[];
  onOpenAudioEditor: (briefId: string) => void;
}): React.ReactElement {
  const t = useTranslations('AdShare.public');
  const tf = useTranslations('AdStudio.images.format');
  const tAudio = useTranslations('AdStudio.sharedAudioEditor');

  const videoWithAudio = brief.video as SharedVideoAdWithAudio | null;
  const canSuggestAudio = Boolean(allowAudioSuggestions && videoWithAudio?.videoId);

  const videoCard = videoWithAudio ? (
    <article
      className={
        spotlight
          ? 'flex w-full max-w-[440px] flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4 shadow-md sm:p-5'
          : 'flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-shadow hover:shadow-md'
      }
      data-testid="shared-video"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{t('video', { seconds: Math.round(videoWithAudio.durationSeconds) })}</h3>
      </div>
      <AdPlacementPreview
        copy={videoWithAudio.copy}
        media={{ kind: 'video', src: videoWithAudio.src, vertical: videoWithAudio.vertical, label: t('videoLabel', { name: brief.name }) }}
        advertiser={advertiser}
        linkUrl={brief.landingPageUrl}
      />
      {canSuggestAudio ? (
        <div className="flex flex-col gap-3 pt-1">
          <button
            type="button"
            onClick={() => onOpenAudioEditor(brief.id)}
            data-testid={`shared-open-audio-editor-${brief.id}`}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 text-xs font-semibold text-primary transition hover:bg-primary/15"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            {tAudio('openButton')}
          </button>
          <SubmittedAudioSuggestionsList
            items={audioSuggestions}
            currentVideoId={videoWithAudio.videoId}
            showEmpty={false}
            testId={`shared-video-audio-suggestions-${brief.id}`}
          />
        </div>
      ) : null}
    </article>
  ) : null;

  const imageCards = brief.images.map((idea) =>
    Object.keys(idea.byFormat).length > 0 ? (
      <article
        key={idea.conceptId}
        className={
          spotlight
            ? 'flex w-full max-w-[440px] flex-col gap-3 rounded-2xl border border-border/70 bg-card p-4 shadow-md sm:p-5'
            : 'flex flex-col gap-2.5 rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-shadow hover:shadow-md'
        }
        data-testid="shared-image"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">{t('idea', { index: idea.index })}</h3>
          {idea.isDraft ? (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {t('draftVersionBadge')}
            </span>
          ) : null}
        </div>
        <AdPlacementPreview
          copy={idea.copy}
          media={{ kind: 'image', byFormat: idea.byFormat, alt: idea.copy?.headline || t('idea', { index: idea.index }) }}
          advertiser={advertiser}
          linkUrl={brief.landingPageUrl}
          placements={sharedImagePlacements(idea.byFormat)}
        />
      </article>
    ) : (
      <article
        key={idea.conceptId}
        className="flex w-full max-w-[440px] flex-col gap-2.5 rounded-2xl border border-dashed border-primary/35 bg-card p-4 shadow-sm"
        data-testid="shared-image-draft"
        dir="auto"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t('idea', { index: idea.index })}</h3>
          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-semibold text-primary">
            {t('conceptPreviewBadge')}
          </span>
        </div>
        {idea.headline || idea.copy?.headline ? (
          <p className="text-sm font-bold text-foreground">{idea.headline || idea.copy?.headline}</p>
        ) : null}
        {idea.copy?.primaryText ? <p className="text-xs leading-relaxed text-foreground/90">{idea.copy.primaryText}</p> : null}
        {idea.visualPrompt ? (
          <p className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">{t('plannedVisualLabel')} </span>
            {idea.visualPrompt}
          </p>
        ) : null}
        {idea.plannedFormats && idea.plannedFormats.length > 0 ? (
          <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
            <span>{t('plannedFormatsLabel')}</span>
            {idea.plannedFormats.map((fmt) => (
              <span key={fmt} className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
                {tf(fmt)}
              </span>
            ))}
          </div>
        ) : null}
      </article>
    ),
  );

  if (spotlight) {
    return (
      <div className="flex w-full justify-center rounded-2xl border border-border/60 bg-gradient-to-b from-muted/35 to-muted/10 p-4 sm:p-6">
        {videoCard ?? imageCards}
      </div>
    );
  }

  const count = (brief.video ? 1 : 0) + brief.images.length;
  const gridCols = count === 2 || count === 4 ? 'grid gap-6 md:grid-cols-2' : 'grid gap-6 sm:grid-cols-2 lg:grid-cols-3';
  return (
    <div className={gridCols}>
      {videoCard}
      {imageCards}
    </div>
  );
}

/**
 * What the client sees through a share link: the brand, then each shared ad's finished image ideas
 * and video, drawn in the platform mock-ups with their copy. Read-only - no studio controls.
 */
export function SharedAdsView({ page }: { page: SharedAdsPageWithAudio }): React.ReactElement {
  const t = useTranslations('AdShare.public');
  const locale = useLocale();
  const [feedback, setFeedback] = useState<AdShareFeedbackItem[]>(() => {
    return page.feedback ?? [];
  });
  const [audioSuggestions, setAudioSuggestions] = useState<AdShareAudioSuggestionView[]>(() => {
    return page.audioSuggestions ?? [];
  });
  const [activeAudioEditorBriefId, setActiveAudioEditorBriefId] = useState(null as string | null);
  const allowFeedback = Boolean(page.allowFeedback && page.token);
  const allowAudioSuggestions = Boolean(page.allowAudioSuggestions === true && page.token);
  function appendFeedback(item: AdShareFeedbackItem): void {
    setFeedback((prev) => (prev.some((existing) => existing.id === item.id) ? prev : [...prev, item]));
  }
  function appendAudioSuggestion(item: AdShareAudioSuggestionView): void {
    setAudioSuggestions((prev) => [item, ...prev.filter((existing) => existing.id !== item.id)]);
  }
  const activeAudioBrief =
    allowAudioSuggestions && activeAudioEditorBriefId
      ? page.briefs.find(
          (brief) =>
            brief.id === activeAudioEditorBriefId && Boolean((brief.video as SharedVideoAdWithAudio | null)?.videoId),
        ) ?? null
      : null;
  const brand = page.brandName.trim();
  const isPrePublishView = Boolean(page.includeDrafts || page.includeResults === false);
  const hasCampaignDrafts = Boolean(page.campaignDrafts && page.campaignDrafts.length > 0);

  return (
    <BrandLogoProvider url={page.logoSrc}>
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_hsl(var(--primary)/0.08),_transparent_52%),linear-gradient(to_bottom,_hsl(var(--background)),_hsl(var(--muted)/0.3))]">
        <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:py-10" data-testid="shared-ads">
          <header className="overflow-hidden rounded-3xl border border-border/70 bg-card/95 shadow-sm backdrop-blur-sm">
            <div className="h-1.5 w-full bg-gradient-to-r from-primary via-violet-500 to-indigo-400" aria-hidden="true" />
            <div className="flex flex-col items-center gap-4 px-6 py-7 text-center sm:px-10 sm:py-8">
              {page.logoSrc ? (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border/60 bg-white p-1.5 shadow-md">
                  <img src={page.logoSrc} alt={brand || t('logoAlt')} className="h-full w-full rounded-xl object-contain" />
                </div>
              ) : null}
              <div className="flex flex-col items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl" dir="auto">
                  {brand ? t('titleWithBrand', { brand }) : t('title')}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{t('intro')}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <p className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/60 px-3.5 py-1 text-xs font-medium text-muted-foreground">
                  <Eye className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {t('viewOnly', { date: formatShareDate(locale, page.expiresOn) })}
                </p>
                {(page.revisionNumber ?? 1) > 1 || page.revisionNote ? (
                  <p
                    className="inline-flex flex-wrap items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary"
                    data-testid="shared-ads-revision"
                  >
                    <span>{t('revisionBadge', { revision: page.revisionNumber ?? 1 })}</span>
                    {page.revisionNote ? <span className="text-foreground/80">· {page.revisionNote}</span> : null}
                  </p>
                ) : null}
              </div>
              {isPrePublishView ? (
                <div
                  className="flex max-w-2xl flex-col items-center gap-1 rounded-2xl border border-primary/20 bg-primary/[0.05] px-5 py-3 text-xs"
                  data-testid="shared-ads-prepublish-banner"
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('prePublishBannerTitle')}
                  </span>
                  <p className="leading-relaxed text-muted-foreground">{t('prePublishBannerBody')}</p>
                </div>
              ) : null}
            </div>
          </header>

          {page.includeResults && page.results ? (
            <SharedResultsSection
              results={page.results}
              allowFeedback={allowFeedback}
              token={page.token}
              feedback={feedback}
              onSubmitted={appendFeedback}
            />
          ) : null}

          {page.briefs.length === 0 && !(page.includeResults && page.results) && !hasCampaignDrafts ? (
            <p
              className="rounded-3xl border border-dashed border-border bg-card/80 p-10 text-center text-sm text-muted-foreground shadow-xs"
              data-testid="shared-ads-empty"
            >
              {t('empty')}
            </p>
          ) : (
            page.briefs.map((brief) => {
              const creativeCount = (brief.video ? 1 : 0) + brief.images.length;
              const isSpotlight = creativeCount === 1;
              const advertiser = brand || brief.name;
              const feedbackBar = (
                <SharedBriefFeedbackBar
                  briefId={brief.id}
                  allowFeedback={allowFeedback}
                  token={page.token}
                  feedback={feedback}
                  onSubmitted={appendFeedback}
                />
              );
              const extras = (
                <>
                  {brief.scenes && brief.scenes.length > 0 ? (
                    <section
                      className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/20 p-4 sm:p-5"
                      data-testid="shared-video-storyboard"
                      dir="auto"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Film className="h-4 w-4 text-primary" aria-hidden="true" />
                        <h3 className="text-sm font-semibold">{t('storyboardHeading', { count: brief.scenes.length })}</h3>
                      </div>
                      {brief.videoCopyDraft && (brief.videoCopyDraft.headline || brief.videoCopyDraft.primaryText) ? (
                        <div className="rounded-xl border border-border/60 bg-card p-3.5 text-xs">
                          {brief.videoCopyDraft.headline ? <p className="font-semibold text-foreground">{brief.videoCopyDraft.headline}</p> : null}
                          {brief.videoCopyDraft.primaryText ? <p className="mt-1 text-muted-foreground">{brief.videoCopyDraft.primaryText}</p> : null}
                        </div>
                      ) : null}
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {brief.scenes.map((scene) => (
                          <article
                            key={scene.id}
                            className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card p-3.5 text-xs shadow-xs"
                            data-testid="shared-scene-card"
                          >
                            <span className="font-semibold text-foreground">{t('sceneHeading', { index: scene.index, seconds: Math.round(scene.durationSeconds) })}</span>
                            {scene.clipSrc ? (
                              <video
                                controls
                                playsInline
                                preload="metadata"
                                src={scene.clipSrc}
                                aria-label={t('sceneVideoLabel', { index: scene.index })}
                                className="aspect-video w-full rounded-lg bg-black object-contain"
                              />
                            ) : null}
                            {scene.narration ? (
                              <p className="text-foreground/90">
                                <span className="font-semibold text-foreground">{t('sceneNarrationLabel')} </span>
                                {scene.narration}
                              </p>
                            ) : null}
                            {scene.onScreenText ? (
                              <p className="text-muted-foreground">
                                <span className="font-semibold text-foreground">{t('sceneOverlayLabel')} </span>
                                {scene.onScreenText}
                              </p>
                            ) : null}
                            {!scene.clipSrc && scene.visualPrompt ? (
                              <p className="text-muted-foreground">
                                <span className="font-semibold text-foreground">{t('sceneVisualLabel')} </span>
                                {scene.visualPrompt}
                              </p>
                            ) : null}
                          </article>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {brief.searchAd ? (
                    <article
                      className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/20 p-4 sm:p-5"
                      data-testid="shared-search-ad"
                    >
                      <h3 className="text-sm font-semibold">{t('searchAdHeading')}</h3>
                      <SearchResultPreview
                        headlines={brief.searchAd.headlines}
                        descriptions={brief.searchAd.descriptions}
                        path1={brief.searchAd.path1}
                        path2={brief.searchAd.path2}
                        linkUrl={brief.landingPageUrl}
                        advertiser={advertiser}
                      />
                    </article>
                  ) : null}
                </>
              );

              return (
                <section
                  key={brief.id}
                  className="overflow-hidden rounded-3xl border border-border/70 bg-card/95 shadow-sm"
                  aria-labelledby={`shared-brief-${brief.id}`}
                  data-testid="shared-brief"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/25 px-5 py-4 sm:px-7">
                    <h2 id={`shared-brief-${brief.id}`} className="text-lg font-bold tracking-tight text-foreground sm:text-xl" dir="auto">
                      {brief.name}
                    </h2>
                    {brief.isPrePublishDraft || isPrePublishView ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
                        data-testid="shared-brief-prepublish-badge"
                      >
                        {t('prePublishBadge')}
                      </span>
                    ) : null}
                  </div>

                  {isSpotlight ? (
                    <div className="flex flex-col gap-6 p-5 sm:p-7">
                      <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
                        <div className="lg:col-span-7">
                          <BriefCreatives
                            brief={brief}
                            advertiser={advertiser}
                            spotlight
                            allowAudioSuggestions={allowAudioSuggestions}
                            audioSuggestions={audioSuggestions.filter((item) => item.briefId === brief.id)}
                            onOpenAudioEditor={setActiveAudioEditorBriefId}
                          />
                        </div>
                        <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:col-span-5">
                          <BriefMetaCard brief={brief} />
                          {feedbackBar}
                        </div>
                      </div>
                      {extras}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-6 p-5 sm:p-7">
                      <BriefMetaCard brief={brief} />
                      {creativeCount > 0 ? (
                        <BriefCreatives
                          brief={brief}
                          advertiser={advertiser}
                          spotlight={false}
                          allowAudioSuggestions={allowAudioSuggestions}
                          audioSuggestions={audioSuggestions.filter((item) => item.briefId === brief.id)}
                          onOpenAudioEditor={setActiveAudioEditorBriefId}
                        />
                      ) : null}
                      {extras}
                      {feedbackBar}
                    </div>
                  )}
                </section>
              );
            })
          )}

          {page.campaignDrafts && page.campaignDrafts.length > 0 ? (
            <section className="flex flex-col gap-4 rounded-3xl border border-border/70 bg-card/95 p-5 shadow-sm sm:p-7" data-testid="shared-campaign-drafts" dir="auto">
              <h2 className="border-b border-border/60 pb-3 text-lg font-bold">{t('campaignDraftsHeading')}</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {page.campaignDrafts.map((draft) => (
                  <article key={draft.targetId} className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{draft.campaignName}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-semibold text-primary">
                          {draft.platform === 'meta' ? t('campaignDraftPlatformMeta') : t('campaignDraftPlatformGoogle')}
                        </span>
                        <span className="rounded-full bg-card px-2.5 py-0.5 text-muted-foreground tabular-nums">
                          {t('campaignDraftDailyBudget', { budget: draft.dailyBudgetUsd })}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-2">
                      {draft.ads.map((ad, idx) =>
                        draft.platform === 'google_ads' ? (
                          <SearchResultPreview
                            key={`${draft.targetId}-${idx}`}
                            headlines={ad.headlines && ad.headlines.length > 0 ? ad.headlines : [ad.headline]}
                            descriptions={ad.descriptions && ad.descriptions.length > 0 ? ad.descriptions : [ad.primaryText]}
                            path1=""
                            path2=""
                            linkUrl={ad.linkUrl}
                            advertiser={brand || draft.campaignName}
                          />
                        ) : (
                          <div key={`${draft.targetId}-${idx}`} className="flex flex-col gap-1 rounded-xl border border-border/70 bg-card p-3 text-xs">
                            <span className="font-semibold text-foreground">{ad.headline}</span>
                            {ad.primaryText ? <p className="text-foreground/90">{ad.primaryText}</p> : null}
                            {ad.description ? <p className="text-muted-foreground">{ad.description}</p> : null}
                            {ad.audience ? <span className="text-[11px] text-muted-foreground">{ad.audience}</span> : null}
                          </div>
                        ),
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <SharedGeneralRequestSection
            allowFeedback={allowFeedback}
            token={page.token}
            feedback={feedback}
            onSubmitted={appendFeedback}
          />
        </main>
      </div>
      {activeAudioBrief && activeAudioBrief.video && page.token ? (
        <SharedAudioEditor
          token={page.token}
          briefId={activeAudioBrief.id}
          briefName={activeAudioBrief.name}
          video={activeAudioBrief.video as SharedVideoAdWithAudio}
          existingSuggestions={audioSuggestions.filter((item) => item.briefId === activeAudioBrief.id)}
          onSubmitted={appendAudioSuggestion}
          onClose={() => setActiveAudioEditorBriefId(null)}
        />
      ) : null}
    </BrandLogoProvider>
  );
}

/** The one page for an unknown, revoked or expired link: says nothing about which. */
export function SharedAdsInactive(): React.ReactElement {
  const t = useTranslations('AdShare.public');
  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,_hsl(var(--primary)/0.07),_transparent_55%)] px-6">
      <main
        className="flex max-w-md flex-col items-center gap-3 rounded-3xl border border-border/70 bg-card p-8 text-center shadow-sm"
        data-testid="shared-ads-inactive"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <LinkIcon className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="text-xl font-bold">{t('inactiveTitle')}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">{t('inactiveBody')}</p>
      </main>
    </div>
  );
}
