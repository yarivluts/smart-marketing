'use client';

import { useTranslations } from 'next-intl';

/** The error body every Ad Studio route returns (see `lib/ad-studio/http.ts`). */
export interface AdStudioApiError {
  error?: string;
  code?: string;
  reasons?: string[];
  /** The broken search-ad rules (`invalid_search`). */
  issues?: { code: string; index?: number }[];
  limitKind?: 'text' | 'video' | 'image';
  used?: number;
  limit?: number;
}

const PROVIDER_CODES = new Set(['not_configured', 'provider_billing', 'rate_limited', 'refused', 'invalid_output', 'provider_error']);
const VIDEO_REQUEST_CODES = new Set(['scene_not_found', 'already_generating', 'clip_not_editable', 'invalid_instruction', 'not_ready', 'already_assembling']);
const ASSEMBLY_CODES = new Set(['ffmpeg_unavailable', 'ffmpeg_failed', 'storage_error']);
const IMAGE_REQUEST_CODES = new Set(['concept_not_found', 'format_not_in_concept', 'image_not_editable', 'invalid_instruction', 'image_not_ready']);
const VOICE_CODES = new Set(['unknown_voice', 'voice_description_required', 'voice_description_too_long']);
const VIDEO_SETTINGS_CODES = new Set(['unknown_resolution', 'unknown_style', 'unknown_music', 'music_description_required', 'music_description_too_long', 'instructions_too_long', 'avoid_too_long']);
const TARGETING_CODES = new Set(['no_countries', 'too_many_countries', 'invalid_country', 'invalid_age', 'invalid_gender', 'too_many_audiences', 'too_many_interests', 'invalid_audience']);
const SEARCH_CODES = new Set([
  'invalid_targeting',
  'too_many_keywords',
  'keyword_empty',
  'keyword_too_long',
  'keyword_too_many_words',
  'invalid_match_type',
  'duplicate_keyword',
  'too_many_negatives',
  'too_few_headlines',
  'too_many_headlines',
  'headline_too_long',
  'duplicate_headline',
  'too_few_descriptions',
  'too_many_descriptions',
  'description_too_long',
  'path_too_long',
]);
const BRIEF_FIELDS = new Set(['name', 'objective', 'productDescription', 'landingPageUrl', 'format', 'language', 'targetSeconds']);
const LIMIT_FIELDS = new Set(['dailyTextGenerations', 'dailyVideoSeconds', 'dailyImages', 'videoQa.retries', 'imageSize']);

/** A server validation sentence ("name must be 1-120 characters") as the translated key for its field. */
function briefIssueKey(reason: string): string {
  const field = reason.split(' ')[0] ?? '';
  if (BRIEF_FIELDS.has(field)) return field;
  return LIMIT_FIELDS.has(field) ? 'limits' : 'unknown';
}

const REFERENCE_REQUEST_CODES = new Set([
  'unsupported_image',
  'image_too_large',
  'illustration_not_configured',
  'reference_not_ready',
  'label_required',
  'label_too_long',
  'description_too_long',
  'library_full',
]);

const GALLERY_REQUEST_CODES = new Set([
  'unsupported_media',
  'media_too_large',
  'asset_not_found',
  'source_not_ready',
  'invalid_input',
  'ffmpeg_unavailable',
  'ffmpeg_failed',
]);

const SITE_SCROLL_CODES = new Set([
  'invalid_url',
  'address_blocked',
  'site_unreachable',
  'browser_unavailable',
  'ffmpeg_unavailable',
  'ffmpeg_failed',
  'page_not_found',
  'demo_access_required',
  'login_failed',
]);

/** Turns a route's error body into one translated sentence. */
export function useAdStudioErrorMessage(): (body: AdStudioApiError) => string {
  const t = useTranslations('AdStudio');
  return (body) => {
    if (body.error === 'provider_failed' && body.code && PROVIDER_CODES.has(body.code)) return t(`providerErrors.${body.code}`);
    if (body.error === 'quota_exceeded') return t(body.limitKind === 'image' ? 'images.quotaExceeded' : body.limitKind === 'video' ? 'videoQuotaExceeded' : 'quotaExceeded', { used: body.used ?? 0, limit: body.limit ?? 0 });
    if (body.error === 'invalid_brief') {
      const reasons = [...new Set((body.reasons ?? []).map((reason) => t(`briefIssues.${briefIssueKey(reason)}`)))];
      return reasons.length > 0 ? t('errorInvalidBrief', { reasons: reasons.join(' ') }) : t('errorInvalidBriefNoReasons');
    }
    if (body.error === 'invalid_script') return t('errorInvalidScript');
    if (body.error === 'video_request' && body.code && VIDEO_REQUEST_CODES.has(body.code)) return t(`videoRequestErrors.${body.code}`);
    if (body.error === 'assembly_failed' && body.code && ASSEMBLY_CODES.has(body.code)) return t(`assemblyErrors.${body.code}`);
    if (body.error === 'image_request' && body.code && IMAGE_REQUEST_CODES.has(body.code)) return t(`images.requestErrors.${body.code}`);
    if (body.error === 'invalid_concepts') return t('images.errorInvalidConcepts');
    if (body.error === 'invalid_copy') return t('copy.errorInvalid');
    if (body.error === 'invalid_voice' && body.code && VOICE_CODES.has(body.code)) return t(`voice.errors.${body.code}`);
    if (body.error === 'invalid_targeting') {
      const reasons = (body.issues ?? []).map((issue) => t(`audience.issues.${TARGETING_CODES.has(issue.code) ? issue.code : 'unknown'}`));
      return reasons.length > 0 ? t('audience.errorInvalid', { reasons: reasons.join('; ') }) : t('audience.errorInvalidNoReasons');
    }
    if (body.error === 'invalid_search') {
      const reasons = (body.issues ?? []).map((issue) => t(`search.issues.${SEARCH_CODES.has(issue.code) ? issue.code : 'unknown'}`, { index: issue.index ?? 0 }));
      return reasons.length > 0 ? t('search.errorInvalid', { reasons: reasons.join('; ') }) : t('search.errorInvalidNoReasons');
    }
    if (body.error === 'invalid_video_settings' && body.code && VIDEO_SETTINGS_CODES.has(body.code)) return t(`advanced.errors.${body.code}`);
    if (body.error === 'reference_request' && body.code && REFERENCE_REQUEST_CODES.has(body.code)) return t(`references.errors.${body.code}`);
    if (body.error === 'gallery_request' && body.code && GALLERY_REQUEST_CODES.has(body.code)) return t(`mediaGallery.errors.${body.code}`);
    if (body.error === 'site_scroll' && body.code && SITE_SCROLL_CODES.has(body.code)) return t(`siteScroll.errors.${body.code}`);
    if (body.error === 'not_awaiting_approval') return t('errorNotAwaitingApproval');
    if (body.error === 'run_active') return t('autopilot.errorRunActive');
    if (body.error === 'unauthenticated') return t('errorSignedOut');
    if (body.error === 'forbidden') return t('errorForbidden');
    if (body.error === 'not_found') return t('errorNotFound');
    if (body.error === 'platform_operator_required') return t('errorPlatformOperator');
    if (body.error === 'invalid_options') return t('autopilot.errorInvalidOptions');
    return t('errorGeneric');
  };
}

const CLIP_FAILURES = new Set([...PROVIDER_CODES, 'timed_out', 'narration_failed']);
const VIDEO_FAILURES = new Set([...ASSEMBLY_CODES, 'timed_out']);
const IMAGE_FAILURES = new Set([...PROVIDER_CODES, 'storage_error', 'timed_out']);

/** A clip's, an assembled video's or an image's stored failure reason as a translated phrase. */
export function useAdStudioFailureReason(): { clip: (reason: string | null) => string; video: (reason: string | null) => string; image: (reason: string | null) => string } {
  const t = useTranslations('AdStudio');
  return {
    clip: (reason) => t(`clipFailure.${reason && CLIP_FAILURES.has(reason) ? reason : 'provider_error'}`),
    video: (reason) => t(`videoFailure.${reason && VIDEO_FAILURES.has(reason) ? reason : 'ffmpeg_failed'}`),
    image: (reason) => t(`imageFailure.${reason && IMAGE_FAILURES.has(reason) ? reason : 'provider_error'}`),
  };
}
