/**
 * Regras dos casos de sucesso. A tabela não aceita acesso direto do navegador,
 * então a autorização é conferida aqui, além da rota.
 */

import {
  STORY_CONSENT_VERSION,
  SuccessStoryError,
  parseStoryInput,
  type OwnSuccessStory,
  type PublicSuccessStory,
  type SuccessStoryStatus,
} from "../success-stories";
import { supabaseAdminRequest } from "./supabaseAdmin";
import { requireUuid } from "./uuid";

export type StoryActor = { id: string; role: string };
export type StoryRequest = <T>(path: string, init: RequestInit) => Promise<T>;
export type AdminSuccessStory = OwnSuccessStory & {
  user_id: string;
  author: { full_name: string | null; created_at: string | null } | null;
};
export type ModerationAction = "approve" | "reject" | "unpublish";

const TABLE = "/rest/v1/success_stories";
const PUBLIC_COLUMNS = "id,display_name,city,state,crop,title,body,reviewed_at";
const OWN_COLUMNS = `${PUBLIC_COLUMNS},status,rejection_reason,created_at`;
const MAX_PENDING_PER_USER = 3;

/** Só estas passagens existem; um relato retirado nunca volta. */
const MODERATION: Record<ModerationAction, { from: SuccessStoryStatus; to: SuccessStoryStatus }> = {
  approve: { from: "pending", to: "approved" },
  reject: { from: "pending", to: "rejected" },
  unpublish: { from: "approved", to: "rejected" },
};

const admin: StoryRequest = (path, init) => supabaseAdminRequest(path, init);

export function listApprovedStories(request: StoryRequest = admin) {
  return request<PublicSuccessStory[]>(
    `${TABLE}?status=eq.approved&select=${PUBLIC_COLUMNS}&order=reviewed_at.desc&limit=60`,
    { method: "GET" },
  );
}

export function listOwnStories(actor: StoryActor, request: StoryRequest = admin) {
  return request<OwnSuccessStory[]>(
    `${TABLE}?user_id=eq.${encodeURIComponent(actor.id)}&status=neq.withdrawn&select=${OWN_COLUMNS}&order=created_at.desc&limit=200`,
    { method: "GET" },
  );
}

export function assertCanSubmit(actor: StoryActor) {
  if (actor.role !== "client") {
    throw new SuccessStoryError("Somente contas de cliente enviam relatos.", 403);
  }
}

export async function createStory(actor: StoryActor, payload: unknown, request: StoryRequest = admin) {
  assertCanSubmit(actor);
  const input = parseStoryInput(payload);
  const pending = await request<Array<{ id: string }>>(
    `${TABLE}?user_id=eq.${encodeURIComponent(actor.id)}&status=eq.pending&select=id&limit=${MAX_PENDING_PER_USER}`,
    { method: "GET" },
  );
  if (pending.length >= MAX_PENDING_PER_USER) {
    throw new SuccessStoryError("Você já tem relatos aguardando aprovação. Espere a análise antes de enviar outro.", 409);
  }
  await request(TABLE, {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ ...input, user_id: actor.id, status: "pending", consent_at: new Date().toISOString(), consent_version: STORY_CONSENT_VERSION }),
  });
}

export async function withdrawStory(actor: StoryActor, id: unknown, request: StoryRequest = admin) {
  if (typeof id !== "string" || requireUuid(id) !== id) throw new SuccessStoryError("Relato inválido.");
  const rows = await request<Array<{ id: string }>>(
    `${TABLE}?id=eq.${id}&user_id=eq.${encodeURIComponent(actor.id)}&status=neq.withdrawn&select=id`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "withdrawn", updated_at: new Date().toISOString() }),
    },
  );
  if (!rows.length) throw new SuccessStoryError("Relato não encontrado.", 404);
}

function assertModerator(actor: StoryActor) {
  if (actor.role !== "admin" && actor.role !== "specialist") {
    throw new SuccessStoryError("Acesso restrito a administradores e especialistas.", 403);
  }
}

export async function listStoriesForAdmin(actor: StoryActor, request: StoryRequest = admin) {
  assertModerator(actor);
  const list = (status: SuccessStoryStatus, order: string) =>
    request<AdminSuccessStory[]>(`${TABLE}?status=eq.${status}&select=${OWN_COLUMNS},user_id&order=${order}&limit=200`, { method: "GET" });
  // Uma consulta por situação: recusados não escondem a fila nem o que está no ar.
  const stories = (
    await Promise.all([list("pending", "created_at.asc"), list("approved", "reviewed_at.desc"), list("rejected", "reviewed_at.desc")])
  ).flat();
  if (!stories.length) return stories;
  // Quem enviou, para o administrador conferir o nome informado. Só nesta tela.
  const ids = Array.from(new Set(stories.map((story) => story.user_id)));
  const profiles = await request<Array<{ id: string; full_name: string | null; created_at: string | null }>>(
    `/rest/v1/profiles?id=in.(${ids.map(encodeURIComponent).join(",")})&select=id,full_name,created_at`,
    { method: "GET" },
  );
  return stories.map((story) => {
    const profile = profiles.find((item) => item.id === story.user_id);
    return { ...story, author: profile ? { full_name: profile.full_name, created_at: profile.created_at } : null };
  });
}

export async function moderateStory(
  actor: StoryActor,
  input: { id?: unknown; action?: unknown; reason?: unknown },
  request: StoryRequest = admin,
) {
  assertModerator(actor);
  const { id, action } = input;
  if (typeof id !== "string" || requireUuid(id) !== id) throw new SuccessStoryError("Relato inválido.");
  if (typeof action !== "string" || !Object.prototype.hasOwnProperty.call(MODERATION, action)) {
    throw new SuccessStoryError("Ação inválida.");
  }
  const { from, to } = MODERATION[action as ModerationAction];
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 500) : "";
  const now = new Date().toISOString();
  // Condicionado ao status atual: duas decisões simultâneas, só uma vale.
  const rows = await request<Array<{ id: string }>>(`${TABLE}?id=eq.${id}&status=eq.${from}&select=id`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      status: to,
      rejection_reason: to === "rejected" ? reason || null : null,
      reviewed_by: actor.id,
      reviewed_at: now,
      updated_at: now,
    }),
  });
  if (!rows.length) throw new SuccessStoryError("Este relato mudou de situação. Atualize a lista.", 409);
  return to;
}
