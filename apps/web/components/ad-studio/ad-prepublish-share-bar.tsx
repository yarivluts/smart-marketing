'use client';

import * as React from 'react';
import { ChevronDown, Mic, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { ShareLinksPanel, type ShareLinkRow } from './share-links-panel';

export interface AdPrepublishShareBarProps {
  orgId: string;
  projectId: string;
  briefId: string;
  briefName: string;
  initialLinks: ShareLinkRow[];
  defaultOpen?: boolean;
}

/**
 * Always-accessible pre-publication sharing bar for an open ad: lets managers generate and manage
 * a read-only preview link (with draft concepts, scripts, scene clips, audio suggestions, and
 * client approval) at any stage before campaign launch.
 */
export function AdPrepublishShareBar({
  orgId,
  projectId,
  briefId,
  briefName,
  initialLinks,
  defaultOpen = false,
}: AdPrepublishShareBarProps): React.ReactElement {
  const t = useTranslations('AdShare.manage');
  const tShare = useTranslations('AdStudio.share');
  const [open, setOpen] = React.useState(defaultOpen);
  const [links, setLinks] = React.useState<ShareLinkRow[]>(initialLinks);
  const [defaultAllowAudio, setDefaultAllowAudio] = React.useState(true);
  const [toggling, setToggling] = React.useState(false);
  const [toggleError, setToggleError] = React.useState<'failed' | 'offline' | null>(null);

  React.useEffect(() => {
    setLinks(initialLinks);
  }, [initialLinks]);

  const activeBriefLink = React.useMemo(() => {
    return (
      links.find(
        (link) =>
          link.status === 'active' &&
          (link.briefIds === null || link.briefIds.includes(briefId)),
      ) ?? null
    );
  }, [links, briefId]);

  const audioSuggestionsOn = activeBriefLink
    ? activeBriefLink.allowAudioSuggestions === true
    : defaultAllowAudio;

  async function handleToggleAudioSuggestions(): Promise<void> {
    if (!activeBriefLink) {
      setDefaultAllowAudio((current) => !current);
      return;
    }
    const nextValue = !(activeBriefLink.allowAudioSuggestions === true);
    setToggleError(null);
    setToggling(true);
    try {
      const response = await fetch(
        `/api/orgs/${orgId}/projects/${projectId}/ad-studio/share-links/${encodeURIComponent(activeBriefLink.id)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ allowAudioSuggestions: nextValue }),
        },
      );
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { link: ShareLinkRow };
      setLinks((current) =>
        current.map((item) => (item.id === activeBriefLink.id ? body.link : item)),
      );
    } catch (error) {
      setToggleError(error instanceof TypeError ? 'offline' : 'failed');
    } finally {
      setToggling(false);
    }
  }

  return (
    <section
      className="flex flex-col overflow-hidden rounded-3xl border border-pp-outline-variant/45 bg-card shadow-pp-candy"
      data-testid="ad-prepublish-share-bar"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pp-primary-fixed text-pp-primary">
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-pp-display text-sm font-bold text-foreground">{t('prePublishBarTitle')}</p>
            <p className="text-xs text-muted-foreground">{t('prePublishBarHint')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={toggling}
            aria-pressed={audioSuggestionsOn}
            onClick={() => void handleToggleAudioSuggestions()}
            data-testid="ad-prepublish-audio-toggle"
            title={tShare('allowAudioSuggestionsHint')}
            className={cn(
              'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50',
              audioSuggestionsOn
                ? 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/15'
                : 'border-border bg-background text-muted-foreground hover:bg-muted',
            )}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {audioSuggestionsOn
                ? tShare('audioSuggestionsEnabled')
                : tShare('audioSuggestionsDisabled')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            data-testid="ad-prepublish-share-toggle"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-pp-primary/30 bg-pp-primary-fixed/70 px-4 text-xs font-semibold text-pp-primary transition-colors hover:bg-pp-primary-fixed"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{open ? t('prePublishBarClose') : t('prePublishBarOpen')}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
      {toggleError ? (
        <p
          role="alert"
          data-testid="ad-prepublish-audio-error"
          className="px-4 pb-3 text-xs text-destructive sm:px-5"
        >
          {toggleError === 'offline' ? t('audioToggleOffline') : t('audioToggleFailed')}
        </p>
      ) : null}
      {open ? (
        <div className="border-t border-border/50 p-4 sm:p-5">
          <ShareLinksPanel
            orgId={orgId}
            projectId={projectId}
            briefs={[{ id: briefId, name: briefName }]}
            initialLinks={links}
            defaultBriefId={briefId}
            defaultIncludeDrafts
            defaultIncludeResults={false}
            defaultAllowAudioSuggestions={defaultAllowAudio}
            onLinksChange={setLinks}
          />
        </div>
      ) : null}
    </section>
  );
}
