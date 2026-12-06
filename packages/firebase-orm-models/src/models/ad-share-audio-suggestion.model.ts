import { BaseModel, Field, Model } from '@arbel/firebase-orm';
import type { AdShareAudioEdits, AdShareAudioSuggestionStatus } from '@growthos/shared';

/**
 * External client-submitted audio suggestion (recorded voiceover or uploaded track + non-destructive
 * timeline edits) attached to a specific assembled video via a share link.
 */
@Model({
  reference_path: 'organizations/:organization_id/projects/:project_id/ad_share_audio_suggestions',
  path_id: 'ad_share_audio_suggestion_id',
})
export class AdShareAudioSuggestionModel extends BaseModel {
  @Field({ is_required: true })
  public organization_id!: string;

  @Field({ is_required: true })
  public project_id!: string;

  @Field({ is_required: true })
  public share_link_id!: string;

  @Field({ is_required: true })
  public brief_id!: string;

  @Field({ is_required: true })
  public base_video_id!: string;

  @Field({ is_required: false })
  public resulting_video_id?: string | null;

  @Field({ is_required: true })
  public author_name!: string;

  @Field({ is_required: false })
  public note?: string | null;

  @Field({ is_required: true })
  public gcs_path!: string;

  @Field({ is_required: true })
  public mime_type!: string;

  @Field({ is_required: true })
  public duration_seconds!: number;

  @Field({ is_required: true })
  public byte_length!: number;

  @Field({ is_required: true })
  public edits!: AdShareAudioEdits;

  @Field({ is_required: true })
  public status!: AdShareAudioSuggestionStatus;

  @Field({ is_required: false })
  public rejection_note?: string | null;

  @Field({ is_required: true })
  public created_on!: string;

  @Field({ is_required: false })
  public decided_on?: string | null;

  @Field({ is_required: false })
  public decided_by?: string | null;
}
