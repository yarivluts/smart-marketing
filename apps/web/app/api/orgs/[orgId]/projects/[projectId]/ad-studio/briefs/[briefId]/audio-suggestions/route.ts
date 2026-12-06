import { NextResponse, type NextRequest } from 'next/server';
import {
  getAdStudioBrief,
  listAdShareAudioSuggestionsForBrief,
} from '@growthos/firebase-orm-models';
import { requireProjectPermission } from '@/lib/orgs/access';
import { ensureFirestoreOrm } from '@/lib/firebase/firestore';
import { adStudioErrorResponse } from '@/lib/ad-studio/http';

interface RouteParams {
  params: Promise<{ orgId: string; projectId: string; briefId: string }>;
}

export const dynamic = 'force-dynamic';

/** Lists client-submitted audio suggestions for a brief, with admin-authenticated media URLs. */
export async function GET(_request: NextRequest, { params }: RouteParams): Promise<NextResponse> {
  const { orgId, projectId, briefId } = await params;
  const { error } = await requireProjectPermission(orgId, projectId, 'ai.use');
  if (error) return error;

  try {
    await ensureFirestoreOrm();
    await getAdStudioBrief(orgId, projectId, briefId);
    const rows = await listAdShareAudioSuggestionsForBrief(orgId, projectId, briefId);
    const suggestions = rows.map((item) => ({
      ...item,
      audioSrc: `/api/orgs/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}/ad-studio/briefs/${encodeURIComponent(briefId)}/audio-suggestions/${encodeURIComponent(item.id)}/media`,
    }));
    return NextResponse.json({ suggestions }, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    return adStudioErrorResponse(err);
  }
}
