import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Page } from 'playwright-core';
import sharp from 'sharp';
import { z } from 'zod/v4';
import {
  AD_STUDIO_ASPECT_RATIO,
  AD_STUDIO_MAX_GALLERY_IMAGE_UPLOAD_BYTES,
  AD_STUDIO_SITE_PAGE_KINDS,
  AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS,
  AD_STUDIO_SITE_SCROLL_MAX_PAGES,
  AD_STUDIO_SITE_SCROLL_MIN_SECONDS,
  formatHostAndPath,
  galleryLabelFromFileName,
  isHebrewLanguage,
  isSalesOrMarketingUrl,
  isWebpBytes,
  languageName,
  narrationIsSeparate,
  normalizeSitePageUrl,
  normalizeVideoSettings,
  rankCandidateSitePages,
  sceneFingerprint,
  sniffReferenceMimeType,
  spokenNarration,
  ttsNarrationStyle,
  ttsVoiceName,
  voiceDescription,
  type AdStudioFormat,
  type AdStudioGallerySourceRef,
  type AdStudioSitePageKind,
  type AdStudioSiteScrollPage,
  type AdStudioSiteScrollPageView,
} from '@growthos/shared';
import {
  assertPublicHttpsUrl,
  chooseAdStudioClip,
  createAdStudioClip,
  createAdStudioGalleryAsset,
  getAdStudioBrief,
  getAdStudioDemoAccess,
  listAdStudioClips,
  listAdStudioVideos,
  markAdStudioClipFailed,
  markAdStudioClipReady,
  recordAdStudioClipQa,
  revealAdStudioDemoAccess,
  saveAdStudioBriefSitePages,
  updateAdStudioBriefSitePageSelection,
  type AdStudioBriefModel,
  type KmsProvider,
} from '@growthos/firebase-orm-models';
import {
  chromiumPath,
  clickDemoElementByIndex,
  collectProductExploreSnapshot,
  DEMO_INDEX_ATTRIBUTE,
  isPasswordFieldVisible,
  lockDemoPage,
  settlePlaywrightPage,
  signInPlaywrightPage,
} from './demo-browser';
import { cachedAddressCheck, decideDemoRequest, isDeniedElement, isSameSite, siteOf } from './demo-policy';
import { redactSecrets, type DemoClickable } from './demo-recorder';
import {
  defaultFfmpegRunner,
  FfmpegFailedError,
  FfmpegUnavailableError,
  renderScrollingPageVideo,
  runFfmpeg,
  videoFrameArgs,
  type FfmpegRunner,
} from './ffmpeg';
import { AdStudioGalleryRequestError, addUploadedGalleryAsset, normalizeVideoClipForScene, resolveGallerySource } from './gallery';
import type { AdStudioLlm } from './llm';
import {
  adStudioClipObjectPath,
  adStudioGalleryObjectPath,
  adStudioSitePageScreenshotObjectPath,
  adStudioSitePageVideoObjectPath,
  readAdStudioObject,
  resolveAdStudioMediaStorage,
  type AdStudioMediaStorage,
} from './media-storage';
import { meteredCall } from './metering';
import { serverKms } from './planning-sources';
import { adStudioRuntime, ensureOrm } from './runtime';
import type { AdStudioTts } from './tts';
import { estimateScrollClipSeconds } from './unified-narration';
import { toAdStudioClipView, toAdStudioVideoView } from './video-pipeline';
import { vocalizeAndVerify, vocalizeCheckContext } from './vocalize';
import type { AdStudioClipView, AdStudioVideoView } from './view';

const PAGE_NAVIGATION_TIMEOUT_MS = 25_000;
const PAGE_SETTLE_TIMEOUT_MS = 6_000;
const MAX_CAPTURE_VIEWPORTS = 4;
const MAX_EXPLORE_STEPS = 7;

export type AdStudioSiteScrollErrorCode =
  | 'invalid_url'
  | 'address_blocked'
  | 'site_unreachable'
  | 'browser_unavailable'
  | 'ffmpeg_unavailable'
  | 'ffmpeg_failed'
  | 'page_not_found'
  | 'demo_access_required'
  | 'login_failed';

const SITE_SCROLL_ERROR_MESSAGES: Record<AdStudioSiteScrollErrorCode, string> = {
  invalid_url: 'Enter a valid public website URL starting with https://.',
  address_blocked: 'That website address cannot be scanned because it points to a private or blocked host.',
  site_unreachable: 'The website did not respond when scanning pages for screenshots.',
  browser_unavailable: 'Website page capture is unavailable on this server right now.',
  ffmpeg_unavailable: 'Video processing is unavailable on this server right now.',
  ffmpeg_failed: 'Creating the scrolling page video failed.',
  page_not_found: 'The requested page or scene could not be found.',
  demo_access_required: 'Save product demo access first so GrowthOS can sign in and record inside-product pages instead of sales pages.',
  login_failed: 'Could not sign in with the saved demo access credentials. Check the login URL, username, and password.',
};

/** Rejected website scan or scrolling video request, translated cleanly by `http.ts`. */
export class AdStudioSiteScrollError extends Error {
  constructor(
    public readonly code: AdStudioSiteScrollErrorCode,
    message: string = SITE_SCROLL_ERROR_MESSAGES[code],
  ) {
    super(message);
    this.name = 'AdStudioSiteScrollError';
  }
}

export interface ProductExploreDecision {
  action: 'capture' | 'click' | 'navigate' | 'done';
  element?: number | null;
  url?: string | null;
  nextElement?: number | null;
  nextUrl?: string | null;
  title?: string | null;
  reason?: string | null;
}

export interface SitePageCaptureResult {
  url: string;
  title: string;
  screenshot: Buffer;
  links: { url: string; text: string }[];
  textExcerpt?: string;
  relevanceReason?: string;
  kind?: AdStudioSitePageKind;
}

export interface SitePageCapturerCredentials {
  loginUrl: string;
  username: string;
  password: string;
  notes: string;
  publicSite?: boolean;
}

export type SitePageCapturer = (params: {
  urls: readonly string[];
  format: AdStudioFormat;
  discoverLinksOnFirst?: boolean;
  allowRequest: (req: { url: string; method: string; isNavigation: boolean }) => Promise<boolean>;
  credentials?: SitePageCapturerCredentials | null;
  productContext?: {
    adName: string;
    productDescription: string;
    objective: string;
    language: string;
    notes: string;
    maxPages: number;
  };
  decideProductStep?: (input: {
    step: number;
    maxSteps: number;
    capturedUrls: readonly string[];
    url: string;
    title: string;
    headings: readonly string[];
    textExcerpt: string;
    clickables: readonly DemoClickable[];
    links: readonly { url: string; text: string }[];
  }) => Promise<ProductExploreDecision>;
  onAuthenticatedSite?: (landedUrl: string) => void;
}) => Promise<SitePageCaptureResult[]>;

export function toAdStudioSiteScrollPageView(
  organizationId: string,
  projectId: string,
  briefId: string,
  page: AdStudioSiteScrollPage,
): AdStudioSiteScrollPageView {
  const mediaBase = `/api/orgs/${organizationId}/projects/${projectId}/ad-studio/briefs/${briefId}/site-pages/${encodeURIComponent(page.id)}/media`;
  return {
    id: page.id,
    url: page.url,
    hostAndPath: formatHostAndPath(page.url),
    title: page.title,
    kind: page.kind,
    relevanceReason: page.relevanceReason,
    screenshotUrl: `${mediaBase}?kind=image`,
    videoUrl: `${mediaBase}?kind=video`,
    durationSeconds: page.durationSeconds,
    selected: page.selected,
    capturedOn: page.capturedOn,
    voiceover: page.voiceover ?? '',
    ...(page.pronunciation ? { pronunciation: page.pronunciation } : {}),
    fromDemoAccess: Boolean(page.fromDemoAccess),
    mediaKind: page.mediaKind ?? 'scroll',
    hasNarrationAudio: Boolean(page.narratedVoice || page.voiceover?.trim()),
  };
}

function canonicalPageKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const cleanPath = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.hostname.toLowerCase().replace(/^www\./, '')}${cleanPath}${parsed.search}`;
  } catch {
    return rawUrl;
  }
}

async function waitForContentReady(page: Page): Promise<void> {
  try {
    await page
      .waitForFunction(
        () => !document.querySelector('[aria-busy="true"]'),
        undefined,
        { timeout: 2_500 },
      )
      .catch(() => undefined);
    await page.waitForTimeout(250);
  } catch {
    // Best effort settle before inspecting or capturing an SPA view.
  }
}

async function captureScrolledScreenshot(page: Page, viewport: { width: number; height: number }): Promise<Buffer> {
  await page.keyboard.press('Escape').catch(() => undefined);
  const totalHeight = await page.evaluate(() => Math.max(document.body?.scrollHeight ?? 0, document.documentElement?.scrollHeight ?? 0));
  const maxClipHeight = Math.min(Math.max(viewport.height, totalHeight), viewport.height * MAX_CAPTURE_VIEWPORTS);
  for (let y = viewport.height; y < maxClipHeight; y += viewport.height) {
    await page.evaluate((scrollY) => window.scrollTo(0, scrollY), y).catch(() => undefined);
    await page.waitForTimeout(140);
  }
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
  await page.waitForTimeout(180);
  return Buffer.from(
    await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: viewport.width, height: maxClipHeight },
    }),
  );
}

function safeResolveSameSiteUrl(rawUrl: string | null | undefined, baseUrl: string, allowedSites: ReadonlySet<string>): string | null {
  if (!rawUrl?.trim()) return null;
  try {
    const resolved = new URL(rawUrl.trim(), baseUrl);
    resolved.hash = '';
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    if (!isSameSite(resolved.toString(), allowedSites)) return null;
    if (/\.(pdf|zip|png|jpe?g|webp|gif|svg|mp4|webm|mp3|wav)(\?|$)/i.test(resolved.pathname)) return null;
    if (/\/(logout|signout|auth|login|signin|sign-in|signup|sign-up|register)(\/|$)/i.test(resolved.pathname)) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

/**
 * Playwright-based capturer for authenticated inside-the-product screens (or explicit public
 * URLs). Keeps one authenticated browser context across sign-in, guided exploration, and
 * full-page scrolling screenshot captures.
 */
export function createPlaywrightSitePageCapturer(env: NodeJS.ProcessEnv = process.env): SitePageCapturer {
  return async ({ urls, format, discoverLinksOnFirst, allowRequest, credentials, productContext, decideProductStep, onAuthenticatedSite }) => {
    let chromiumModule: typeof import('playwright-core');
    try {
      chromiumModule = await import('playwright-core');
    } catch {
      throw new AdStudioSiteScrollError('browser_unavailable');
    }

    const configuredPath = chromiumPath(env);
    let browser: Awaited<ReturnType<typeof chromiumModule.chromium.launch>>;
    try {
      browser = await chromiumModule.chromium.launch({
        ...(existsSync(configuredPath) ? { executablePath: configuredPath } : {}),
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--mute-audio',
          '--no-first-run',
          '--disable-extensions',
          '--disable-background-networking',
        ],
      });
    } catch {
      throw new AdStudioSiteScrollError('browser_unavailable');
    }

    const viewport = format === 'vertical' ? { width: 430, height: 932 } : { width: 1280, height: 720 };
    const deviceScaleFactor = format === 'vertical' ? 2 : 1.5;

    try {
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor,
        ...(productContext?.language ? { locale: productContext.language } : {}),
        serviceWorkers: 'block',
        acceptDownloads: false,
        javaScriptEnabled: true,
      });
      await context.route('**/*', async (route) => {
        const request = route.request();
        const isNavigation = request.isNavigationRequest() && request.frame() === request.frame().page().mainFrame();
        const ok = await allowRequest({ url: request.url(), method: request.method(), isNavigation }).catch(() => false);
        await (ok ? route.continue() : route.abort('blockedbyclient')).catch(() => undefined);
      });
      await context.routeWebSocket(/.*/, async (socket) => {
        const target = socket.url().replace(/^wss:/i, 'https:');
        const ok = target.startsWith('https:') && (await allowRequest({ url: target, method: 'GET', isNavigation: false }).catch(() => false));
        if (ok) socket.connectToServer();
        else await socket.close().catch(() => undefined);
      });

      const page = await context.newPage();
      context.on('page', (opened) => {
        if (opened !== page) void opened.close().catch(() => undefined);
      });
      page.setDefaultTimeout(PAGE_NAVIGATION_TIMEOUT_MS);
      page.on('dialog', (dialog) => void dialog.dismiss().catch(() => undefined));

      const results: SitePageCaptureResult[] = [];
      const capturedKeys = new Set<string>();
      const maxPages = Math.max(1, productContext?.maxPages ?? AD_STUDIO_SITE_SCROLL_MAX_PAGES);

      if (credentials) {
        const initialSite = siteOf(credentials.loginUrl);
        const allowedSites = new Set<string>(initialSite ? [initialSite] : []);
        const loginRes = await page.goto(credentials.loginUrl, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS }).catch(() => null);
        if (!loginRes || loginRes.status() >= 400) {
          throw new AdStudioSiteScrollError('site_unreachable');
        }
        await settlePlaywrightPage(page);

        if (!credentials.publicSite && (credentials.username.trim() || credentials.password)) {
          const outcome = await signInPlaywrightPage(page, { username: credentials.username, password: credentials.password });
          if (outcome === 'no_form' || (await isPasswordFieldVisible(page))) {
            throw new AdStudioSiteScrollError('login_failed');
          }
        }
        const landedSite = siteOf(page.url());
        if (landedSite) allowedSites.add(landedSite);
        onAuthenticatedSite?.(page.url());

        // Lock form submissions and text entry only AFTER sign-in completes.
        await context.addInitScript(lockDemoPage);
        await page.evaluate(lockDemoPage).catch(() => undefined);
        await waitForContentReady(page);

        const explicitProductUrl = urls.find(
          (candidate) => canonicalPageKey(candidate) !== canonicalPageKey(credentials.loginUrl) && !isSalesOrMarketingUrl(candidate),
        );
        if (explicitProductUrl) {
          await page.goto(explicitProductUrl, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS }).catch(() => undefined);
          await settlePlaywrightPage(page);
          await waitForContentReady(page);
        }

        const visitedSteps = new Set<string>();
        for (let step = 0; step < MAX_EXPLORE_STEPS && results.length < maxPages; step += 1) {
          if (await isPasswordFieldVisible(page)) break;
          const snap = await page
            .evaluate(collectProductExploreSnapshot, DEMO_INDEX_ATTRIBUTE)
            .catch(() => ({ title: '', headings: [] as string[], clickables: [] as DemoClickable[], textExcerpt: '', links: [] as { url: string; text: string }[] }));
          const currentUrl = page.url() || credentials.loginUrl;
          const currentKey = canonicalPageKey(currentUrl);
          const currentIsSales = isSalesOrMarketingUrl(currentUrl);

          const safeClickables = snap.clickables.filter((element) => {
            if (!element.name.trim() || element.inForm || isDeniedElement(element)) return false;
            if (!element.href) return true;
            if (/^javascript:/i.test(element.href.trim()) || element.href.trim().startsWith('#')) return true;
            const resolved = safeResolveSameSiteUrl(element.href, currentUrl, allowedSites);
            return Boolean(resolved);
          });

          const rankedLinks = rankCandidateSitePages({
            startUrl: currentUrl,
            links: snap.links,
            adName: productContext?.adName ?? '',
            productDescription: productContext?.productDescription ?? '',
            objective: productContext?.objective ?? '',
            maxPages: 30,
          }).filter((item) => {
            const key = canonicalPageKey(item.url);
            return !isSalesOrMarketingUrl(item.url) && key !== currentKey && !capturedKeys.has(key) && !visitedSteps.has(`nav:${key}`);
          });

          let decision: ProductExploreDecision;
          if (decideProductStep) {
            decision = await decideProductStep({
              step,
              maxSteps: MAX_EXPLORE_STEPS,
              capturedUrls: results.map((r) => r.url),
              url: currentUrl,
              title: snap.title,
              headings: snap.headings,
              textExcerpt: snap.textExcerpt,
              clickables: safeClickables.slice(0, 35),
              links: rankedLinks.map((l) => ({ url: l.url, text: l.suggestedTitle })),
            });
          } else if (!currentIsSales && !capturedKeys.has(currentKey)) {
            decision = {
              action: 'capture',
              nextUrl: rankedLinks[0]?.url ?? null,
              title: snap.title,
              reason: 'Inside-the-product screen',
            };
          } else if (rankedLinks[0]) {
            decision = { action: 'navigate', url: rankedLinks[0].url };
          } else {
            const nextClickable = safeClickables.find((c) => !visitedSteps.has(`${currentKey}:click:${c.index}`));
            decision = nextClickable ? { action: 'click', element: nextClickable.index } : { action: 'done' };
          }

          if (decision.action === 'capture') {
            // Never capture a marketing/sales/home screen if product pages/links remain reachable.
            if (currentIsSales && (rankedLinks.length > 0 || (step < MAX_EXPLORE_STEPS - 2 && safeClickables.length > 0))) {
              if (rankedLinks[0]) {
                decision = { action: 'navigate', url: rankedLinks[0].url };
              } else {
                const candidateClick = safeClickables.find(
                  (c) => !c.href || !isSalesOrMarketingUrl(safeResolveSameSiteUrl(c.href, currentUrl, allowedSites) ?? currentUrl),
                );
                decision = candidateClick ? { action: 'click', element: candidateClick.index } : { action: 'done' };
              }
            }
          }

          if (decision.action === 'done') {
            if (results.length > 0) break;
            if (rankedLinks[0]) {
              decision = { action: 'navigate', url: rankedLinks[0].url };
            } else if (!capturedKeys.has(currentKey)) {
              decision = { action: 'capture', title: snap.title, reason: 'Primary screen' };
            } else {
              break;
            }
          }

          if (decision.action === 'capture') {
            if (!capturedKeys.has(currentKey)) {
              const screenshot = await captureScrolledScreenshot(page, viewport);
              capturedKeys.add(currentKey);
              results.push({
                url: currentUrl,
                title: (decision.title?.trim() || snap.title || formatHostAndPath(currentUrl)).slice(0, 100),
                screenshot,
                links: snap.links,
                textExcerpt: snap.textExcerpt,
                relevanceReason: (decision.reason?.trim() || 'Inside-the-product view').slice(0, 140),
                kind: currentIsSales ? 'home' : 'product',
              });
            }
            if (results.length >= maxPages) break;

            const nextSafeUrl = safeResolveSameSiteUrl(decision.nextUrl, currentUrl, allowedSites);
            const nextClickValid =
              decision.nextElement != null ? safeClickables.find((c) => c.index === decision.nextElement) : undefined;
            if (nextSafeUrl && !capturedKeys.has(canonicalPageKey(nextSafeUrl)) && !isSalesOrMarketingUrl(nextSafeUrl)) {
              await page.goto(nextSafeUrl, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS }).catch(() => undefined);
              await settlePlaywrightPage(page);
              await waitForContentReady(page);
            } else if (nextClickValid) {
              visitedSteps.add(`${currentKey}:click:${nextClickValid.index}`);
              await clickDemoElementByIndex(page, nextClickValid.index, DEMO_INDEX_ATTRIBUTE);
              await settlePlaywrightPage(page);
              await waitForContentReady(page);
            } else if (rankedLinks[0]) {
              await page.goto(rankedLinks[0].url, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS }).catch(() => undefined);
              await settlePlaywrightPage(page);
              await waitForContentReady(page);
            } else {
              const fallbackClick = safeClickables.find((c) => !visitedSteps.has(`${currentKey}:click:${c.index}`));
              if (!fallbackClick) break;
              visitedSteps.add(`${currentKey}:click:${fallbackClick.index}`);
              await clickDemoElementByIndex(page, fallbackClick.index, DEMO_INDEX_ATTRIBUTE);
              await settlePlaywrightPage(page);
              await waitForContentReady(page);
            }
            continue;
          }

          if (decision.action === 'navigate') {
            const safeTarget = safeResolveSameSiteUrl(decision.url, currentUrl, allowedSites) ?? rankedLinks[0]?.url ?? null;
            if (safeTarget && !visitedSteps.has(`nav:${canonicalPageKey(safeTarget)}`)) {
              visitedSteps.add(`nav:${canonicalPageKey(safeTarget)}`);
              await page.goto(safeTarget, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS }).catch(() => undefined);
              await settlePlaywrightPage(page);
              await waitForContentReady(page);
              continue;
            }
          }

          if (decision.action === 'click') {
            const validTarget =
              decision.element != null
                ? safeClickables.find((c) => c.index === decision.element)
                : safeClickables.find((c) => !visitedSteps.has(`${currentKey}:click:${c.index}`));
            if (validTarget) {
              visitedSteps.add(`${currentKey}:click:${validTarget.index}`);
              const clicked = await clickDemoElementByIndex(page, validTarget.index, DEMO_INDEX_ATTRIBUTE);
              await settlePlaywrightPage(page);
              await waitForContentReady(page);
              if (clicked) continue;
            }
          }

          if (rankedLinks[0] && !visitedSteps.has(`nav:${canonicalPageKey(rankedLinks[0].url)}`)) {
            visitedSteps.add(`nav:${canonicalPageKey(rankedLinks[0].url)}`);
            await page.goto(rankedLinks[0].url, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS }).catch(() => undefined);
            await settlePlaywrightPage(page);
            await waitForContentReady(page);
            continue;
          }
          break;
        }
        return results;
      }

      // Direct non-authenticated URL capture (when user explicitly supplies product page URLs).
      await context.addInitScript(lockDemoPage);
      await page.evaluate(lockDemoPage).catch(() => undefined);

      for (let index = 0; index < urls.length; index += 1) {
        const targetUrl = urls[index];
        try {
          const response = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: PAGE_NAVIGATION_TIMEOUT_MS });
          if (!response || response.status() >= 400) continue;
          await page.waitForLoadState('networkidle', { timeout: PAGE_SETTLE_TIMEOUT_MS }).catch(() => undefined);
          await waitForContentReady(page);
          if (await isPasswordFieldVisible(page)) continue;

          const screenshot = await captureScrolledScreenshot(page, viewport);
          const meta = await page.evaluate(
            (collectLinks) => {
              const title = (document.title || '').replace(/\s+/g, ' ').trim().slice(0, 100);
              const mainEl = document.querySelector('main') || document.body;
              const textExcerpt = ((mainEl as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
              if (!collectLinks) return { title, textExcerpt, links: [] as { url: string; text: string }[] };
              const rawLinks: { url: string; text: string }[] = [];
              for (const anchor of Array.from(document.querySelectorAll('a[href]'))) {
                if (rawLinks.length >= 100) break;
                const href = (anchor as HTMLAnchorElement).href;
                if (!href) continue;
                const text = ((anchor as HTMLElement).innerText || anchor.getAttribute('aria-label') || anchor.getAttribute('title') || '')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 80);
                rawLinks.push({ url: href, text });
              }
              return { title, textExcerpt, links: rawLinks };
            },
            Boolean(discoverLinksOnFirst && index === 0),
          );

          results.push({
            url: page.url() || targetUrl,
            title: meta.title || formatHostAndPath(targetUrl),
            screenshot,
            links: meta.links,
            textExcerpt: meta.textExcerpt,
          });
        } catch {
          // Skip subpages that time out or refuse rendering; first page missing is checked by caller.
        }
      }
      return results;
    } finally {
      await browser.close().catch(() => undefined);
    }
  };
}

const ProductExploreDecisionSchema = z.object({
  action: z.enum(['capture', 'click', 'navigate', 'done']),
  element: z.number().int().nullable().optional(),
  url: z.string().nullable().optional(),
  nextElement: z.number().int().nullable().optional(),
  nextUrl: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
});

const PagePickSchema = z.object({
  pages: z
    .array(
      z.object({
        url: z.string(),
        title: z.string(),
        kind: z.enum(AD_STUDIO_SITE_PAGE_KINDS),
        reason: z.string(),
      }),
    )
    .max(AD_STUDIO_SITE_SCROLL_MAX_PAGES),
});

const PageNarrationSchema = z.object({
  lines: z.array(
    z.object({
      id: z.string(),
      voiceover: z.string(),
    }),
  ),
});

async function refineSelectedPagesWithLlm(params: {
  candidates: ReturnType<typeof rankCandidateSitePages>;
  discoveredLinks: readonly { url: string; text: string }[];
  brief: AdStudioBriefModel;
  llm: AdStudioLlm;
}): Promise<{ url: string; suggestedTitle: string; kind: AdStudioSitePageKind; reason: string }[] | null> {
  if (params.discoveredLinks.length === 0) return null;
  const nonSalesLinks = params.discoveredLinks.filter((l) => !isSalesOrMarketingUrl(l.url));
  const shortlist = (nonSalesLinks.length > 0 ? nonSalesLinks : params.discoveredLinks).slice(0, 25);
  const candidateUrls = new Set(shortlist.map((l) => l.url));
  try {
    const picked = await params.llm.generateJson({
      schema: PagePickSchema,
      system:
        'You select up to 3 INSIDE-THE-PRODUCT website pages (such as course questions, interactive samples, dashboards, exercises, or app screens) to screenshot and turn into scrolling clips inside a video ad. Never pick marketing homepages, pricing, about, FAQ, contact, enrollment, or checkout sales pages when inside-product pages exist. Only pick URLs from the supplied list.',
      user: JSON.stringify({
        startUrl: params.candidates[0]?.url,
        adName: params.brief.name,
        productDescription: params.brief.product_description,
        objective: params.brief.objective,
        discoveredLinks: shortlist,
      }),
    });
    const valid = picked.pages.filter((item) => candidateUrls.has(item.url) || params.candidates.some((c) => c.url === item.url));
    if (valid.length === 0) return null;
    return valid.slice(0, AD_STUDIO_SITE_SCROLL_MAX_PAGES).map((item) => ({
      url: item.url,
      suggestedTitle: item.title.trim().slice(0, 80) || formatHostAndPath(item.url),
      kind: item.kind,
      reason: item.reason.trim().slice(0, 140),
    }));
  } catch {
    return null;
  }
}

export async function vocalizeLinesBestEffort(params: {
  organizationId: string;
  projectId: string;
  briefId: string;
  actorId: string;
  brief: AdStudioBriefModel;
  lines: readonly { id: string; text: string }[];
  llm: AdStudioLlm | null | undefined;
  now: Date;
}): Promise<Map<string, string>> {
  const nonEmpty = params.lines.filter((line) => line.text.trim().length > 0);
  if (!isHebrewLanguage(params.brief.language) || !params.llm || nonEmpty.length === 0) {
    return new Map();
  }
  try {
    const checkCtx = await vocalizeCheckContext(params.brief);
    return await vocalizeAndVerify({
      organizationId: params.organizationId,
      projectId: params.projectId,
      actorId: params.actorId,
      llm: params.llm,
      now: params.now,
      briefId: params.briefId,
      lines: nonEmpty,
      context: checkCtx,
    });
  } catch {
    return new Map();
  }
}

export async function generateScrollPageNarrations(params: {
  organizationId: string;
  projectId: string;
  briefId: string;
  actorId: string;
  brief: AdStudioBriefModel;
  pages: readonly {
    tempId: string;
    url: string;
    title: string;
    kind: AdStudioSitePageKind;
    relevanceReason: string;
    textExcerpt: string;
  }[];
  llm: AdStudioLlm | null | undefined;
  now: Date;
}): Promise<Map<string, { voiceover: string; pronunciation?: string }>> {
  const result = new Map<string, { voiceover: string; pronunciation?: string }>();
  if (params.pages.length === 0 || !params.llm) return result;

  const llm = params.llm;
  try {
    const generated = await meteredCall(
      {
        organizationId: params.organizationId,
        projectId: params.projectId,
        actorId: params.actorId,
        llm,
        now: params.now,
      },
      'site_analysis',
      params.briefId,
      () =>
        llm.generateJson({
          schema: PageNarrationSchema,
          effort: 'low',
          system: [
            'You write crisp voice-over narration lines in the requested ad language for scrolling inside-the-product clips.',
            'These clips are woven right after the opening hook scene and before the next scene of the video ad.',
            'For each page id, write ONE natural sentence (around 6 to 12 words) that showcases what the customer experiences inside the real product on that screen, grounded strictly in the provided screen title and excerpt.',
            'Do not invent statistics, prices, guarantees, or stage directions, and flow naturally from the opening hook.',
          ].join(' '),
          user: JSON.stringify({
            language: languageName(params.brief.language),
            adName: params.brief.name,
            productDescription: params.brief.product_description,
            openingHookVoiceover: params.brief.scenes[0]?.voiceover ?? '',
            nextSceneVoiceover: params.brief.scenes[1]?.voiceover ?? '',
            pages: params.pages.map((p) => ({
              id: p.tempId,
              url: p.url,
              title: p.title,
              kind: p.kind,
              reason: p.relevanceReason,
              excerpt: p.textExcerpt.slice(0, 300),
            })),
          }),
        }),
    );

    for (const item of generated.lines) {
      const clean = item.voiceover.replace(/\s+/g, ' ').trim().slice(0, 240);
      if (clean) result.set(item.id, { voiceover: clean });
    }
  } catch {
    // Best-effort narration writing: still keep the visual product clips if text generation fails.
  }

  if (result.size > 0) {
    const pronunciations = await vocalizeLinesBestEffort({
      organizationId: params.organizationId,
      projectId: params.projectId,
      briefId: params.briefId,
      actorId: params.actorId,
      brief: params.brief,
      lines: [...result.entries()].map(([id, value]) => ({ id, text: value.voiceover })),
      llm,
      now: params.now,
    });
    for (const [id, pronunciation] of pronunciations) {
      const entry = result.get(id);
      if (entry && pronunciation) {
        result.set(id, { ...entry, pronunciation });
      }
    }
  }

  return result;
}

async function renderVisualPageScroll(params: {
  screenshotBytes: Buffer;
  format: AdStudioFormat;
  resolution: string;
  spokenText: string;
  renderScroll: typeof renderScrollingPageVideo;
  runner: FfmpegRunner;
  outputVideoPath: string;
}): Promise<{ durationSeconds: number; narratedVoice: null }> {
  const durationSeconds = estimateScrollClipSeconds(params.spokenText);
  try {
    await params.renderScroll({
      imageBytes: params.screenshotBytes,
      output: params.outputVideoPath,
      format: params.format,
      resolution: params.resolution,
      durationSeconds,
      runner: params.runner,
    });
  } catch (error) {
    if (error instanceof FfmpegUnavailableError) throw new AdStudioSiteScrollError('ffmpeg_unavailable');
    if (error instanceof FfmpegFailedError) throw new AdStudioSiteScrollError('ffmpeg_failed');
    throw error;
  }
  return { durationSeconds, narratedVoice: null };
}

async function prepareUploadedScrollImage(bytes: Buffer): Promise<{ bytes: Buffer; mimeType: 'image/png' }> {
  if (bytes.length > AD_STUDIO_MAX_GALLERY_IMAGE_UPLOAD_BYTES) {
    throw new AdStudioGalleryRequestError('media_too_large');
  }
  const sniffed = sniffReferenceMimeType(bytes);
  if (!sniffed && !isWebpBytes(bytes)) {
    throw new AdStudioGalleryRequestError('unsupported_media');
  }
  try {
    const out = await sharp(bytes, { failOn: 'error' }).rotate().png().toBuffer();
    return { bytes: out, mimeType: 'image/png' };
  } catch {
    throw new AdStudioGalleryRequestError('unsupported_media');
  }
}

function briefVideoContext(brief: AdStudioBriefModel) {
  return {
    format: brief.video_format,
    language: brief.language,
    voice: voiceDescription(brief.narrator_voice),
    settings: brief.video_settings ?? null,
  };
}

/**
 * Scans inside-the-product pages using saved Demo Access, or an explicit user-entered
 * product URL when scanning without demo access:
 * 1. Rejects with `demo_access_required` when no demo access exists and no explicit `siteUrl` was passed
 *    (so marketing/sales landing pages are never silently scanned instead of product screens).
 * 2. Uses one authenticated Chromium context to log in via `demo-access` credentials and explore
 *    real product views (course questions, exercises, dashboards), generating & vocalizing voice-over
 *    narration per clip when LLM + TTS are available.
 */
export async function scanBriefSitePages(
  ctx: {
    organizationId: string;
    projectId: string;
    briefId: string;
    actorId: string;
    siteUrl?: string | null;
    requireDemoAccess?: boolean;
  },
  deps: {
    storage?: AdStudioMediaStorage;
    capturer?: SitePageCapturer;
    renderScrollingVideo?: typeof renderScrollingPageVideo;
    runner?: FfmpegRunner;
    llm?: AdStudioLlm | null;
    tts?: AdStudioTts | null;
    kms?: KmsProvider | null;
    now?: Date;
  } = {},
): Promise<AdStudioSiteScrollPageView[]> {
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const now = deps.now ?? new Date();

  let demoMeta = null;
  try {
    demoMeta = await getAdStudioDemoAccess(ctx.organizationId, ctx.projectId, null);
  } catch {
    demoMeta = null;
  }
  let demoCredentials: SitePageCapturerCredentials | null = null;
  if (demoMeta) {
    if (demoMeta.publicSite) {
      demoCredentials = {
        loginUrl: demoMeta.loginUrl,
        username: '',
        password: '',
        notes: demoMeta.notes,
        publicSite: true,
      };
    } else {
      const kms = deps.kms !== undefined ? deps.kms : serverKms();
      if (!kms) {
        throw new AdStudioSiteScrollError('login_failed', 'Vault is not configured to decrypt product demo credentials.');
      }
      let revealed = null;
      try {
        revealed = await revealAdStudioDemoAccess(ctx.organizationId, ctx.projectId, kms);
      } catch {
        revealed = null;
      }
      if (!revealed) {
        throw new AdStudioSiteScrollError('demo_access_required');
      }
      demoCredentials = revealed;
    }
  } else if (ctx.requireDemoAccess || !ctx.siteUrl?.trim()) {
    throw new AdStudioSiteScrollError('demo_access_required');
  }

  const explicitUrl = ctx.siteUrl?.trim() ? normalizeSitePageUrl(ctx.siteUrl.trim()) : null;
  if (ctx.siteUrl?.trim() && !explicitUrl) {
    throw new AdStudioSiteScrollError('invalid_url');
  }

  const entryUrl = demoCredentials ? normalizeSitePageUrl(demoCredentials.loginUrl) : explicitUrl;
  if (!entryUrl) {
    throw new AdStudioSiteScrollError('invalid_url');
  }

  const addressGuard =
    adStudioRuntime().demoAddressCheck ??
    (async (target: string) => {
      await assertPublicHttpsUrl(target);
    });
  try {
    await addressGuard(entryUrl);
    if (explicitUrl && explicitUrl !== entryUrl) {
      await addressGuard(explicitUrl);
    }
  } catch {
    throw new AdStudioSiteScrollError('address_blocked');
  }

  const startSite = siteOf(entryUrl);
  const allowedSites = new Set(startSite ? [startSite] : []);
  if (explicitUrl) {
    const explicitSite = siteOf(explicitUrl);
    if (explicitSite) allowedSites.add(explicitSite);
  }
  const navState = { loggedIn: Boolean(!demoCredentials || demoCredentials.publicSite), sites: allowedSites };
  const cachedGuard = cachedAddressCheck(addressGuard);
  const allowRequest = async (req: { url: string; method: string; isNavigation: boolean }) =>
    (await decideDemoRequest(req, navState, cachedGuard)) === 'allow';

  const capturer = deps.capturer ?? adStudioRuntime().sitePageCapturer ?? createPlaywrightSitePageCapturer();
  const llm = deps.llm ?? null;
  const decideProductStep = llm
    ? async (input: {
        step: number;
        maxSteps: number;
        capturedUrls: readonly string[];
        url: string;
        title: string;
        headings: readonly string[];
        textExcerpt: string;
        clickables: readonly DemoClickable[];
        links: readonly { url: string; text: string }[];
      }): Promise<ProductExploreDecision> => {
        try {
          const picked = await meteredCall(
            {
              organizationId: ctx.organizationId,
              projectId: ctx.projectId,
              actorId: ctx.actorId,
              llm,
              now,
            },
            'site_analysis',
            ctx.briefId,
            () =>
              llm.generateJson({
                schema: ProductExploreDecisionSchema,
                effort: 'low',
                system: [
                  'You guide a browser inside a software/education product to capture 3 distinct INSIDE-THE-PRODUCT screens for scrolling clips in a video ad.',
                  'NEVER capture a marketing landing page, homepage, pricing, about, FAQ, contact, enrollment/checkout sales page, or sign-in screen.',
                  'Capture real product screens in action (such as course questions, interactive sample tests, simulations, lessons, student dashboards, or workspaces).',
                  'If the current view is only an overview or menu/list, choose "click" or "navigate" into a deeper content screen (like a specific course/question/sample screen) first.',
                  'Follow the customer notes closely. Choose "capture" only when the current screen clearly shows real inside-the-product experience; you may also pass nextElement or nextUrl alongside "capture" to jump straight to the next product screen.',
                ].join(' '),
                user: JSON.stringify({
                  adName: brief.name,
                  productDescription: brief.product_description,
                  objective: brief.objective,
                  customerNotes: demoCredentials?.notes ?? '',
                  step: input.step + 1,
                  maxSteps: input.maxSteps,
                  capturedCount: input.capturedUrls.length,
                  capturedUrls: input.capturedUrls,
                  currentUrl: input.url,
                  title: input.title,
                  headings: input.headings,
                  textExcerpt: input.textExcerpt.slice(0, 350),
                  clickables: input.clickables.map((c) => `${c.index}. [${c.role}] ${c.name}${c.href ? ` (${c.href})` : ''}`),
                  discoveredProductLinks: input.links,
                }),
              }),
          );
          return picked;
        } catch {
          const fallbackUrl = input.links[0]?.url ?? null;
          if (!isSalesOrMarketingUrl(input.url) && !input.capturedUrls.includes(input.url)) {
            return {
              action: 'capture',
              nextUrl: fallbackUrl,
              title: input.title,
              reason: 'Inside-the-product view',
            };
          }
          if (fallbackUrl) return { action: 'navigate', url: fallbackUrl };
          const clickCandidate = input.clickables[0];
          return clickCandidate ? { action: 'click', element: clickCandidate.index } : { action: 'done' };
        }
      }
    : undefined;

  let captures: SitePageCaptureResult[];
  const secrets = demoCredentials ? [demoCredentials.password, demoCredentials.username] : [];
  try {
    if (demoCredentials) {
      captures = await capturer({
        urls: explicitUrl ? [explicitUrl] : [entryUrl],
        format: brief.video_format,
        discoverLinksOnFirst: true,
        allowRequest,
        credentials: demoCredentials,
        productContext: {
          adName: brief.name,
          productDescription: brief.product_description,
          objective: brief.objective,
          language: brief.language,
          notes: demoCredentials.notes,
          maxPages: AD_STUDIO_SITE_SCROLL_MAX_PAGES,
        },
        decideProductStep,
        onAuthenticatedSite: (landedUrl) => {
          const site = siteOf(landedUrl);
          if (site) allowedSites.add(site);
          navState.loggedIn = true;
        },
      });
    } else {
      const startUrl = entryUrl;
      const firstCaptureList = await capturer({
        urls: [startUrl],
        format: brief.video_format,
        discoverLinksOnFirst: true,
        allowRequest,
      });
      const firstCapture = firstCaptureList[0];
      if (!firstCapture || firstCapture.screenshot.byteLength === 0) {
        throw new AdStudioSiteScrollError('site_unreachable');
      }

      const ranked = rankCandidateSitePages({
        startUrl: firstCapture.url || startUrl,
        links: firstCapture.links,
        adName: brief.name,
        productDescription: brief.product_description,
        objective: brief.objective,
        maxPages: AD_STUDIO_SITE_SCROLL_MAX_PAGES,
      });

      const aiRefined = llm
        ? await refineSelectedPagesWithLlm({
            candidates: ranked,
            discoveredLinks: firstCapture.links,
            brief,
            llm,
          })
        : null;

      const pickedPlan =
        aiRefined && aiRefined.length > 0
          ? aiRefined
          : ranked.map((entry) => ({
              url: entry.url,
              suggestedTitle: entry.suggestedTitle,
              kind: entry.kind,
              reason: entry.kind === 'home' ? 'Primary site page' : 'Relevant product page for this ad',
            }));

      const extraUrls = pickedPlan
        .map((entry) => entry.url)
        .filter((url) => canonicalPageKey(url) !== canonicalPageKey(firstCapture.url) && canonicalPageKey(url) !== canonicalPageKey(startUrl));
      const extraCaptures =
        extraUrls.length > 0
          ? await capturer({
              urls: extraUrls,
              format: brief.video_format,
              discoverLinksOnFirst: false,
              allowRequest,
            })
          : [];

      const captureByKey = new Map<string, SitePageCaptureResult>([
        [canonicalPageKey(startUrl), firstCapture],
        [canonicalPageKey(firstCapture.url), firstCapture],
      ]);
      for (const item of extraCaptures) {
        if (item.screenshot.byteLength > 0) {
          captureByKey.set(canonicalPageKey(item.url), item);
        }
      }

      captures = [];
      const seenKeys = new Set<string>();
      for (const entry of pickedPlan) {
        const cap = captureByKey.get(canonicalPageKey(entry.url));
        if (!cap) continue;
        const k = canonicalPageKey(cap.url || entry.url);
        if (seenKeys.has(k)) continue;
        seenKeys.add(k);
        captures.push({
          ...cap,
          title: cap.title || entry.suggestedTitle,
          kind: entry.kind,
          relevanceReason: entry.reason,
        });
      }
      if (captures.length === 0) {
        captures.push(firstCapture);
      }
    }
  } catch (error) {
    if (error instanceof AdStudioSiteScrollError) throw error;
    const message = redactSecrets(error instanceof Error ? error.message : String(error), secrets);
    console.error('[ad-studio] site-scroll capture failed', { briefId: brief.id, error: message });
    throw new AdStudioSiteScrollError('site_unreachable');
  }

  const validCaptures = captures.filter((c) => c.screenshot && c.screenshot.byteLength > 0).slice(0, AD_STUDIO_SITE_SCROLL_MAX_PAGES);
  if (validCaptures.length === 0) {
    throw new AdStudioSiteScrollError('site_unreachable');
  }

  const preparedTargets = validCaptures.map((cap, index) => {
    const url = cap.url || entryUrl;
    const kind: AdStudioSitePageKind = cap.kind ?? (isSalesOrMarketingUrl(url) ? 'home' : 'product');
    const title = (cap.title || formatHostAndPath(url)).slice(0, 100);
    const relevanceReason = (cap.relevanceReason || (demoCredentials ? 'Inside-the-product screen' : 'Relevant product page')).slice(0, 140);
    return {
      tempId: `p-${index + 1}`,
      url,
      title,
      kind,
      relevanceReason,
      textExcerpt: cap.textExcerpt ?? '',
      capture: cap,
    };
  });

  const narrationMap = await generateScrollPageNarrations({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    actorId: ctx.actorId,
    brief,
    pages: preparedTargets,
    llm,
    now,
  });

  const storage = deps.storage ?? resolveAdStudioMediaStorage();
  const renderScroll = deps.renderScrollingVideo ?? adStudioRuntime().renderScrollingVideo ?? renderScrollingPageVideo;
  const runner = deps.runner ?? defaultFfmpegRunner();
  const resolution = normalizeVideoSettings(brief.video_settings).resolution;
  const capturedOn = now.toISOString();
  const workDir = await mkdtemp(path.join(tmpdir(), 'ad-studio-site-scan-'));

  const storedPages: AdStudioSiteScrollPage[] = [];
  const usedKeys = new Set<string>();
  try {
    for (const target of preparedTargets) {
      if (storedPages.length >= AD_STUDIO_SITE_SCROLL_MAX_PAGES) break;
      const urlKey = canonicalPageKey(target.url);
      if (usedKeys.has(urlKey)) continue;
      usedKeys.add(urlKey);

      const pageId = randomUUID();
      const narration = narrationMap.get(target.tempId);
      const voiceover = narration?.voiceover ?? '';
      const pronunciation = narration?.pronunciation;
      const spokenText = (pronunciation || voiceover).trim();
      const videoOut = path.join(workDir, `${pageId}.mp4`);

      const rendered = await renderVisualPageScroll({
        screenshotBytes: target.capture.screenshot,
        format: brief.video_format,
        resolution,
        spokenText,
        renderScroll,
        runner,
        outputVideoPath: videoOut,
      });

      const videoBytes = await readFile(videoOut);
      const screenshotPath = adStudioSitePageScreenshotObjectPath({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        briefId: ctx.briefId,
        pageId,
      });
      const videoPath = adStudioSitePageVideoObjectPath({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        briefId: ctx.briefId,
        pageId,
      });

      await storage.upload(screenshotPath, target.capture.screenshot, 'image/png');
      await storage.upload(videoPath, videoBytes, 'video/mp4');

      // Best-effort save into the project gallery so the screenshot can also be dropped into images or other scenes.
      await saveScreenshotToGalleryBestEffort({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        actorId: ctx.actorId,
        label: target.title,
        description: target.url,
        pngBytes: target.capture.screenshot,
        storage,
        now,
      });

      storedPages.push({
        id: pageId,
        url: target.url,
        title: target.title,
        kind: target.kind,
        relevanceReason: target.relevanceReason,
        screenshotGcsPath: screenshotPath,
        scrollVideoGcsPath: videoPath,
        durationSeconds: rendered.durationSeconds,
        selected: storedPages.length < 2,
        capturedOn,
        ...(voiceover ? { voiceover } : {}),
        ...(pronunciation ? { pronunciation } : {}),
        fromDemoAccess: Boolean(demoCredentials),
        narratedVoice: rendered.narratedVoice,
      });
    }
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }

  await saveAdStudioBriefSitePages({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sitePages: storedPages,
    ...(demoCredentials ? {} : { landingPageUrl: entryUrl }),
    now,
  });

  return storedPages.map((page) => toAdStudioSiteScrollPageView(ctx.organizationId, ctx.projectId, ctx.briefId, page));
}

async function saveScreenshotToGalleryBestEffort(params: {
  organizationId: string;
  projectId: string;
  actorId: string;
  label: string;
  description: string;
  pngBytes: Buffer;
  storage: AdStudioMediaStorage;
  now: Date;
}): Promise<void> {
  try {
    const asset = await createAdStudioGalleryAsset({
      organizationId: params.organizationId,
      projectId: params.projectId,
      kind: 'image',
      source: 'walkthrough',
      label: params.label.slice(0, 80) || 'Website capture',
      description: params.description.slice(0, 300),
      gcsPath: 'pending',
      mimeType: 'image/png',
      byteSize: params.pngBytes.byteLength,
      actorId: params.actorId,
      now: params.now,
    });
    const objectPath = adStudioGalleryObjectPath({
      organizationId: params.organizationId,
      projectId: params.projectId,
      assetId: asset.id,
      mimeType: 'image/png',
    });
    await params.storage.upload(objectPath, params.pngBytes, 'image/png');
    asset.gcs_path = objectPath;
    await asset.save();
  } catch {
    // Full gallery quota or transient storage write must not block the scan itself.
  }
}

/** Saves which scanned site pages are automatically woven into the assembled ad video. */
export async function setBriefSitePageSelection(ctx: {
  organizationId: string;
  projectId: string;
  briefId: string;
  selectedPageIds: readonly string[];
  now?: Date;
}): Promise<AdStudioSiteScrollPageView[]> {
  await ensureOrm();
  const updated = await updateAdStudioBriefSitePageSelection(ctx);
  return (updated.site_pages ?? []).map((page) =>
    toAdStudioSiteScrollPageView(ctx.organizationId, ctx.projectId, ctx.briefId, page),
  );
}

const AD_STUDIO_SITE_CLIP_HARD_MAX_SECONDS = 12;

function clampSiteClipSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS;
  return Math.min(AD_STUDIO_SITE_CLIP_HARD_MAX_SECONDS, Math.max(AD_STUDIO_SITE_SCROLL_MIN_SECONDS, Math.round(seconds)));
}

/**
 * Updates one scanned product page's voice-over line, metadata, or duration, re-vocalizes Hebrew
 * nikud when needed, and preserves uploaded video clips (`keepExistingVideo` or `mediaKind: 'video'`).
 */
export async function updateBriefSitePageNarration(
  ctx: {
    organizationId: string;
    projectId: string;
    briefId: string;
    actorId: string;
    pageId: string;
    voiceover?: string;
    pronunciation?: string;
    title?: string;
    durationSeconds?: number;
    keepExistingVideo?: boolean;
  },
  deps: {
    storage?: AdStudioMediaStorage;
    renderScrollingVideo?: typeof renderScrollingPageVideo;
    runner?: FfmpegRunner;
    llm?: AdStudioLlm | null;
    tts?: AdStudioTts | null;
    now?: Date;
  } = {},
): Promise<AdStudioSiteScrollPageView[]> {
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const pages = brief.site_pages ?? [];
  const targetIndex = pages.findIndex((entry) => entry.id === ctx.pageId);
  if (targetIndex < 0) {
    throw new AdStudioSiteScrollError('page_not_found');
  }
  const existing = pages[targetIndex]!;
  const now = deps.now ?? new Date();
  const rawVoiceover = ctx.voiceover !== undefined ? ctx.voiceover : (existing.voiceover ?? '');
  const voiceover = rawVoiceover.replace(/\s+/g, ' ').trim().slice(0, 240);

  let pronunciation: string | undefined;
  if (voiceover.length > 0) {
    if (ctx.pronunciation !== undefined && ctx.pronunciation.trim().length > 0) {
      pronunciation = ctx.pronunciation.replace(/\s+/g, ' ').trim().slice(0, 320);
    } else if (ctx.pronunciation === undefined && voiceover === (existing.voiceover ?? '').trim() && existing.pronunciation) {
      pronunciation = existing.pronunciation;
    } else {
      const vocalized = await vocalizeLinesBestEffort({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        briefId: ctx.briefId,
        actorId: ctx.actorId,
        brief,
        lines: [{ id: existing.id, text: voiceover }],
        llm: deps.llm,
        now,
      });
      pronunciation = vocalized.get(existing.id);
    }
  }

  const preserveVideo = ctx.keepExistingVideo === true || existing.mediaKind === 'video';
  let updatedDuration =
    ctx.durationSeconds !== undefined
      ? clampSiteClipSeconds(ctx.durationSeconds)
      : existing.durationSeconds || AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS;
  let updatedNarratedVoice: string | null = null;

  if (!preserveVideo) {
    const storage = deps.storage ?? resolveAdStudioMediaStorage();
    const renderScroll = deps.renderScrollingVideo ?? adStudioRuntime().renderScrollingVideo ?? renderScrollingPageVideo;
    const runner = deps.runner ?? defaultFfmpegRunner();
    const resolution = normalizeVideoSettings(brief.video_settings).resolution;
    const pngBytes = await readAdStudioObject(storage, existing.screenshotGcsPath, AD_STUDIO_MAX_GALLERY_IMAGE_UPLOAD_BYTES);

    const workDir = await mkdtemp(path.join(tmpdir(), 'ad-studio-page-narration-'));
    try {
      const videoOut = path.join(workDir, `${existing.id}.mp4`);
      const rendered = await renderVisualPageScroll({
        screenshotBytes: pngBytes,
        format: brief.video_format,
        resolution,
        spokenText: (pronunciation || voiceover).trim(),
        renderScroll,
        runner,
        outputVideoPath: videoOut,
      });
      const videoBytes = await readFile(videoOut);
      await storage.upload(existing.scrollVideoGcsPath, videoBytes, 'video/mp4');
      updatedDuration = ctx.durationSeconds !== undefined ? clampSiteClipSeconds(ctx.durationSeconds) : rendered.durationSeconds;
      updatedNarratedVoice = rendered.narratedVoice;
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  const cleanTitle = ctx.title?.trim() ? ctx.title.replace(/\s+/g, ' ').trim().slice(0, 100) : existing.title;
  const nextPages: AdStudioSiteScrollPage[] = pages.map((page, index) => {
    if (index !== targetIndex) return page;
    const { voiceover: _prevVoiceover, pronunciation: _prevPronunciation, ...rest } = page;
    return {
      ...rest,
      title: cleanTitle,
      voiceover,
      ...(pronunciation ? { pronunciation } : {}),
      durationSeconds: updatedDuration,
      narratedVoice: updatedNarratedVoice,
    };
  });

  await saveAdStudioBriefSitePages({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sitePages: nextPages,
    now,
  });

  return nextPages.map((page) => toAdStudioSiteScrollPageView(ctx.organizationId, ctx.projectId, ctx.briefId, page));
}

async function extractVideoThumbPng(
  videoBytes: Buffer,
  runner: FfmpegRunner,
): Promise<Buffer> {
  const workDir = await mkdtemp(path.join(tmpdir(), 'ad-studio-site-thumb-'));
  try {
    const inFile = path.join(workDir, 'clip.mp4');
    const outFile = path.join(workDir, 'thumb.png');
    await writeFile(inFile, videoBytes);
    await runFfmpeg(videoFrameArgs(inFile, outFile, 0.5), runner);
    const frame = await readFile(outFile);
    if (frame.byteLength > 0) return frame;
  } catch {
    // Fall back to a minimal valid PNG when ffmpeg is unavailable in stubbed tests.
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
  return sharp({
    create: { width: 24, height: 24, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } },
  })
    .png()
    .toBuffer();
}

/**
 * Uploads or replaces a custom MP4/MOV/WebM product or gameplay video clip (and optional thumbnail
 * PNG/JPEG) directly on `brief.site_pages` so it weaves into `assembleBriefVideo` with unified TTS.
 */
export async function upsertBriefSitePageClip(
  ctx: {
    organizationId: string;
    projectId: string;
    briefId: string;
    actorId: string;
  },
  input: {
    pageId?: string;
    upload?: { bytes: Buffer; fileName?: string | null };
    source?: AdStudioGallerySourceRef;
    screenshotBytes?: Buffer;
    title: string;
    url?: string;
    kind?: AdStudioSitePageKind;
    relevanceReason?: string;
    voiceover?: string;
    pronunciation?: string;
    durationSeconds?: number;
    selected?: boolean;
    alsoSaveToGallery?: boolean;
  },
  deps: {
    storage?: AdStudioMediaStorage;
    runner?: FfmpegRunner;
    llm?: AdStudioLlm | null;
    now?: Date;
  } = {},
): Promise<{ page: AdStudioSiteScrollPageView; sitePages: AdStudioSiteScrollPageView[] }> {
  await ensureOrm();
  const storage = deps.storage ?? resolveAdStudioMediaStorage();
  const runner = deps.runner ?? defaultFfmpegRunner();
  const now = deps.now ?? new Date();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const existingPages = brief.site_pages ?? [];
  const existingIndex = input.pageId ? existingPages.findIndex((entry) => entry.id === input.pageId) : -1;
  if (input.pageId && existingIndex < 0) {
    throw new AdStudioSiteScrollError('page_not_found');
  }
  const existing = existingIndex >= 0 ? existingPages[existingIndex] : undefined;

  let rawVideoBytes: Buffer;
  let startSeconds: number | undefined;
  let endSeconds: number | undefined;
  if (input.upload) {
    rawVideoBytes = input.upload.bytes;
  } else if (input.source) {
    const resolved = await resolveGallerySource(
      { organizationId: ctx.organizationId, projectId: ctx.projectId },
      input.source,
      'video',
      { storage, runner },
    );
    rawVideoBytes = resolved.bytes;
    startSeconds = resolved.startSeconds;
    endSeconds = resolved.endSeconds;
  } else {
    throw new AdStudioGalleryRequestError('invalid_input');
  }

  const aspectRatio = AD_STUDIO_ASPECT_RATIO[brief.video_format];
  const rawResolution = normalizeVideoSettings(brief.video_settings).resolution;
  const resolution = rawResolution === '1080p' ? '1080p' : '720p';
  const requestedDuration = input.durationSeconds !== undefined ? clampSiteClipSeconds(input.durationSeconds) : undefined;
  const normalized = await normalizeVideoClipForScene({
    bytes: rawVideoBytes,
    aspectRatio,
    resolution,
    ...(requestedDuration !== undefined ? { durationSeconds: requestedDuration } : {}),
    startSeconds,
    endSeconds,
    runner,
  });

  const cleanTitle = input.title.replace(/\s+/g, ' ').trim().slice(0, 100) || existing?.title || 'Product clip';
  if (input.upload && input.alsoSaveToGallery) {
    await addUploadedGalleryAsset(
      { organizationId: ctx.organizationId, projectId: ctx.projectId, actorId: ctx.actorId },
      { bytes: input.upload.bytes, fileName: input.upload.fileName, label: cleanTitle },
      { storage, runner, now },
    ).catch(() => null);
  }

  const pngBytes = input.screenshotBytes
    ? (await prepareUploadedScrollImage(input.screenshotBytes)).bytes
    : await extractVideoThumbPng(normalized.bytes, runner);

  const pageId = existing?.id ?? randomUUID();
  const cleanVoiceover =
    input.voiceover !== undefined
      ? input.voiceover.replace(/\s+/g, ' ').trim().slice(0, 240)
      : (existing?.voiceover ?? '').trim();

  let pronunciation: string | undefined;
  if (cleanVoiceover.length > 0) {
    if (input.pronunciation !== undefined && input.pronunciation.trim().length > 0) {
      pronunciation = input.pronunciation.replace(/\s+/g, ' ').trim().slice(0, 320);
    } else if (input.pronunciation === undefined && existing && cleanVoiceover === (existing.voiceover ?? '').trim() && existing.pronunciation) {
      pronunciation = existing.pronunciation;
    } else {
      const vocalized = await vocalizeLinesBestEffort({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        briefId: ctx.briefId,
        actorId: ctx.actorId,
        brief,
        lines: [{ id: pageId, text: cleanVoiceover }],
        llm: deps.llm,
        now,
      });
      pronunciation = vocalized.get(pageId);
    }
  }

  const screenshotPath = adStudioSitePageScreenshotObjectPath({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    pageId,
  });
  const videoPath = adStudioSitePageVideoObjectPath({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    pageId,
  });

  await storage.upload(screenshotPath, pngBytes, 'image/png');
  await storage.upload(videoPath, normalized.bytes, 'video/mp4');

  const resolvedUrl =
    (input.url ? normalizeSitePageUrl(input.url) : null) ??
    existing?.url ??
    brief.landing_page_url ??
    'https://product.app';
  const entry: AdStudioSiteScrollPage = {
    id: pageId,
    url: resolvedUrl,
    title: cleanTitle,
    kind: input.kind ?? existing?.kind ?? 'product',
    relevanceReason: (input.relevanceReason ?? existing?.relevanceReason ?? 'Custom product clip').trim().slice(0, 140),
    screenshotGcsPath: screenshotPath,
    scrollVideoGcsPath: videoPath,
    durationSeconds: requestedDuration ?? clampSiteClipSeconds(normalized.durationSeconds),
    selected: input.selected ?? existing?.selected ?? true,
    capturedOn: now.toISOString(),
    ...(cleanVoiceover ? { voiceover: cleanVoiceover } : {}),
    ...(pronunciation ? { pronunciation } : {}),
    fromDemoAccess: existing?.fromDemoAccess ?? false,
    mediaKind: 'video',
    narratedVoice: null,
  };

  let nextPages: AdStudioSiteScrollPage[];
  if (existingIndex >= 0) {
    nextPages = existingPages.map((p, i) => (i === existingIndex ? entry : p));
  } else {
    nextPages = [...existingPages];
    while (nextPages.length >= AD_STUDIO_SITE_SCROLL_MAX_PAGES) {
      const dropIndex = nextPages.findIndex((p) => !p.selected);
      nextPages.splice(dropIndex >= 0 ? dropIndex : 0, 1);
    }
    nextPages.push(entry);
  }

  await saveAdStudioBriefSitePages({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sitePages: nextPages,
    now,
  });

  const sitePages = nextPages.map((page) => toAdStudioSiteScrollPageView(ctx.organizationId, ctx.projectId, ctx.briefId, page));
  const page = sitePages.find((item) => item.id === pageId)!;
  return { page, sitePages };
}

/** Removes one `site_pages` entry from a brief. */
export async function removeBriefSitePage(ctx: {
  organizationId: string;
  projectId: string;
  briefId: string;
  pageId: string;
  now?: Date;
}): Promise<AdStudioSiteScrollPageView[]> {
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const pages = brief.site_pages ?? [];
  if (!pages.some((entry) => entry.id === ctx.pageId)) {
    throw new AdStudioSiteScrollError('page_not_found');
  }
  const nextPages = pages.filter((entry) => entry.id !== ctx.pageId);
  await saveAdStudioBriefSitePages({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sitePages: nextPages,
    now: ctx.now,
  });
  return nextPages.map((page) => toAdStudioSiteScrollPageView(ctx.organizationId, ctx.projectId, ctx.briefId, page));
}

/** Reads the stored PNG screenshot/thumbnail bytes of one `site_pages` entry. */
export async function readBriefSitePageScreenshot(
  ctx: { organizationId: string; projectId: string; briefId: string; pageId: string },
  storage: AdStudioMediaStorage = resolveAdStudioMediaStorage(),
): Promise<{ bytes: Buffer; mimeType: 'image/png'; page: AdStudioSiteScrollPageView }> {
  await ensureOrm();
  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const page = (brief.site_pages ?? []).find((entry) => entry.id === ctx.pageId);
  if (!page) {
    throw new AdStudioSiteScrollError('page_not_found');
  }
  const bytes = await readAdStudioObject(storage, page.screenshotGcsPath, AD_STUDIO_MAX_GALLERY_IMAGE_UPLOAD_BYTES);
  return {
    bytes,
    mimeType: 'image/png',
    page: toAdStudioSiteScrollPageView(ctx.organizationId, ctx.projectId, ctx.briefId, page),
  };
}

/**
 * Turns a scanned website screenshot, gallery/uploaded image, or tall page screenshot into a smooth
 * scrolling video clip for a scene (`kind: 'upload'`, 0 AI video quota), mixing separate narration
 * when the scene calls for voice-over and a TTS client is available.
 */
export async function useScrollClipForScene(
  ctx: {
    organizationId: string;
    projectId: string;
    briefId: string;
    sceneId: string;
    actorId: string;
  },
  input: {
    sitePageId?: string;
    source?: AdStudioGallerySourceRef;
    bytes?: Buffer;
    fileName?: string | null;
    label?: string | null;
    alsoSaveToGallery?: boolean;
  },
  deps: {
    storage?: AdStudioMediaStorage;
    renderScrollingVideo?: typeof renderScrollingPageVideo;
    runner?: FfmpegRunner;
    tts?: AdStudioTts | null;
    now?: Date;
  } = {},
): Promise<{ clip: AdStudioClipView; clips: AdStudioClipView[]; videos: AdStudioVideoView[] }> {
  await ensureOrm();
  const storage = deps.storage ?? resolveAdStudioMediaStorage();
  const renderScroll = deps.renderScrollingVideo ?? adStudioRuntime().renderScrollingVideo ?? renderScrollingPageVideo;
  const runner = deps.runner ?? defaultFfmpegRunner();
  const now = deps.now ?? new Date();

  const brief = await getAdStudioBrief(ctx.organizationId, ctx.projectId, ctx.briefId);
  const scene = brief.scenes.find((candidate) => candidate.id === ctx.sceneId);
  if (!scene) {
    throw new AdStudioSiteScrollError('page_not_found');
  }
  const existingClips = await listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId);
  if (existingClips.some((clip) => clip.scene_id === ctx.sceneId && clip.status === 'generating')) {
    throw new AdStudioGalleryRequestError('invalid_input');
  }

  let imageBytes: Buffer;
  let label: string;
  if (input.sitePageId) {
    const page = (brief.site_pages ?? []).find((entry) => entry.id === input.sitePageId);
    if (!page) throw new AdStudioSiteScrollError('page_not_found');
    imageBytes = await readAdStudioObject(storage, page.screenshotGcsPath, AD_STUDIO_MAX_GALLERY_IMAGE_UPLOAD_BYTES);
    label = page.title || formatHostAndPath(page.url);
  } else if (input.source) {
    const resolved = await resolveGallerySource(
      { organizationId: ctx.organizationId, projectId: ctx.projectId },
      input.source,
      'image',
      { storage, runner },
    );
    imageBytes = resolved.bytes;
    label = resolved.label || 'Page scroll';
  } else if (input.bytes) {
    const clean = await prepareUploadedScrollImage(input.bytes);
    imageBytes = clean.bytes;
    label = (input.label ?? '').trim() || galleryLabelFromFileName(input.fileName ?? '') || 'Page scroll';
    if (input.alsoSaveToGallery) {
      await saveScreenshotToGalleryBestEffort({
        organizationId: ctx.organizationId,
        projectId: ctx.projectId,
        actorId: ctx.actorId,
        label,
        description: 'Page screenshot for scrolling clip',
        pngBytes: imageBytes,
        storage,
        now,
      });
    }
  } else {
    throw new AdStudioGalleryRequestError('invalid_input');
  }

  const workDir = await mkdtemp(path.join(tmpdir(), 'ad-studio-scene-scroll-'));
  let videoBytes: Buffer;
  try {
    const rawOut = path.join(workDir, 'scroll.mp4');
    const resolution = normalizeVideoSettings(brief.video_settings).resolution;
    try {
      await renderScroll({
        imageBytes,
        output: rawOut,
        format: brief.video_format,
        resolution,
        durationSeconds: scene.durationSeconds,
        runner,
      });
    } catch (error) {
      if (error instanceof FfmpegUnavailableError) throw new AdStudioSiteScrollError('ffmpeg_unavailable');
      if (error instanceof FfmpegFailedError) throw new AdStudioSiteScrollError('ffmpeg_failed');
      throw error;
    }
    videoBytes = await readFile(rawOut);
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }

  const aspectRatio = AD_STUDIO_ASPECT_RATIO[brief.video_format];
  const rawResolution = normalizeVideoSettings(brief.video_settings).resolution;
  const resolution = rawResolution === '1080p' ? '1080p' : '720p';

  const clip = await createAdStudioClip({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    sceneId: scene.id,
    sceneFingerprint: sceneFingerprint(scene, briefVideoContext(brief)),
    kind: 'upload',
    parentClipId: null,
    prompt: label,
    model: 'site_scroll',
    aspectRatio,
    resolution,
    durationSeconds: scene.durationSeconds,
    requestedBy: ctx.actorId,
    narration: narrationIsSeparate(scene)
      ? {
          text: spokenNarration(scene),
          voice: ttsVoiceName(brief.narrator_voice),
          style: ttsNarrationStyle(brief.narrator_voice, languageName(brief.language)),
        }
      : null,
    now,
  });

  const objectPath = adStudioClipObjectPath({
    organizationId: ctx.organizationId,
    projectId: ctx.projectId,
    briefId: ctx.briefId,
    clipId: clip.id,
  });
  try {
    await storage.upload(objectPath, videoBytes, 'video/mp4');
  } catch (error) {
    await markAdStudioClipFailed(clip, 'storage_error', now);
    throw error;
  }
  await markAdStudioClipReady(clip, { gcsPath: objectPath, now });
  const chosenModel = await chooseAdStudioClip(ctx.organizationId, ctx.projectId, ctx.briefId, clip.id);
  const qaMarked = await recordAdStudioClipQa(
    chosenModel,
    { status: 'skipped', issues: [], transcript: null, model: null },
    now,
  ).catch(() => chosenModel);

  const [clipsAfter, videosAfter] = await Promise.all([
    listAdStudioClips(ctx.organizationId, ctx.projectId, ctx.briefId),
    listAdStudioVideos(ctx.organizationId, ctx.projectId, ctx.briefId),
  ]);

  return {
    clip: toAdStudioClipView(qaMarked),
    clips: clipsAfter.map(toAdStudioClipView),
    videos: videosAfter.map(toAdStudioVideoView),
  };
}
