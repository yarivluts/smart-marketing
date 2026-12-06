import { NextResponse, type NextRequest } from 'next/server';
import { getAdShareAudioSuggestion } from '@growthos/firebase-orm-models';
import { requireProjectPermission } from '@/lib/orgs/access';
import { ensureFirestoreOrm } from '@/lib/firebase/firestore';
import { adStudioErrorResponse } from '@/lib/ad-studio/http';
import { resolveAdStudioMediaStorage } from '@/lib/ad-studio/engine';
import { streamAdStudioMedia } from '@/lib/ad-studio/media-response';

interface RouteParams {
  params: Promise<{ orgId: string; projectId: string; briefId: string; suggestionId: string }>;
}

export const dynamic = 'force-dynamic';

/** Admin-authenticated byte-range media stream for a client-submitted audio suggestion. */
export async function GET(request: NextRequest, { params }: RouteParams): Promise<Response> {
  const { orgId, projectId, briefId, suggestionId } = await params;
  const { error } = await requireProjectPermission(orgId, projectId, 'ai.use');
  if (error) return error;

  try {
    await ensureFirestoreOrm();
    const suggestion = await getAdShareAudioSuggestion(orgId, projectId, suggestionId);
    if (suggestion.brief_id !== briefId || !suggestion.gcs_path) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return await streamAdStudioMedia(
      resolveAdStudioMediaStorage(),
      suggestion.gcs_path,
      request.headers.get('range'),
      suggestion.mime_type,
    );
  } catch (err) {
    return adStudioErrorResponse(err);
  }
}
