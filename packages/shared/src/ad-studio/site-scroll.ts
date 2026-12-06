import { AD_STUDIO_MAX_TOTAL_SECONDS } from './scenes';

/**
 * Automated full-page product capture and smooth scrolling video selection:
 * signs into the product using demo access (or scans explicit product pages), captures
 * inside-the-product screens rather than marketing/sales pages, and pairs smooth scrolling clips
 * with voice-over narration.
 */

export const AD_STUDIO_SITE_SCROLL_MAX_PAGES = 3;
export const AD_STUDIO_SITE_SCROLL_MAX_INSERTS = 2;
export const AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS = 4;
export const AD_STUDIO_SITE_SCROLL_MIN_SECONDS = 3;
export const AD_STUDIO_SITE_SCROLL_MAX_SECONDS = 10;

export const AD_STUDIO_SITE_PAGE_KINDS = ['home', 'product', 'page'] as const;
export type AdStudioSitePageKind = (typeof AD_STUDIO_SITE_PAGE_KINDS)[number];

/** Stored record on `AdStudioBriefModel.site_pages`. */
export interface AdStudioSiteScrollPage {
  id: string;
  url: string;
  title: string;
  kind: AdStudioSitePageKind;
  relevanceReason: string;
  screenshotGcsPath: string;
  scrollVideoGcsPath: string;
  durationSeconds: number;
  selected: boolean;
  capturedOn: string;
  /** Optional voice-over narration line spoken over this scrolled clip. */
  voiceover?: string;
  /** Phonetic/vocalized form (e.g., Hebrew nikud) fed to TTS when present. */
  pronunciation?: string;
  /** True when captured from an authenticated (or demo-configured) product session. */
  fromDemoAccess?: boolean;
  /** Whether the stored MP4 is a generated screenshot scroll or an uploaded video clip. */
  mediaKind?: 'scroll' | 'video';
  /** Voice preset/name mixed onto `scrollVideoGcsPath` when audio was baked into the clip. */
  narratedVoice?: string | null;
}

/** Browser view returned by API routes and rendered in the Ad Studio UI. */
export interface AdStudioSiteScrollPageView {
  id: string;
  url: string;
  hostAndPath: string;
  title: string;
  kind: AdStudioSitePageKind;
  relevanceReason: string;
  screenshotUrl: string;
  videoUrl: string;
  durationSeconds: number;
  selected: boolean;
  capturedOn: string;
  voiceover: string;
  pronunciation?: string;
  fromDemoAccess: boolean;
  mediaKind?: 'scroll' | 'video';
  hasNarrationAudio: boolean;
}

export interface RankedSitePageCandidate {
  url: string;
  suggestedTitle: string;
  kind: AdStudioSitePageKind;
  score: number;
}

const NOISE_PATH_PATTERN =
  /\/(auth|login|signin|sign-in|signup|sign-up|register|logout|signout|cart|checkout|basket|privacy|terms|legal|accessibility|access-denied|cookie|policies|wp-admin|admin|account|reset-password|forgot-password)(\/|$)/i;
const BINARY_EXTENSION_PATTERN =
  /\.(pdf|zip|gz|tar|rar|7z|png|jpe?g|webp|gif|svg|ico|mp4|webm|mov|avi|mp3|wav|ogg|css|js|json|xml)(\?|$)/i;
const LOCALE_ROOT_PATTERN = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/i;
const SALES_MARKETING_PATH_PATTERN =
  /\/(pricing|plans?|about(?:-us)?|contact(?:-us)?|faqs?|blog|articles?|news|press|careers?|jobs|testimonials?|reviews|how-it-works|why-us|payment|subscribe|enroll(?:ment)?|buy|purchase|shop|store|sales|landing|promo|offer|affiliate|partners?)(\/|$)/i;
const IN_PRODUCT_PATH_BONUS =
  /\/(app|dashboard|courses?|lessons?|practice|questions?|quiz(?:zes)?|exams?|tests?|simulations?|exercises?|samples|preview|materials|resources|learning-paths|workspace|editor|studio|boards?|reports?|analytics|inbox|tasks?|projects?|documents|templates|playground|demo|interactive)(\/|$)/i;
const SECONDARY_PRODUCT_PATH_BONUS = /\/(products?|features?|solutions?)(\/|$)/i;

/**
 * True when a URL points to a public marketing homepage, pricing, sales, enrollment, or checkout
 * page rather than an inside-the-product experience.
 */
export function isSalesOrMarketingUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (LOCALE_ROOT_PATTERN.test(parsed.pathname)) return true;
    return SALES_MARKETING_PATH_PATTERN.test(parsed.pathname);
  } catch {
    return false;
  }
}

/** Normalizes a user-supplied or discovered website link to clean `https://`, or null if invalid. */
export function normalizeSitePageUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password || !parsed.hostname) return null;
  parsed.protocol = 'https:';
  parsed.hash = '';
  return parsed.toString();
}

/** Concise `host/path` display string without trailing slash on root. */
export function formatHostAndPath(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const pathPart = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
    return `${parsed.host}${pathPart}`;
  } catch {
    return rawUrl;
  }
}

function registrableKey(host: string): string {
  const lower = host.toLowerCase().replace(/^www\./, '');
  const parts = lower.split('.');
  if (parts.length <= 2) return lower;
  const tld = parts[parts.length - 1];
  const second = parts[parts.length - 2];
  const countrySecond = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu', 'muni', 'ltd']);
  if (tld.length === 2 && countrySecond.has(second) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function tokenize(text: string): Set<string> {
  let decoded = text;
  try {
    decoded = decodeURIComponent(text);
  } catch {
    // Keep original text on malformed URI sequences.
  }
  const matches = decoded.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu);
  return new Set(matches ?? []);
}

function dedupeKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const normalizedPath = u.pathname === '/' ? '/' : u.pathname.replace(/\/+$/, '');
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${normalizedPath}${u.search}`;
  } catch {
    return rawUrl;
  }
}

/**
 * Picks inside-the-product screens (courses, questions, dashboards, samples, interactive views)
 * from discovered same-site links while skipping marketing/sales/pricing/homepage/login noise.
 * Falls back to `startUrl` only if `startUrl` was itself a marketing/root URL and no product links
 * were found.
 */
export function rankCandidateSitePages(params: {
  startUrl: string;
  links: readonly { url: string; text: string }[];
  adName: string;
  productDescription: string;
  objective: string;
  maxPages?: number;
}): RankedSitePageCandidate[] {
  const start = normalizeSitePageUrl(params.startUrl);
  if (!start) return [];
  const startParsed = new URL(start);
  const allowedSite = registrableKey(startParsed.hostname);
  const maxPages = Math.max(1, params.maxPages ?? AD_STUDIO_SITE_SCROLL_MAX_PAGES);
  const adTokens = tokenize(`${params.adName} ${params.productDescription} ${params.objective}`);

  const chosen: RankedSitePageCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (entry: RankedSitePageCandidate) => {
    const key = dedupeKey(entry.url);
    if (seen.has(key)) return;
    seen.add(key);
    chosen.push(entry);
  };

  const startIsSalesOrHome = isSalesOrMarketingUrl(start);
  if (!startIsSalesOrHome && !NOISE_PATH_PATTERN.test(startParsed.pathname)) {
    pushCandidate({
      url: start,
      suggestedTitle: formatHostAndPath(start),
      kind: 'product',
      score: 1000,
    });
  }

  const scored: RankedSitePageCandidate[] = [];
  for (const link of params.links) {
    const normalized = normalizeSitePageUrl(link.url);
    if (!normalized) continue;
    const u = new URL(normalized);
    if (registrableKey(u.hostname) !== allowedSite) continue;
    if (BINARY_EXTENSION_PATTERN.test(u.pathname) || NOISE_PATH_PATTERN.test(u.pathname)) continue;
    if (isSalesOrMarketingUrl(normalized)) continue;
    if (seen.has(dedupeKey(normalized))) continue;

    const cleanPath = u.pathname === '/' ? '/' : u.pathname;
    const title = link.text.replace(/\s+/g, ' ').trim().slice(0, 80) || formatHostAndPath(normalized);
    const linkTokens = tokenize(`${link.text} ${u.pathname.replace(/[-_/]+/g, ' ')}`);

    let overlap = 0;
    for (const token of linkTokens) {
      if (adTokens.has(token)) overlap += 1;
    }
    const inProduct = IN_PRODUCT_PATH_BONUS.test(u.pathname) ? 8 : SECONDARY_PRODUCT_PATH_BONUS.test(u.pathname) ? 3 : 0;
    const kind: AdStudioSitePageKind = inProduct > 0 || overlap > 0 ? 'product' : 'page';
    const depthPenalty = Math.max(0, cleanPath.split('/').filter(Boolean).length - 3);
    const queryPenalty = u.search ? 2 : 0;
    const score = overlap * 10 + inProduct + (title ? 1 : 0) - depthPenalty - queryPenalty;
    scored.push({ url: normalized, suggestedTitle: title, kind, score });
  }

  scored.sort((a, b) => b.score - a.score);
  for (const item of scored) {
    if (chosen.length >= maxPages) break;
    pushCandidate(item);
  }
  if (chosen.length === 0) {
    const startIsRoot = startParsed.pathname === '/' || startParsed.pathname === '';
    pushCandidate({
      url: start,
      suggestedTitle: startIsRoot ? startParsed.hostname : formatHostAndPath(start),
      kind: startIsRoot ? 'home' : 'product',
      score: 1,
    });
  }
  return chosen.slice(0, maxPages);
}

/**
 * Selects up to {@link AD_STUDIO_SITE_SCROLL_MAX_INSERTS} checked scrolling site-page clips that
 * fit within the remaining seconds of the 60-second video cap.
 */
export function planSiteScrollInserts(params: {
  pages: readonly Pick<AdStudioSiteScrollPage, 'id' | 'durationSeconds' | 'selected'>[];
  sceneSeconds: number;
  maxTotalSeconds?: number;
}): { pageId: string; seconds: number }[] {
  const cap = params.maxTotalSeconds ?? AD_STUDIO_MAX_TOTAL_SECONDS;
  let remaining = Math.max(0, cap - params.sceneSeconds);
  const inserts: { pageId: string; seconds: number }[] = [];

  for (const page of params.pages) {
    if (!page.selected || inserts.length >= AD_STUDIO_SITE_SCROLL_MAX_INSERTS) continue;
    const desired = Math.min(
      AD_STUDIO_SITE_SCROLL_MAX_SECONDS,
      Math.max(AD_STUDIO_SITE_SCROLL_MIN_SECONDS, Math.round(page.durationSeconds || AD_STUDIO_SITE_SCROLL_DEFAULT_SECONDS)),
    );
    const duration = Math.min(desired, remaining);
    if (duration < 2) break;
    inserts.push({ pageId: page.id, seconds: duration });
    remaining -= duration;
  }

  return inserts;
}
