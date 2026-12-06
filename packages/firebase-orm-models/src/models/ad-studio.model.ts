import { BaseModel, Field, Model } from '@arbel/firebase-orm';
import type { AdStudioAdCopy, AdStudioNarrationMode, AdStudioVoice, AdStudioVideoSettings, AdStudioVideoSource, AdStudioSearchAd, AdStudioSearchKeywords, AdStudioMetaTargeting, AdStudioClipStatus, AdStudioFormat, AdStudioImageConcept, AdStudioPlan, AdStudioPlanSources, AdStudioScene, AdStudioSiteScrollPage } from '@growthos/shared';

export const AD_STUDIO_BRIEF_STATUSES = ['draft', 'planned', 'scripted'] as const;
export type AdStudioBriefStatus = (typeof AD_STUDIO_BRIEF_STATUSES)[number];

/** Which model wrote something, so the UI can say so and a bad output can be traced. */
export interface AdStudioGeneratedBy {
  provider: 'anthropic' | 'gemini';
  model: string;
  generated_at: string;
}

/**
 * One ad being made in the Ad Studio (KAN-229): what the person asked for, its plan (KAN-230), and
 * the script - a list of scenes, each one Gemini Omni generation, at most 60 seconds in total. The script lives on the
 * brief because it is always read and saved whole, and stays far below Firestore's document limit
 * (at most 15 short scenes).
 */
@Model({
  reference_path: 'organizations/:organization_id/projects/:project_id/ad_studio_briefs',
  path_id: 'ad_studio_brief_id',
})
export class AdStudioBriefModel extends BaseModel {
  @Field({ is_required: true })
  public organization_id!: string;

  @Field({ is_required: true })
  public project_id!: string;

  @Field({ is_required: true })
  public name!: string;

  @Field({ is_required: true })
  public objective!: string;

  @Field({ is_required: true })
  public product_description!: string;

  @Field({ is_required: false })
  public landing_page_url?: string | null;

  @Field({ is_required: true })
  public video_format!: AdStudioFormat;

  /** The language the ad itself speaks (voiceover, on-screen text): "en", "he", ... */
  @Field({ is_required: true })
  public language!: string;

  @Field({ is_required: true })
  public target_seconds!: number;

  @Field({ is_required: true })
  public status!: AdStudioBriefStatus;

  @Field({ is_required: true })
  public scenes!: AdStudioScene[];

  /**
   * The deep-analysis plan (KAN-230): audience, angles, keyword themes and cited recommendations,
   * built from the evidence in {@link plan_sources}. Absent until planning runs; replaced whole on a re-run.
   */
  @Field({ is_required: false })
  public plan?: AdStudioPlan | null;

  /** What each evidence source returned when the plan was made - measured figures or why it had none. */
  @Field({ is_required: false })
  public plan_sources?: AdStudioPlanSources | null;

  @Field({ is_required: false })
  public plan_generated_by?: AdStudioGeneratedBy | null;

  /** Set when the AI wrote the current script; cleared once a person edits it. */
  @Field({ is_required: false })
  public script_generated_by?: AdStudioGeneratedBy | null;

  /** The image ad ideas (static creatives next to the video); absent until some are written or generated. */
  @Field({ is_required: false })
  public image_concepts?: AdStudioImageConcept[] | null;

  @Field({ is_required: false })
  public image_concepts_generated_by?: AdStudioGeneratedBy | null;

  /** The narrator voice of every scene (a preset or a description); absent lets the video model choose. */
  @Field({ is_required: false })
  public narrator_voice?: AdStudioVoice | null;

  /**
   * Who narrates the video - `voiceover`, `on_camera` or `mixed` - as a person or agent chose it;
   * absent or null is automatic (the script writer reads it from the brief, voice-over by default).
   */
  @Field({ is_required: false })
  public narration_mode?: AdStudioNarrationMode | null;

  /** The narration mode the script writer read from the brief when it last wrote the script (automatic mode). */
  @Field({ is_required: false })
  public detected_narration_mode?: AdStudioNarrationMode | null;

  /** Advanced video settings (resolution, style, music, what to avoid); absent means the defaults. */
  @Field({ is_required: false })
  public video_settings?: AdStudioVideoSettings | null;

  /** The keywords a search ad bids on, with where their volumes were looked up and the negatives; absent until chosen. */
  @Field({ is_required: false })
  public search_keywords?: AdStudioSearchKeywords | null;

  /** The responsive search ad; absent until written. */
  @Field({ is_required: false })
  public search_ad?: AdStudioSearchAd | null;

  /** The Meta audience the ad is planned for (countries, ages, genders, audiences, interests); absent until chosen. */
  @Field({ is_required: false })
  public meta_targeting?: AdStudioMetaTargeting | null;

  /** The ad copy that runs next to the assembled video in the feed (KAN-278); absent until written. */
  @Field({ is_required: false })
  public video_copy?: AdStudioAdCopy | null;

  /** Automatically scanned homepage + product pages and their smooth scrolling videos. */
  @Field({ is_required: false })
  public site_pages?: AdStudioSiteScrollPage[] | null;

  @Field({ is_required: true })
  public created_by!: string;

  /** Not `created_at`/`updated_at`: the ORM auto-stamps those names with epoch numbers. */
  @Field({ is_required: true })
  public created_on!: string;

  @Field({ is_required: true })
  public last_changed_on!: string;
}

/** Per-project limits on AI spend in the Ad Studio. One document per project, id `settings`. */
@Model({
  reference_path: 'organizations/:organization_id/projects/:project_id/ad_studio_settings',
  path_id: 'ad_studio_settings_id',
})
export class AdStudioSettingsModel extends BaseModel {
  @Field({ is_required: true })
  public organization_id!: string;

  @Field({ is_required: true })
  public project_id!: string;

  /** AI text calls (plans, scripts, scene rewrites) allowed per UTC day. */
  @Field({ is_required: true })
  public daily_text_generations!: number;

  /** Seconds of video the project may generate per UTC day. */
  @Field({ is_required: true })
  public daily_video_seconds!: number;

  /** Images (new renders and edits) the project may generate per UTC day; absent on settings saved before image ads existed. */
  @Field({ is_required: false })
  public daily_images?: number | null;

  /** Whether each rendered clip gets the AI quality check; absent (settings saved before it existed) means on. */
  @Field({ is_required: false })
  public video_qa_enabled?: boolean | null;

  /** How many times the autopilot re-renders a scene whose clip failed the check (0-2); absent means 1. */
  @Field({ is_required: false })
  public video_qa_retries?: number | null;

  /** The size images are rendered at (1K or 2K); absent means the default, 2K. */
  @Field({ is_required: false })
  public image_size?: string | null;

  /** Whether assembled video ads carry the brand banner (logo, name, slogan) along the bottom; absent means on. */
  @Field({ is_required: false })
  public video_brand_banner?: boolean | null;

  @Field({ is_required: true })
  public changed_by!: string;

  @Field({ is_required: true })
  public last_changed_on!: string;
}

export const AD_STUDIO_CLIP_QA_STATUSES = ['passed', 'issues', 'skipped', 'error'] as const;
export type AdStudioClipQaStatus = (typeof AD_STUDIO_CLIP_QA_STATUSES)[number];

/** One problem the reviewer found in a clip. `major` problems (wrong or garbled words, a stutter, gibberish text, a deformed face or hand) fail the check. */
export interface AdStudioClipQaIssue {
  kind: 'audio' | 'visual';
  severity: 'major' | 'minor';
  detail: string;
  at_seconds: number | null;
}

export const AD_STUDIO_USAGE_KINDS = ['plan', 'script', 'scene_rewrite', 'image_concepts', 'video_scene', 'video_edit', 'image', 'image_edit', 'video_qa', 'vocalize', 'vocalize_check', 'narration_tts', 'reference_image', 'ad_copy', 'search_ad', 'translate', 'image_qa', 'site_analysis', 'target_writing', 'landing_page', 'audience_plan', 'keyword_choice', 'demo_tour'] as const;
export type AdStudioUsageKind = (typeof AD_STUDIO_USAGE_KINDS)[number];

/**
 * One AI call the Ad Studio made - what it was for, which provider and model, how much it used
 * (1 per text call, seconds for video) and whether it succeeded. Counts toward the daily limits
 * whether or not it succeeded, since a failed provider call can still be billed.
 */
@Model({
  reference_path: 'organizations/:organization_id/projects/:project_id/ad_studio_usage',
  path_id: 'ad_studio_usage_id',
})
export class AdStudioUsageModel extends BaseModel {
  @Field({ is_required: true })
  public organization_id!: string;

  @Field({ is_required: true })
  public project_id!: string;

  @Field({ is_required: true })
  public kind!: AdStudioUsageKind;

  @Field({ is_required: true })
  public provider!: string;

  @Field({ is_required: true })
  public model!: string;

  @Field({ is_required: true })
  public units!: number;

  @Field({ is_required: false })
  public brief_id?: string | null;

  @Field({ is_required: true })
  public actor_id!: string;

  @Field({ is_required: true })
  public outcome!: 'succeeded' | 'failed';

  @Field({ is_required: false })
  public failure_reason?: string | null;

  @Field({ is_required: true })
  public occurred_on!: string;

  /** UTC calendar day (YYYY-MM-DD) - the key the daily limits are counted by. */
  @Field({ is_required: true })
  public day!: string;
}

export const AD_STUDIO_CLIP_KINDS = ['render', 'edit', 'upload'] as const;
export type AdStudioClipKind = (typeof AD_STUDIO_CLIP_KINDS)[number];

/**
 * One generated video for one scene of a brief (KAN-231): a render from the scene's prompt, or a
 * conversational edit of an earlier clip. Versions count up per scene, newest last. The clip is
 * advanced by polling (no job queue): `generating` until Gemini's file is ready and copied into the
 * studio's private bucket, then `ready`, or `failed` with a reason code.
 */
@Model({
  reference_path: 'organizations/:organization_id/projects/:project_id/ad_studio_clips',
  path_id: 'ad_studio_clip_id',
})
export class AdStudioClipModel extends BaseModel {
  @Field({ is_required: true })
  public organization_id!: string;

  @Field({ is_required: true })
  public project_id!: string;

  @Field({ is_required: true })
  public brief_id!: string;

  @Field({ is_required: true })
  public scene_id!: string;

  /** The scene (and frame/language) this clip was made from; compared with the current scene to show "out of date". */
  @Field({ is_required: true })
  public scene_fingerprint!: string;

  @Field({ is_required: true })
  public kind!: AdStudioClipKind;

  /** 1, 2, 3 ... per scene. */
  @Field({ is_required: true })
  public version!: number;

  /** The clip an edit started from; null for a render. */
  @Field({ is_required: false })
  public parent_clip_id?: string | null;

  /** The prompt (render) or instruction (edit) sent to the model, kept for tracing a bad result. */
  @Field({ is_required: true })
  public prompt!: string;

  @Field({ is_required: true })
  public model!: string;

  @Field({ is_required: true })
  public aspect_ratio!: string;

  /** The resolution the clip was asked for; absent on clips made before it was a setting (720p). */
  @Field({ is_required: false })
  public resolution?: string | null;

  /** Gemini's interaction id - what a later edit chains from. Null until the start call returned. */
  @Field({ is_required: false })
  public interaction_id?: string | null;

  /** Gemini Files API name (`files/...`) of the generated video, once known. */
  @Field({ is_required: false })
  public file_name?: string | null;

  @Field({ is_required: true })
  public status!: AdStudioClipStatus;

  @Field({ is_required: false })
  public failure_reason?: string | null;

  /** Scripted length for a render, the parent's length for an edit. */
  @Field({ is_required: true })
  public duration_seconds!: number;

  /** Object path in the studio bucket once the clip is ready. */
  @Field({ is_required: false })
  public gcs_path?: string | null;

  @Field({ is_required: true })
  public requested_by!: string;

  @Field({ is_required: true })
  public requested_on!: string;

  @Field({ is_required: false })
  public completed_on?: string | null;

  /** A short lease so concurrent status polls do not advance the same clip twice. */
  @Field({ is_required: false })
  public lease_token?: string | null;

  @Field({ is_required: false })
  public lease_until?: string | null;

  /** The version the person chose for the assembled video; absent or false lets the newest current clip be used. */
  @Field({ is_required: false })
  public chosen?: boolean | null;

  /**
   * A voice-over clip's narration: the words the speech model says (the vocalized line when there is
   * one), the prebuilt voice and the delivery style. The video model makes the clip without speech and
   * the narration is mixed on before the clip is stored, so `gcs_path` already carries it. Absent for
   * an on-camera speaker, a scene without narration, and clips made before narration was separate.
   */
  @Field({ is_required: false })
  public narration_text?: string | null;

  @Field({ is_required: false })
  public narration_voice?: string | null;

  @Field({ is_required: false })
  public narration_style?: string | null;

  /**
   * The AI quality check of a ready clip: Gemini watches it, compares the speech with the scene's
   * narration and looks for visual defects. `passed` (nothing major), `issues` (at least one major
   * problem), `skipped` (no reviewer configured or the check is off) or `error` (the check itself
   * failed). Absent until checked.
   */
  @Field({ is_required: false })
  public qa_status?: AdStudioClipQaStatus | null;

  @Field({ is_required: false })
  public qa_issues?: AdStudioClipQaIssue[] | null;

  /** What the reviewer heard, for comparing with the script. */
  @Field({ is_required: false })
  public qa_transcript?: string | null;

  @Field({ is_required: false })
  public qa_model?: string | null;

  @Field({ is_required: false })
  public qa_checked_on?: string | null;

  /** Who is checking the clip right now, and since when; a claim older than two minutes may be taken over. */
  @Field({ is_required: false })
  public qa_token?: string | null;

  @Field({ is_required: false })
  public qa_started_on?: string | null;
}

export const AD_STUDIO_VIDEO_STATUSES = ['assembling', 'ready', 'failed'] as const;
export type AdStudioVideoStatus = (typeof AD_STUDIO_VIDEO_STATUSES)[number];

/** One assembled ad: the chosen clip of every scene joined in script order, at most 60 seconds (KAN-231). */
@Model({
  reference_path: 'organizations/:organization_id/projects/:project_id/ad_studio_videos',
  path_id: 'ad_studio_video_id',
})
export class AdStudioVideoModel extends BaseModel {
  @Field({ is_required: true })
  public organization_id!: string;

  @Field({ is_required: true })
  public project_id!: string;

  @Field({ is_required: true })
  public brief_id!: string;

  /** The clips joined, in script order. */
  @Field({ is_required: true })
  public clip_ids!: string[];

  @Field({ is_required: true })
  public scene_ids!: string[];

  @Field({ is_required: true })
  public aspect_ratio!: string;

  @Field({ is_required: true })
  public status!: AdStudioVideoStatus;

  @Field({ is_required: false })
  public failure_reason?: string | null;

  /** Measured from the assembled file when available, else the scripted total. */
  @Field({ is_required: true })
  public duration_seconds!: number;

  @Field({ is_required: false })
  public gcs_path?: string | null;

  @Field({ is_required: true })
  public requested_by!: string;

  @Field({ is_required: true })
  public requested_on!: string;

  @Field({ is_required: false })
  public assembled_on?: string | null;

  /** Moments of the product walkthrough shown in this ad (after the first scene); absent or empty when none. */
  @Field({ is_required: false })
  public demo_segments?: AdStudioVideoDemoSegment[] | null;

  /** Sequential 1-based version number per brief (absent on legacy videos). */
  @Field({ is_required: false })
  public version?: number | null;

  /** Optional human-friendly label for this video version (e.g. "Client Voice v2"). */
  @Field({ is_required: false })
  public label?: string | null;

  /** Whether this video is the currently active/chosen version for the brief. */
  @Field({ is_required: false })
  public chosen?: boolean | null;

  /** How this video version was created (`assembled` from clips or derived from an `audio_suggestion`). */
  @Field({ is_required: false })
  public source?: AdStudioVideoSource | null;

  /** Base video id when this version was derived from an earlier assembled video. */
  @Field({ is_required: false })
  public parent_video_id?: string | null;

  /** Audio suggestion id when this version was created from an external client audio suggestion. */
  @Field({ is_required: false })
  public audio_suggestion_id?: string | null;
}

/** One walkthrough moment an assembled ad shows: which recording and moment, from where, for how long. */
export interface AdStudioVideoDemoSegment {
  recording_id: string;
  segment_id: string;
  start_seconds: number;
  seconds: number;
}
