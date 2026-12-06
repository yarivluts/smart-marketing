import type { NextRequest } from 'next/server';
import {
  AdShareAudioSuggestionNotFoundError,
  getAdShareAudioSuggestion,
} from '@growthos/firebase-orm-models';
import { resolveAdStudioMediaStorage } from '@/lib/ad-studio/engine';
import { streamAdStudioMedia } from '@/lib/ad-studio/media-response';
import {
  isShareableId,
  resolveShareLink,
  SHARED_MEDIA_CACHE_CONTROL,
  shareLinkCoversBrief,
  sharedNotFound,
} from '@/lib/ad-studio/share';

interface RouteParams {
  params: Promise<{ token: string; suggestionId: string }>;
}

export const dynamic = 'force-dynamic';

/** Streams a client audio suggestion recording under an active share link, supporting byte ranges. */
export async function GET(request: NextRequest, { params }: RouteParams): Promise<Response> {
  const { token, suggestionId } = await params;
  if (!isShareableId(suggestionId)) return sharedNotFound();
  const link = await resolveShareLink(token);
  if (!link || !link.allowAudioSuggestions) return sharedNotFound();

  try {
    const suggestion = await getAdShareAudioSuggestion(link.organizationId, link.projectId, suggestionId);
    if (
      suggestion.share_link_id !== link.id ||
      !shareLinkCoversBrief(link, suggestion.brief_id) ||
      !suggestion.gcs_path
    ) {
      return sharedNotFound();
    }
    return await streamAdStudioMedia(
      resolveAdStudioMediaStorage(),
      suggestion.gcs_path,
      request.headers.get('range'),
      suggestion.mime_type,
      SHARED_MEDIA_CACHE_CONTROL,
    );
  } catch (err) {
    if (err instanceof AdShareAudioSuggestionNotFoundError) return sharedNotFound();
    throw err;
  }
}
