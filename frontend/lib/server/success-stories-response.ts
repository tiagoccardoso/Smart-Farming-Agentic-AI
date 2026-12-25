import { NextResponse } from "next/server";
import { errorStatus } from "./request-auth";

/** Erros 4xx mantêm a explicação; falhas internas não expõem detalhes do banco. */
export function storyErrorResponse(error: unknown, fallback: string) {
  // Só mensagens nossas chegam à tela; as do provedor podem citar detalhes internos.
  const own = error instanceof Error && ["SuccessStoryError", "UnauthenticatedError", "ForbiddenError", "RateLimitError", "RequestBodyError", "AttachmentError"].includes(error.name);
  const status = errorStatus(error);
  if (status >= 500) console.error("[success-stories]", error instanceof Error ? error.name : typeof error);
  const message = own && status < 500 ? (error as Error).message : fallback;
  return NextResponse.json({ error: message }, { status });
}
