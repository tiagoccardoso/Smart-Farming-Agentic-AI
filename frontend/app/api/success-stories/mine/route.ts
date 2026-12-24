import { NextRequest, NextResponse } from "next/server";
import { requireProfile } from "../../../../lib/server/request-auth";
import { listOwnStories, withdrawStory } from "../../../../lib/server/success-stories";
import { storyErrorResponse } from "../../../../lib/server/success-stories-response";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user, profile } = await requireProfile(request);
    return NextResponse.json({ stories: await listOwnStories({ id: user.id, role: profile.role }) });
  } catch (error) {
    return storyErrorResponse(error, "Não foi possível carregar os seus relatos.");
  }
}

/** Retira o próprio relato do site (ou da fila de aprovação). */
export async function DELETE(request: NextRequest) {
  try {
    const { user, profile } = await requireProfile(request);
    await withdrawStory({ id: user.id, role: profile.role }, request.nextUrl.searchParams.get("id"));
    return NextResponse.json({ withdrawn: true });
  } catch (error) {
    return storyErrorResponse(error, "Não foi possível retirar o relato.");
  }
}
