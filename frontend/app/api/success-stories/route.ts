import { NextRequest, NextResponse } from "next/server";
import { requireProfile } from "../../../lib/server/request-auth";
import { consumeRateLimits } from "../../../lib/server/public-requests/rate-limit";
import { readPublicRequestBody } from "../../../lib/server/public-requests/request-body";
import { assertCanSubmit, createStory } from "../../../lib/server/success-stories";
import { validateStoryMedia } from "../../../lib/server/success-stories-media";
import { parseStoryInput } from "../../../lib/success-stories";
import { storyErrorResponse } from "../../../lib/server/success-stories-response";

export const dynamic = "force-dynamic";

const STORY_RATE_LIMITS = [
  { bucket: "success-story:submit:10m", limit: 3, windowSeconds: 10 * 60 },
  { bucket: "success-story:submit:day", limit: 10, windowSeconds: 24 * 60 * 60 },
];

/** Envia um relato. Entra como pendente e só aparece após a aprovação. */
export async function POST(request: NextRequest) {
  try {
    const { user, profile } = await requireProfile(request);
    const actor = { id: user.id, role: profile.role };
    assertCanSubmit(actor);
    const { fields, images, audios } = await readPublicRequestBody(request);
    const payload = { ...fields, consent: fields.consent === "true" };
    // Valida antes: um campo ou arquivo errado não gasta a cota de envios.
    parseStoryInput(payload, { hasAudio: audios.length > 0 });
    const media = await validateStoryMedia({ images, audios, audioDurationSeconds: fields.audioDurationSeconds });
    await consumeRateLimits(request.headers, STORY_RATE_LIMITS, "Muitos envios em pouco tempo. Aguarde e tente novamente.");
    await createStory(actor, payload, media);
    return NextResponse.json({ status: "pending" }, { status: 201 });
  } catch (error) {
    return storyErrorResponse(error, "Não foi possível enviar o relato. Tente novamente.");
  }
}
