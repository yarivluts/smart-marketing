'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { normalizeSiteUrl, siteHost } from '@growthos/shared';
import { AlertTriangle, ArrowLeft, Check, ExternalLink, Eye, FileText, Globe, ImageIcon, Loader2, MapPin, Power, Send, UserRound, Megaphone, Package, Pause, Play, Plus, ShieldCheck, Sparkles, Target, Users, Wand2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Link } from '@/i18n/navigation';
import { waitingProposals, type GrowthActivityView, type GrowthLandingPageView, type GrowthPilotPageData, type GrowthProposalView, type GrowthTargetView } from '@/lib/growth-pilot/view';
import { growthTargetProgress, promotedTargets, targetActivity } from '@/lib/growth-pilot/progress';
import { useLocalDateTime } from '@/components/ad-studio/use-local-date-time';
import { isolate } from '@/lib/bidi';
import { formatBudget } from '@/lib/growth-pilot/money';
import { GrowthLandingView } from './landing-view';
import { GrowthPerformanceSection } from './performance-section';
import { GrowthPilotOverviewCard } from './pilot-overview';
import { useGrowthPilot } from './use-growth-pilot';
import type { GrowthPerformanceTotals } from '@growthos/shared';

const KIND_ICON = { product: Package, service: Megaphone, audience: Users } as const;
const SHORT = { dateStyle: 'short', timeStyle: 'short' } as const;
export { GROWTH_PILOT_POLL_MS, GROWTH_PILOT_STEP_MS } from './use-growth-pilot';

function failureKey(code: string | null): 'site' | 'slow' | 'looping' | 'blocked' | 'unreadable' | 'quota_exceeded' | 'nothing_found' | 'unavailable' | 'provider' {
  if (!code) return 'provider';
  if (code === 'site_blocked_url') return 'blocked';
  if (code === 'site_not_html' || code === 'site_empty_page') return 'unreadable';
  if (code === 'site_timeout') return 'slow';
  if (code === 'site_too_many_redirects') return 'looping';
  if (code.startsWith('site_')) return 'site';
  if (code === 'quota_exceeded' || code === 'nothing_found') return code;
  if (code === 'provider_billing' || code === 'not_configured') return 'unavailable';
  return 'provider';
}

const KNOWN_REASONS = ['quota_exceeded', 'provider_error', 'invalid_output', 'no_images', 'publish_failed', 'auth_failed', 'invalid_credential', 'account_action_required', 'meta_account_restricted', 'rejected', 'no_secret', 'rate_limited', 'refused', 'provider_billing', 'not_configured', 'upload_failed', 'cancelled', 'nothing_to_revise', 'platform_busy', 'timed_out', 'no_concepts', 'automation_stopped', 'meta_unavailable', 'platform_error'];

/** A stored failure code in plain words; an unknown code never reaches the screen. */
export function useReason(): (code: string | null | undefined) => string {
  const t = useTranslations('GrowthPilot.reasons');
  return (code) => t(code && KNOWN_REASONS.includes(code) ? (code as 'generic') : 'generic');
}

/** Country codes as names in the reader's language ("IL" -> "Israel"); a code the browser does not know stays as it is. */
function useCountryNames(): (codes: string[]) => string {
  const locale = useLocale();
  return (codes) => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(locale, { type: 'region' });
    } catch {
      names = null;
    }
    return codes.map((code) => { try { return names?.of(code) ?? code; } catch { return code; } }).join(', ');
  };
}

const EMAIL_PATTERN = /^(mailto:)?[^\s@/]+@[^\s@/]+\.[^\s@/]+$/i;

export function ErrorLine({ code, id, metaConnectHref, automationHref }: { code: string | null; id?: string; metaConnectHref?: string | null; automationHref?: string | null }): React.ReactElement | null {
  const t = useTranslations('GrowthPilot.errors');
  const tc = useTranslations('GrowthPilot.publish.status');
  if (!code) return null;
  const known = ['invalid_site', 'invalid_site_email', 'empty_request', 'quota_exceeded', 'provider_failed', 'ai_unavailable', 'not_pending', 'not_ready', 'not_found', 'invalid_budget', 'automation_stopped', 'meta_unavailable', 'offline', 'unauthorized', 'forbidden', 'not_changeable', 'video_unavailable', 'not_live', 'platform_failed'].includes(code);
  return (
    <p id={id} role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {t(known ? (code as 'generic') : 'generic')}
        {code === 'meta_unavailable' && metaConnectHref ? (
          <>
            {' '}
            <a href={metaConnectHref} className="font-semibold underline" data-testid="growth-pilot-error-connect-meta">
              {tc('connect')}
            </a>
          </>
        ) : null}
        {code === 'automation_stopped' && automationHref ? (
          <>
            {' '}
            <Link href={automationHref} className="font-semibold underline" data-testid="growth-pilot-error-open-automation">
              {t('automationOpen')}
            </Link>
          </>
        ) : null}
      </span>
    </p>
  );
}

/** The first screen: one input, the website. */
function StartScreen({ onStart, pending, error, onCancel, initialUrl = '' }: { onStart: (url: string) => void; pending: boolean; error: string | null; onCancel?: () => void; initialUrl?: string }): React.ReactElement {
  const t = useTranslations('GrowthPilot.start');
  const tf = useTranslations('GrowthPilot.failed');
  const [url, setUrl] = React.useState(initialUrl);
  const [mistake, setMistake] = React.useState<string | null>(null);
  // The one thing to do on this screen is type the website: put the cursor there so a newcomer can just type.
  const siteInput = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    siteInput.current?.focus();
    // A kept address is selected, so typing replaces it and a small typo can be fixed in place.
    siteInput.current?.select();
  }, []);
  const steps = [
    { key: 'read', icon: Globe },
    { key: 'propose', icon: Target },
    { key: 'build', icon: Wand2 },
    { key: 'watch', icon: Sparkles },
  ] as const;
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 py-6 text-center sm:py-12" data-testid="growth-pilot-start">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        {t('eyebrow')}
      </span>
      <h1 className="font-pp-display text-3xl font-bold tracking-tight [text-wrap:balance] sm:text-5xl">{t('title')}</h1>
      <p className="max-w-2xl text-base text-muted-foreground [text-wrap:balance]">{t('subtitle')}</p>
      <form
        className="flex w-full flex-col gap-2 rounded-3xl border border-border/60 bg-card p-2 shadow-soft-lg sm:flex-row sm:items-center"
        onSubmit={(event) => {
          event.preventDefault();
          // Pressing Enter again while the site is being sent must not start a second pilot.
          if (pending) return;
          // An email is the commonest wrong paste: say so at once instead of a round trip to a vague refusal.
          if (EMAIL_PATTERN.test(url.trim())) {
            setMistake('invalid_site_email');
            return;
          }
          // The same check the server makes: a word that is not an address ("my shop") is answered at once.
          if (!normalizeSiteUrl(url)) {
            setMistake('invalid_site');
            return;
          }
          setMistake(null);
          onStart(url);
        }}
      >
        <label className="flex min-w-0 flex-1 items-center gap-2 px-3">
          <Globe className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{t('label')}</span>
          <input
            ref={siteInput}
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            dir="ltr"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              setMistake(null);
            }}
            placeholder={t('placeholder')}
            aria-describedby={mistake ?? error ? 'growth-pilot-site-error growth-pilot-site-hint' : 'growth-pilot-site-hint'}
            aria-invalid={mistake ?? error ? true : undefined}
            className="h-12 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground/60"
            data-testid="growth-pilot-site-input"
          />
        </label>
        <button
          type="submit"
          disabled={pending || !url.trim()}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-7 text-base font-semibold text-primary-foreground shadow-glow transition hover:bg-primary/90 disabled:opacity-60"
          data-testid="growth-pilot-start-button"
        >
          {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-5 w-5" aria-hidden="true" />}
          {t('submit')}
        </button>
      </form>
      <p id="growth-pilot-site-hint" className="-mt-3 flex flex-col gap-1 text-xs text-muted-foreground">
        <span>{t('hint')}</span>
        <span>{t('noSite')}</span>
      </p>
      <ErrorLine code={mistake ?? error} id="growth-pilot-site-error" />
      <p data-testid="growth-pilot-safe-note" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
        {t('safe')}
      </p>
      <ol className="flex flex-wrap justify-center gap-2">
        {steps.map((step, index) => (
          <li key={step.key} className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">{index + 1}</span>
            <step.icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t(`steps.${step.key}`)}
          </li>
        ))}
      </ol>
      {onCancel ? (
        <p className="max-w-xl text-sm text-muted-foreground" data-testid="growth-pilot-start-over-note">
          {t('startOverNote')}
        </p>
      ) : null}
      {onCancel ? (
        <button type="button" onClick={onCancel} className="text-sm font-medium text-muted-foreground hover:text-foreground">
          {tf('back')}
        </button>
      ) : null}
    </section>
  );
}

/** While the site is read: what is happening, honestly - one moving bar, no invented progress. */
function AnalyzingCard({ host, error }: { host: string; error: string | null }): React.ReactElement {
  const t = useTranslations('GrowthPilot.analyzing');
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-3xl border border-border/60 bg-card p-6 shadow-soft" aria-busy="true" data-testid="growth-pilot-analyzing">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-pp-display text-lg font-semibold" role="status">
            {t('title', { host: isolate(host) })}
          </h2>
          <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full w-1/3 animate-growth-pilot-scan rounded-full bg-primary" />
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {(['pages', 'offerings', 'audiences', 'proposals'] as const).map((key) => (
          <li key={key} className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-muted-foreground">
            <Sparkles className="h-4 w-4 shrink-0 text-primary/70" aria-hidden="true" />
            {t(`items.${key}`)}
          </li>
        ))}
      </ul>
      <ErrorLine code={error} />
    </section>
  );
}

function FailedCard({ host, code, error, onRetry, onOther, pending }: { host: string; code: string | null; error: string | null; onRetry: () => void; onOther: () => void; pending: boolean }): React.ReactElement {
  const t = useTranslations('GrowthPilot');
  const kind = failureKey(code);
  // Trying the same address again cannot help when nothing was found or the address is private or has no text - offer only what can work.
  // When today's AI limit is gone a retry works from tomorrow, and the card would never clear without it, so the button stays and the text says when to press it.
  // 'unavailable' (our AI account was out of credit or switched off) is fixed on our side, so a retry must stay possible - without it the card is a dead end that never clears.
  const canRetry = kind === 'site' || kind === 'slow' || kind === 'provider' || kind === 'unavailable' || kind === 'quota_exceeded';
  const canUseOther = kind !== 'quota_exceeded';
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-3xl border border-warning/40 bg-card p-6 shadow-soft" data-testid="growth-pilot-failed">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <h2 className="font-pp-display text-lg font-semibold">{t('failed.title', { host: isolate(host) })}</h2>
          <p className="text-sm text-muted-foreground">{t(`failure.${failureKey(code)}`)}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {canRetry ? (
          <button type="button" onClick={onRetry} disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {t('failed.retry')}
          </button>
        ) : null}
        {canUseOther ? (
          <button type="button" onClick={onOther} className="inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-semibold hover:bg-muted">
            {t('failed.other')}
          </button>
        ) : null}
      </div>
      {/* A failed "Try again" (connection lost, signed out, limit used up) must say so - otherwise the button seems to do nothing. */}
      <ErrorLine code={error} />
    </section>
  );
}

export function KindChip({ kind }: { kind: GrowthTargetView['kind'] }): React.ReactElement {
  const t = useTranslations('GrowthPilot.kind');
  const Icon = KIND_ICON[kind];
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(kind)}
    </span>
  );
}

/** One proposal waiting for the person: approve, reject, or tell the AI what to change. */
export function ProposalCard({
  proposal,
  busy,
  onDecide,
  onRevise,
  studio,
  landing,
  host,
  metaConnectHref,
  canExecute = true,
  readOnly = false,
}: {
  proposal: GrowthProposalView;
  busy: boolean;
  onDecide: (action: 'approve' | 'reject', extra?: Record<string, unknown>) => void;
  onRevise: (text: string) => void;
  /** Where the Ad Studio lives for this project: ads previews and the link to edit them. */
  studio: { media: string; page: string };
  /** The landing page a `landing_page` proposal is about. */
  landing?: GrowthLandingPageView | null;
  host: string;
  /** Where to connect the Meta ad account, shown when the audience step is waiting for it. */
  metaConnectHref?: string | null;
  /** Whether the caller holds `automation.execute` — required by `/proposals/[proposalId]` to approve `publish` or `activate`. */
  canExecute?: boolean;
  /** Shown to someone who can see the pilot but not decide: no buttons. */
  readOnly?: boolean;
}): React.ReactElement | null {
  const t = useTranslations('GrowthPilot.waiting');
  const ta = useTranslations('GrowthPilot.ads');
  const ads = proposal.kind === 'ads';
  // New words proposed for a page that is already public: preview them, not the live words.
  const page = proposal.kind === 'landing_page' && landing ? (proposal.landingContent ? { ...landing, content: proposal.landingContent } : landing) : null;
  const tl = useTranslations('GrowthPilot.landing');
  const [previewing, setPreviewing] = React.useState(false);
  const audience = proposal.kind === 'audience' ? proposal.audience : null;
  const platform = proposal.kind === 'publish' || proposal.kind === 'activate' ? proposal.publish : null;
  // A new audience for ads already on Meta: approving it changes the live ad set, so it needs the publish permission too.
  const liveAudience = Boolean(audience && proposal.appliesToLive);
  const actsOnPlatform = Boolean(platform) || liveAudience;
  const tp = useTranslations('GrowthPilot.publish');
  const reasonOf = useReason();
  const countryNames = useCountryNames();
  const [budget, setBudget] = React.useState(String(proposal.publish?.dailyBudget ?? ''));
  const tu = useTranslations('GrowthPilot.audience');
  const [changing, setChanging] = React.useState(false);
  const [confirmingOn, setConfirmingOn] = React.useState(false);
  const [text, setText] = React.useState('');
  const changeInput = React.useRef<HTMLTextAreaElement>(null);
  // Opening "Ask for a change" puts the cursor in the box, so keyboard, screen-reader and phone users can type at once.
  React.useEffect(() => {
    if (changing) changeInput.current?.focus();
  }, [changing]);
  const draft = proposal.draft;
  const revising = proposal.status === 'revising';
  const last = proposal.changes.at(-1);
  if (!draft) return null;
  return (
    <li id={`proposal-${proposal.id}`} className="flex scroll-mt-24 flex-col gap-3 rounded-3xl border border-border/60 bg-card p-5 shadow-soft" data-testid="growth-pilot-proposal" aria-busy={revising || busy}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {proposal.kind === 'publish' ? <Send className="h-5 w-5" aria-hidden="true" /> : proposal.kind === 'activate' ? <Power className="h-5 w-5" aria-hidden="true" /> : ads ? <ImageIcon className="h-5 w-5" aria-hidden="true" /> : audience ? <Users className="h-5 w-5" aria-hidden="true" /> : page ? <FileText className="h-5 w-5" aria-hidden="true" /> : React.createElement(KIND_ICON[draft.kind], { className: 'h-5 w-5', 'aria-hidden': true })}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-pp-display text-base font-semibold" dir="auto">
              {proposal.kind === 'publish' ? tp('title', { name: isolate(draft.name) }) : proposal.kind === 'activate' ? tp('activateTitle', { name: isolate(draft.name) }) : ads ? ta('title', { name: isolate(draft.name) }) : audience ? tu('title', { name: isolate(draft.name) }) : page ? tl('title', { name: isolate(draft.name) }) : draft.name}
            </h3>
            <KindChip kind={draft.kind} />
          </div>
          {ads ? <p className="text-sm text-muted-foreground">{ta('description')}</p> : null}
          {page ? <p className="text-sm text-muted-foreground">{tl(proposal.landingContent ? 'explainChange' : 'explain')}</p> : null}
          {page ? (
            <p className="text-sm text-muted-foreground" dir={page.dir}>
              <span className="font-semibold text-foreground">{page.content.headline}</span> - {page.content.subheadline}
            </p>
          ) : null}
          {audience ? <AudienceSummary plan={audience} metaConnectHref={metaConnectHref ?? null} /> : null}
          {liveAudience ? (
            <p className="flex items-start gap-1.5 rounded-xl bg-warning/10 px-3 py-2 text-xs text-foreground" data-testid="growth-pilot-live-audience">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              {tu('liveExplain')}
            </p>
          ) : null}
          {platform ? (
            <div className="flex flex-col gap-1.5 text-sm text-muted-foreground" data-testid="growth-pilot-publish">
              <p>{proposal.kind === 'publish' ? tp('description', { count: platform.imageIds.length }) : tp('activateDescription', { budget: platform.dailyBudget })}</p>
              <p className="truncate text-xs">
                <span className="font-semibold text-foreground">{tp('link')}: </span>
                <a href={platform.linkUrl} target="_blank" rel="noopener" className="text-primary hover:underline" dir="ltr">
                  {platform.linkUrl}
                </a>
              </p>
              <p className="text-xs">
                <span className="font-semibold text-foreground">{tp('countries')}: </span>
                <span dir="auto">{countryNames(platform.countries)}</span>
              </p>
            </div>
          ) : null}
          {!ads && !page && !audience && !platform && draft.description ? (
            <p className="text-sm text-muted-foreground" dir="auto">
              {draft.description}
            </p>
          ) : null}
          {!ads && !page && !audience && !platform && draft.audience ? (
            <p className="text-xs text-muted-foreground" dir="auto">
              <span className="font-semibold text-foreground">{t('for')}: </span>
              {draft.audience}
            </p>
          ) : null}
          {draft.reason && draft.reason !== draft.audience && draft.reason !== draft.description ? (
            <p className="flex items-start gap-1.5 text-xs text-primary" dir="auto">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {draft.reason}
            </p>
          ) : null}
        </div>
      </div>
      {(ads || proposal.kind === 'publish') && proposal.briefId && proposal.previewImageIds.length ? (
        <ul className="flex flex-wrap gap-2" data-testid="growth-pilot-ads-preview">
          {proposal.previewImageIds.map((imageId, index) => (
            <li key={imageId} className="h-28 overflow-hidden rounded-2xl bg-muted">
              {/* A plain img: private media from our own authenticated route, in its own shape. */}
              <img src={`${studio.media}/briefs/${proposal.briefId}/images/${imageId}/media`} alt={ta('previewAlt', { number: index + 1, total: proposal.previewImageIds.length })} className="h-full w-auto object-contain" />
            </li>
          ))}
        </ul>
      ) : null}
      {ads && proposal.briefId ? (
        <Link href={`${studio.page}?brief=${proposal.briefId}&step=review`} className="inline-flex items-center gap-1 self-start text-xs font-semibold text-primary hover:underline" data-testid="growth-pilot-open-studio">
          {ta('open')}
          <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" aria-hidden="true" />
        </Link>
      ) : null}
      {page ? (
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => setPreviewing(!previewing)} aria-expanded={previewing} className="inline-flex items-center gap-1.5 self-start text-xs font-semibold text-primary hover:underline" data-testid="growth-pilot-landing-toggle">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            {tl(previewing ? 'hidePreview' : 'preview')}
          </button>
          {previewing ? (
            <div className="overflow-hidden rounded-2xl border border-border" data-testid="growth-pilot-landing-preview">
              <div className="flex items-center gap-1.5 border-b border-border bg-muted/60 px-3 py-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                <span className="ms-2 truncate text-[11px] text-muted-foreground" dir="ltr">/lp/{page.slug}</span>
              </div>
              <div className="max-h-[32rem] overflow-y-auto">
                <GrowthLandingView content={page.content} ctaUrl={page.ctaUrl} dir={page.dir} host={host} />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {last ? (
        <p className={cn('rounded-xl px-3 py-2 text-xs', last.outcome === 'failed' ? 'bg-warning/10 text-warning' : 'bg-muted/60 text-muted-foreground')} dir="auto">
          {last.outcome === 'failed' ? t('changeFailed', { reason: reasonOf(last.failureCode) }) : t('asked', { text: last.text })}
        </p>
      ) : null}
      {revising ? (
        <p className="flex items-center gap-2 text-sm font-medium text-primary" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {ads ? ta('revising') : audience ? tu('revising') : page ? tl('revising') : t('revising')}
        </p>
      ) : readOnly ? (
        <p className="text-xs text-muted-foreground" data-testid="growth-pilot-read-only">
          {t('readOnly')}
        </p>
      ) : changing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onRevise(text);
            setChanging(false);
            setText('');
          }}
        >
          <textarea
            ref={changeInput}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={ads ? ta('changePlaceholder') : audience ? tu('changePlaceholder') : page ? tl('changePlaceholder') : t('changePlaceholder')}
            rows={2}
            dir="auto"
            className="w-full rounded-2xl border border-input bg-background px-3 py-2 text-sm"
            aria-label={t('change')}
            data-testid="growth-pilot-change-input"
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={!text.trim() || busy} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              {t('send')}
            </button>
            <button type="button" onClick={() => setChanging(false)} className="inline-flex h-9 items-center rounded-full px-4 text-sm font-medium text-muted-foreground hover:bg-muted">
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {proposal.kind === 'publish' && canExecute ? (
            <label className="flex flex-col gap-1 text-sm">
              <span className="flex items-center gap-2">
                <span className="font-medium">{tp('budget')}</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  inputMode="decimal"
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                  className="h-9 w-24 rounded-xl border border-input bg-background px-2 text-sm tabular-nums"
                  data-testid="growth-pilot-budget"
                  aria-describedby="growth-pilot-budget-hint"
                  aria-invalid={budget.trim() !== '' && !(Number(budget) > 0) ? true : undefined}
                />
              </span>
              <span id="growth-pilot-budget-hint" className={Number(budget) > 0 || budget.trim() === '' ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
                {Number(budget) > 0 ? tp('budgetHint') : budget.trim() === '' ? tp('budgetStart') : tp('budgetNeeded')}
              </span>
            </label>
          ) : null}
          <span role="status" className="sr-only" data-testid="growth-pilot-working">{busy ? t('working') : ''}</span>
          {!actsOnPlatform || canExecute ? (
            <button type="button" disabled={busy || (proposal.kind === 'publish' && !(Number(budget) > 0))} onClick={() => (proposal.kind === 'activate' && !confirmingOn ? setConfirmingOn(true) : onDecide('approve', proposal.kind === 'publish' ? { dailyBudget: Number(budget) } : undefined))} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60" data-testid="growth-pilot-approve">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
              {proposal.kind === 'publish' ? tp('approve') : proposal.kind === 'activate' ? (confirmingOn ? tp('confirmActivate', { budget: platform?.dailyBudget ?? 0 }) : tp('activate')) : liveAudience ? tu('applyLive') : t('approve')}
            </button>
          ) : null}
          {confirmingOn && !busy ? (
            <button type="button" onClick={() => setConfirmingOn(false)} className="inline-flex h-9 items-center rounded-full px-4 text-sm font-medium text-muted-foreground hover:bg-muted" data-testid="growth-pilot-activate-cancel">
              {tp('confirmCancel')}
            </button>
          ) : null}
          {platform ? null : (
          <button type="button" disabled={busy} onClick={() => setChanging(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-4 text-sm font-semibold text-primary disabled:opacity-60" data-testid="growth-pilot-change">
            <Wand2 className="h-4 w-4" aria-hidden="true" />
            {t('change')}
          </button>
          )}
          <button type="button" disabled={busy} onClick={() => onDecide('reject')} className="inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-60" data-testid="growth-pilot-reject">
            <X className="h-4 w-4" aria-hidden="true" />
            {t('reject')}
          </button>
          {actsOnPlatform && !canExecute ? (
            <p className="basis-full text-xs text-muted-foreground" data-testid="growth-pilot-needs-owner">
              {t('needsOwner')}
            </p>
          ) : null}
          {platform ? null : (
            <p className="basis-full text-xs text-muted-foreground" data-testid="growth-pilot-approve-hint">
              {t(`approveHint.${ads ? 'ads' : liveAudience ? 'audienceLive' : audience ? 'audience' : page ? 'landing' : 'target'}`)}
            </p>
          )}
          <p className="basis-full text-xs text-muted-foreground" data-testid="growth-pilot-reject-hint">
            {t(proposal.kind === 'publish' ? 'rejectHintPublish' : proposal.kind === 'activate' ? 'rejectHintActivate' : liveAudience ? 'rejectHintAudienceLive' : 'rejectHint')}
          </p>
        </div>
      )}
    </li>
  );
}

function TargetCard({ target, landingSlug, metaConnectHref, results, turnOnWaiting = false, detailsHref, percent }: { target: GrowthTargetView; landingSlug: string | null; metaConnectHref: string | null; results?: GrowthPerformanceTotals | null; turnOnWaiting?: boolean; detailsHref: string; percent: number }): React.ReactElement {
  const t = useTranslations('GrowthPilot.targets');
  const td = useTranslations('GrowthPilot.detail');
  return (
    <li className="flex flex-col gap-2 rounded-3xl border border-border/60 bg-card p-5 shadow-soft" data-testid="growth-pilot-target">
      <div className="flex items-start justify-between gap-2">
        <KindChip kind={target.kind} />
        <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-semibold', target.status === 'active' ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground')}>{t(`status.${target.status}`)}</span>
      </div>
      <h3 className="font-pp-display text-base font-semibold" dir="auto">
        <Link href={detailsHref} className="hover:text-primary hover:underline" data-testid="growth-pilot-target-title-link">
          {target.name}
        </Link>
      </h3>
      <div className="flex items-center gap-2" data-testid="growth-pilot-target-progress">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={td('progressLabel')}>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
        <span className="text-xs font-semibold tabular-nums text-muted-foreground">{td('percent', { percent })}</span>
      </div>
      {target.description ? (
        <p className="line-clamp-3 text-sm text-muted-foreground" dir="auto">
          {target.description}
        </p>
      ) : null}
      {target.origin === 'request' ? <span className="text-[11px] text-muted-foreground">{t('requested')}</span> : null}
      <TargetLandingLine target={target} slug={landingSlug} />
      <TargetAudienceLine target={target} />
      <TargetPublishLine target={target} metaConnectHref={metaConnectHref} results={results} turnOnWaiting={turnOnWaiting} />
      <TargetAdsLine target={target} />
      <Link href={detailsHref} className="inline-flex items-center gap-1 self-start pt-1 text-xs font-semibold text-primary hover:underline" data-testid="growth-pilot-target-details">
        {td('open')}
        <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Where the target's landing page stands; once published, its public address. */
function TargetLandingLine({ target, slug }: { target: GrowthTargetView; slug: string | null }): React.ReactElement | null {
  const reasonOf = useReason();
  const t = useTranslations('GrowthPilot.landing.status');
  if (target.status !== 'active' || target.landingStatus === 'none') return null;
  const status = target.landingStatus;
  return (
    <p className={cn('mt-auto flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2 text-xs', status === 'published' ? 'text-success' : status === 'failed' ? 'text-warning' : 'text-muted-foreground')} data-testid="growth-pilot-target-landing" data-landing={status}>
      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
      {status === 'failed' ? t('failed', { reason: reasonOf(target.landingFailure) }) : t(status)}
      {status === 'published' && slug ? (
        <a href={`/lp/${slug}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" data-testid="growth-pilot-landing-link">
          {t('open')}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      ) : null}
    </p>
  );
}

/** Where the target's ads stand on the platform; when Meta is missing, the way to connect it. */
function TargetPublishLine({ target, metaConnectHref, results, turnOnWaiting = false }: { target: GrowthTargetView; metaConnectHref: string | null; results?: GrowthPerformanceTotals | null; turnOnWaiting?: boolean }): React.ReactElement | null {
  const reasonOf = useReason();
  const t = useTranslations('GrowthPilot.publish.status');
  const tr = useTranslations('GrowthPilot.performance');
  const locale = useLocale();
  if (target.status !== 'active' || target.publishStatus === 'none') return null;
  const status = target.publishStatus;
  return (
    <p className={cn('flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2 text-xs', status === 'running' ? 'text-success' : status === 'failed' || status === 'needs_meta' ? 'text-warning' : 'text-muted-foreground')} data-testid="growth-pilot-target-publish" data-publish={status}>
      <Send className="h-3.5 w-3.5" aria-hidden="true" />
      {status === 'failed' ? t('failed', { reason: reasonOf(target.publishFailure === 'quota_exceeded' ? 'platform_busy' : target.publishFailure) }) : t(status)}
      {status === 'published' && turnOnWaiting ? <span data-testid="growth-pilot-turn-on-waiting">{t('turnOnWaiting')}</span> : null}
      {status === 'published' && !turnOnWaiting ? <span data-testid="growth-pilot-turn-on-declined">{t(target.adsManagerUrl ? 'turnOnDeclinedLink' : 'turnOnDeclined')}</span> : null}
      {results && (status === 'published' || status === 'running') ? (
        <span className="font-semibold text-foreground" data-testid="growth-pilot-target-results">
          {tr('targetResults', { clicks: results.clicks, spend: new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(results.spend) })}
        </span>
      ) : null}
      {status === 'needs_meta' && metaConnectHref ? (
        <a href={metaConnectHref} className="font-semibold text-primary hover:underline" data-testid="growth-pilot-connect-meta">
          {t('connect')}
        </a>
      ) : null}
      {(status === 'published' || status === 'running') && target.adsManagerUrl ? (
        <a href={target.adsManagerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" data-testid="growth-pilot-ads-manager">
          {t('adsManager')}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      ) : null}
    </p>
  );
}

/** Where the target's audience stands. */
function TargetAudienceLine({ target }: { target: GrowthTargetView }): React.ReactElement | null {
  const reasonOf = useReason();
  const t = useTranslations('GrowthPilot.audience.status');
  if (target.status !== 'active' || target.audienceStatus === 'none') return null;
  const status = target.audienceStatus;
  return (
    <p className={cn('flex items-center gap-1.5 border-t border-border/60 pt-2 text-xs', status === 'approved' ? 'text-success' : status === 'failed' ? 'text-warning' : 'text-muted-foreground')} data-testid="growth-pilot-target-audience" data-audience={status}>
      <Users className="h-3.5 w-3.5" aria-hidden="true" />
      {status === 'failed' ? t('failed', { reason: reasonOf(target.audienceFailure) }) : t(status)}
    </p>
  );
}

/** An audience proposal: who, where, which interests, and how many people Meta says it reaches. */
function AudienceSummary({ plan, metaConnectHref }: { plan: NonNullable<GrowthProposalView['audience']>; metaConnectHref: string | null }): React.ReactElement {
  const t = useTranslations('GrowthPilot.audience');
  const countryNames = useCountryNames();
  const tc = useTranslations('GrowthPilot.publish.status');
  const missingMeta = plan.meta === 'no_meta_credential' || plan.meta === 'credential_not_configured';
  const number = new Intl.NumberFormat(useLocale(), { notation: 'compact', maximumFractionDigits: 1 });
  const genders = plan.targeting.genders.length ? plan.targeting.genders.map((gender) => t(`gender.${gender}`)).join(', ') : t('gender.all');
  return (
    <div className="flex flex-col gap-2" data-testid="growth-pilot-audience">
      {plan.summary ? (
        <p className="text-sm text-muted-foreground" dir="auto">
          {plan.summary}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1.5 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1">
          <MapPin className="h-3 w-3" aria-hidden="true" />
          <span dir="auto">{countryNames(plan.targeting.countries)}</span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1">
          <UserRound className="h-3 w-3" aria-hidden="true" />
          {t('ages', { min: plan.targeting.ageMin, max: plan.targeting.ageMax === 65 ? '65+' : String(plan.targeting.ageMax) })} · {genders}
        </span>
        {plan.targeting.interests.map((interest) => (
          <span key={interest.id} className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary" dir="auto" data-testid="growth-pilot-audience-interest">
            {interest.name}
          </span>
        ))}
        {plan.unresolvedInterests.map((word) => (
          <span key={word} className="rounded-full border border-dashed border-border px-2.5 py-1 text-muted-foreground" dir="auto">
            {word}
          </span>
        ))}
      </div>
      {plan.reach && plan.reach.lower !== null && plan.reach.upper !== null ? (
        <p className="text-xs font-semibold text-foreground" data-testid="growth-pilot-audience-reach">
          {t('reach', { lower: number.format(plan.reach.lower), upper: number.format(plan.reach.upper) })}
        </p>
      ) : null}
      {plan.meta !== 'ok' ? (
        <p className="text-xs text-muted-foreground" data-testid="growth-pilot-audience-meta">
          {t(missingMeta ? 'metaMissing' : 'metaFailed')}
          {missingMeta && metaConnectHref ? (
            <>
              {' '}
              <a href={metaConnectHref} className="font-semibold text-primary hover:underline" data-testid="growth-pilot-audience-connect-meta">
                {tc('connect')}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** Where the target's ads stand, at the foot of its card. */
function TargetAdsLine({ target }: { target: GrowthTargetView }): React.ReactElement {
  const reasonOf = useReason();
  const t = useTranslations('GrowthPilot.targets');
  const ta = useTranslations('GrowthPilot.ads.status');
  const status = target.status === 'active' ? target.adsStatus : 'none';
  const tone = status === 'failed' ? 'text-warning' : status === 'approved' ? 'text-success' : status === 'building' ? 'text-primary' : 'text-muted-foreground';
  return (
    <p className={cn('mt-auto flex items-center gap-1.5 border-t border-border/60 pt-2 text-xs', tone)} data-testid="growth-pilot-target-ads" data-ads={status}>
      {status === 'building' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
      {target.status === 'paused' ? t('pausedNote') : status === 'none' ? t('next') : status === 'failed' ? ta('failed', { reason: reasonOf(target.adsFailure) }) : ta(status)}
    </p>
  );
}

/** Failures that happen before anything is live: the person is told nothing was turned on and nothing was spent. */
const PRE_LAUNCH_FAILURES = new Set<string>(['analysis_failed', 'revision_failed', 'ads_failed', 'landing_failed', 'audience_failed', 'publish_failed']);

/** Failures of a change to ads that are already live: the person is told the ads were left as they were. */
const LIVE_CHANGE_FAILURES = new Set<string>(['budget_change_failed', 'audience_apply_failed']);

/** The feed of what the pilot and the person did; a line about a target links to the target's details when `linkOf` gives one. */
export function ActivityFeed({ activity, title, linkOf }: { activity: GrowthActivityView[]; title?: string; linkOf?: (row: GrowthActivityView) => string | null }): React.ReactElement {
  const t = useTranslations('GrowthPilot.activity');
  const locale = useLocale();
  const when = useLocalDateTime(SHORT);
  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-border/60 bg-card p-5 shadow-soft" aria-labelledby="growth-pilot-activity">
      <h2 id="growth-pilot-activity" className="font-pp-display text-base font-semibold">
        {title ?? t('title')}
      </h2>
      {activity.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ol className="flex flex-col gap-3" data-testid="growth-pilot-activity">
          {activity.map((row) => {
            const words = t(`kind.${row.kind}`, { subject: row.subject ?? '', count: row.count ?? 0, budget: formatBudget(locale, row.count ?? 0, row.kind === 'budget_changed' ? row.detail : null) });
            const href = linkOf?.(row) ?? null;
            return (
              <li key={row.id} className="flex gap-3 text-sm">
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', row.byPilot ? 'bg-primary' : 'bg-success')} aria-hidden="true" />
                <span className="flex min-w-0 flex-col">
                  {href ? (
                    <Link href={href} className="hover:text-primary hover:underline" dir="auto" data-testid="growth-pilot-activity-link">
                      {words}
                    </Link>
                  ) : (
                    <span dir="auto">{words}</span>
                  )}
                  {PRE_LAUNCH_FAILURES.has(row.kind) ? <span className="text-xs text-muted-foreground">{t('failedNote')}</span> : null}
                  {LIVE_CHANGE_FAILURES.has(row.kind) ? <span className="text-xs text-muted-foreground">{t('liveChangeFailedNote')}</span> : null}
                  <span className="text-[11px] text-muted-foreground">{when(row.on)}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export interface GrowthPilotAppProps {
  orgId: string;
  projectId: string;
  initial: GrowthPilotPageData | null;
  /** Where connecting a Meta ad account starts (and returns here); null when the person cannot connect accounts. */
  metaConnectHref?: string | null;
  /** Whether the caller holds `automation.execute` — required to approve `publish` and `activate` proposals. */
  canExecute?: boolean;
}

/**
 * Growth Pilot, the one-input marketing autopilot: the person enters their website, the AI reads it
 * and proposes what to grow, and every proposal waits for the person - approve, reject, or ask the AI
 * for a change. The person can pause the pilot or ask for more targets at any time.
 */
export function GrowthPilotApp({ orgId, projectId, initial, metaConnectHref, canExecute = true }: GrowthPilotAppProps): React.ReactElement {
  const t = useTranslations('GrowthPilot');
  const base = `/api/orgs/${orgId}/projects/${projectId}/growth-pilot`;
  const studio = { media: `/api/orgs/${orgId}/projects/${projectId}/ad-studio`, page: `/orgs/${orgId}/projects/${projectId}/ad-studio` };
  const { data, error, busy, working, run } = useGrowthPilot(base, initial);
  const [startingOver, setStartingOver] = React.useState(false);
  // The card leaves the list when rejected; this line says what happened so it does not just vanish.
  const [rejectedNotice, setRejectedNotice] = React.useState<'idea' | 'publish' | 'turnOn' | 'part' | null>(null);
  // For a rejected ads / web page / audience card: the idea it belonged to, so the notice can link there.
  const [rejectedTargetId, setRejectedTargetId] = React.useState<string | null>(null);
  const [newTarget, setNewTarget] = React.useState<string | null>(null);
  const newTargetInput = React.useRef<HTMLInputElement>(null);
  const newTargetOpen = newTarget !== null;
  // Opening "Something else to grow" puts the cursor in the box, so the person can type at once.
  React.useEffect(() => {
    if (newTargetOpen) newTargetInput.current?.focus();
  }, [newTargetOpen]);
  const [byTarget, setByTarget] = React.useState<Record<string, GrowthPerformanceTotals> | null>(null);

  const start = async (url: string) => {
    if (await run('start', '', { siteUrl: url })) setStartingOver(false);
  };

  if (!data || startingOver) {
    // After a failed reading the old address is kept in the box: the commonest cause is a typo, and fixing it beats retyping it.
    return <StartScreen onStart={(url) => void start(url)} pending={busy === 'start'} error={error} onCancel={data ? () => setStartingOver(false) : undefined} initialUrl={data?.pilot.status === 'failed' ? data.pilot.siteUrl : ''} />;
  }
  const host = siteHost(data.pilot.siteUrl);
  if (data.pilot.status === 'analyzing') return <AnalyzingCard host={host} error={error} />;
  if (data.pilot.status === 'failed') {
    return <FailedCard host={host} code={data.pilot.failureCode} error={error} pending={busy === 'start'} onRetry={() => void start(data.pilot.siteUrl)} onOther={() => setStartingOver(true)} />;
  }

  const waiting = waitingProposals(data.proposals);
  const targets = promotedTargets(data);
  const paused = data.pilot.status === 'paused';
  const analysis = data.pilot.analysis;
  const detailsHref = (targetId: string) => `/orgs/${orgId}/projects/${projectId}/growth-pilot/targets/${targetId}`;
  const progressOf = (target: GrowthTargetView) => growthTargetProgress({ target, proposals: data.proposals, landingPages: data.landingPages, pilotActive: !paused, results: byTarget?.[target.id] ?? null });
  // A feed line links to its target's details while the target is being promoted (older lines by the target's name).
  const activityLink = (row: GrowthActivityView): string | null => {
    const target = targets.find((candidate) => targetActivity([row], candidate).length > 0);
    return target ? detailsHref(target.id) : null;
  };

  return (
    <div className="flex flex-col gap-6" data-testid="growth-pilot-center">
      <header className="flex flex-col gap-4 rounded-3xl border border-border/60 bg-card p-5 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pp-primary to-pp-primary-container text-white">
            <Globe className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="truncate font-pp-display text-2xl font-bold tracking-tight" dir="ltr">
              {host}
            </h1>
            <span className={cn('inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-0.5 text-xs font-semibold', paused ? 'bg-muted text-muted-foreground' : 'bg-success/10 text-success')} data-testid="growth-pilot-status">
              <span className={cn('h-1.5 w-1.5 rounded-full', paused ? 'bg-muted-foreground' : 'bg-success')} aria-hidden="true" />
              {t(paused ? 'header.paused' : 'header.active')}
            </span>
            <p className="text-xs text-muted-foreground" data-testid="growth-pilot-status-hint">
              {t(paused ? 'header.pausedHint' : 'header.activeHint')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy === 'pause'}
            onClick={() => void run('pause', '/pause', { paused: !paused })}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-60"
            data-testid="growth-pilot-pause"
          >
            {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            {t(paused ? 'header.resume' : 'header.pause')}
          </button>
          <button
            type="button"
            onClick={() => setNewTarget(newTarget === null ? '' : null)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-glow hover:bg-primary/90"
            aria-expanded={newTarget !== null}
            data-testid="growth-pilot-new-target"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('header.newTarget')}
          </button>
        </div>
      </header>

      <ErrorLine code={error} metaConnectHref={metaConnectHref ?? null} automationHref={canExecute ? `/orgs/${orgId}/projects/${projectId}/automation` : null} />

      <GrowthPilotOverviewCard data={data} results={byTarget} metaConnectHref={metaConnectHref ?? null} working={working} />

      {newTarget !== null ? (
        <form
          className="flex flex-col gap-3 rounded-3xl border border-primary/30 bg-primary/5 p-5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run('target', '/targets', { request: newTarget })) setNewTarget(null);
          }}
          data-testid="growth-pilot-new-target-form"
        >
          <div className="flex flex-col gap-1">
            <h2 className="font-pp-display text-base font-semibold">{t('newTarget.title')}</h2>
            <p id="growth-pilot-new-target-hint" className="text-sm text-muted-foreground">{t('newTarget.hint')}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={newTargetInput}
              value={newTarget}
              aria-describedby="growth-pilot-new-target-hint"
              data-testid="growth-pilot-new-target-input"
              onChange={(event) => setNewTarget(event.target.value)}
              placeholder={t('newTarget.placeholder')}
              dir="auto"
              aria-label={t('newTarget.title')}
              className="h-11 min-w-0 flex-1 rounded-2xl border border-input bg-background px-3 text-sm"
            />
            <button type="submit" disabled={!newTarget.trim() || busy === 'target'} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
              {busy === 'target' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
              {t('newTarget.submit')}
            </button>
          </div>
          <span role="status" className="sr-only" data-testid="growth-pilot-new-target-working">{busy === 'target' ? t('newTarget.working') : ''}</span>
        </form>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {data.targets.some((target) => target.publishStatus === 'published' || target.publishStatus === 'running' || target.liveAds > 0) ? <GrowthPerformanceSection base={base} onTargets={setByTarget} metaConnectHref={metaConnectHref ?? null} /> : null}
          <section className="flex flex-col gap-3" aria-labelledby="growth-pilot-waiting">
            <h2 id="growth-pilot-waiting" className="flex items-center gap-2 font-pp-display text-xl font-semibold">
              {t('waiting.title')}
              {waiting.length ? <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">{waiting.length}</span> : null}
            </h2>
            {rejectedNotice ? (
              <p className="rounded-2xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground" role="status" data-testid="growth-pilot-rejected-notice">
                {t(rejectedNotice === 'turnOn' ? 'waiting.rejectedTurnOnDone' : rejectedNotice === 'publish' ? 'waiting.rejectedPublishDone' : rejectedNotice === 'part' ? 'waiting.rejectedPartDone' : 'waiting.rejectedDone')}
                {rejectedNotice === 'publish' ? (
                  <>
                    {' '}
                    <Link href={studio.page} className="font-medium text-foreground underline" data-testid="growth-pilot-rejected-studio-link">
                      {t('waiting.rejectedPublishOpenStudio')}
                    </Link>
                  </>
                ) : null}
                {rejectedNotice === 'part' && rejectedTargetId ? (
                  <>
                    {' '}
                    <Link href={detailsHref(rejectedTargetId)} className="font-medium text-foreground underline" data-testid="growth-pilot-rejected-idea-link">
                      {t('waiting.rejectedPartOpenIdea')}
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
            {waiting.length === 0 ? (
              <p className="rounded-3xl border border-dashed border-border p-5 text-sm text-muted-foreground">{t(paused ? 'waiting.emptyPaused' : working ? 'waiting.emptyWorking' : 'waiting.empty')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {waiting.map((proposal) => (
                  <ProposalCard
                    key={proposal.id}
                    proposal={proposal}
                    busy={busy === proposal.id}
                    onDecide={(action, extra) => {
                      setRejectedNotice(null);
                      setRejectedTargetId(proposal.targetId ?? null);
                      void run(proposal.id, `/proposals/${proposal.id}`, { action, ...extra }).then((ok) => setRejectedNotice(ok && action === 'reject' ? (proposal.kind === 'activate' ? 'turnOn' : proposal.kind === 'publish' ? 'publish' : proposal.kind === 'ads' || proposal.kind === 'landing_page' || proposal.kind === 'audience' ? 'part' : 'idea') : null));
                    }}
                    onRevise={(text) => void run(proposal.id, `/proposals/${proposal.id}`, { action: 'revise', request: text })}
                    studio={studio}
                    host={host}
                    metaConnectHref={metaConnectHref ?? null}
                    landing={proposal.landingPageId ? data.landingPages.find((page) => page.id === proposal.landingPageId) : null}
                    canExecute={canExecute}
                  />
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="growth-pilot-targets">
            <h2 id="growth-pilot-targets" className="font-pp-display text-xl font-semibold">
              {t('targets.title')}
            </h2>
            {targets.length === 0 ? (
              <p className="rounded-3xl border border-dashed border-border p-5 text-sm text-muted-foreground">{t(waiting.length === 0 ? 'targets.emptyNoIdea' : 'targets.empty')}</p>
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {targets.map((target) => (
                  <TargetCard key={target.id} target={target} detailsHref={detailsHref(target.id)} percent={progressOf(target).percent} turnOnWaiting={waiting.some((proposal) => proposal.kind === 'activate' && proposal.targetId === target.id)} results={byTarget?.[target.id] ?? null} metaConnectHref={metaConnectHref ?? null} landingSlug={data.landingPages.find((page) => page.id === target.landingPageId)?.slug ?? null} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          {analysis ? (
            <section className="flex flex-col gap-2 rounded-3xl border border-border/60 bg-card p-5 shadow-soft" aria-labelledby="growth-pilot-summary">
              <h2 id="growth-pilot-summary" className="font-pp-display text-base font-semibold" dir="auto">
                {t('summary.title', { business: isolate(analysis.businessName || host) })}
              </h2>
              <p className="text-sm text-muted-foreground" dir="auto">
                {analysis.summary}
              </p>
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer font-medium">{t('summary.pages', { count: data.pilot.pagesRead.length })}</summary>
                <ul className="mt-2 flex flex-col gap-1">
                  {data.pilot.pagesRead.map((page) => (
                    <li key={page.url} className="truncate" dir="ltr">
                      {page.url}
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          ) : null}
          <ActivityFeed activity={data.activity} linkOf={activityLink} />
          <button type="button" onClick={() => setStartingOver(true)} className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t('header.startOver')}
          </button>
        </aside>
      </div>
    </div>
  );
}
