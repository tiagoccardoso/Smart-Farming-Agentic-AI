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
import crypto from "node:crypto";
import type { StoredAttachment } from "../public-requests/config";
import type { ValidatedAttachment } from "./public-requests/attachments";
import { storyMediaStorage, type StoryMediaStorage } from "./success-stories-media";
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
const PUBLIC_COLUMNS = "id,display_name,city,state,crop,title,body,reviewed_at,photos,audio";
const OWN_COLUMNS = `${PUBLIC_COLUMNS},status,rejection_reason,created_at`;
const MAX_PENDING_PER_USER = 3;

/** Só estas passagens existem; um relato retirado nunca volta. */
const MODERATION: Record<ModerationAction, { from: SuccessStoryStatus; to: SuccessStoryStatus }> = {
  approve: { from: "pending", to: "approved" },
  reject: { from: "pending", to: "rejected" },
  unpublish: { from: "approved", to: "rejected" },
};

const admin: StoryRequest = (path, init) => supabaseAdminRequest(path, init);

type MediaColumns = { photos?: StoredAttachment[] | null; audio?: StoredAttachment | null };
type Row<T> = Omit<T, "photo_urls" | "audio_url"> & MediaColumns;

const hasPath = (item: StoredAttachment | null | undefined): item is StoredAttachment => Boolean(item && typeof item.path === "string" && item.path);
const mediaOf = (row: MediaColumns) => [...(row.photos ?? []), row.audio].filter(hasPath);

/** Apaga os arquivos e, só se a remoção for confirmada, esquece os caminhos. */
async function discardMedia(id: string, row: MediaColumns, request: StoryRequest, storage: StoryMediaStorage) {
  const paths = mediaOf(row).map((item) => item.path);
  if (!paths.length) return;
  try {
    if (!(await storage.remove(paths))) return;
    await request(`${TABLE}?id=eq.${id}&status=in.(withdrawn,rejected)`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ photos: [], audio: null }),
    });
  } catch (error) {
    // A decisão já valeu; os caminhos ficam registrados para nova tentativa.
    console.error("[success-stories] remoção de mídia", error instanceof Error ? error.name : typeof error);
  }
}

/** Troca os caminhos do storage por URLs temporárias; o caminho nunca sai do servidor. */
async function withMediaUrls<T extends MediaColumns>(rows: T[], storage: StoryMediaStorage) {
  const items = rows.flatMap(mediaOf);
  let signed: Array<string | null> = [];
  try {
    if (items.length) signed = await storage.sign(items);
  } catch (error) {
    // Sem as mídias, mas os textos e o botão de retirar continuam disponíveis.
    console.error("[success-stories] assinatura de mídia", error instanceof Error ? error.name : typeof error);
  }
  const urls = new Map(items.map((item, index) => [item.path, signed[index] ?? null]));
  return rows.map(({ photos, audio, ...story }) => {
    const photo_urls = (photos ?? []).filter(hasPath).map((item) => urls.get(item.path)).filter((url): url is string => Boolean(url));
    const audio_url = hasPath(audio) ? (urls.get(audio.path) ?? null) : null;
    return { ...story, photo_urls, audio_url };
  });
}

export async function listApprovedStories(request: StoryRequest = admin, storage: StoryMediaStorage = storyMediaStorage) {
  const rows = await request<Array<Row<PublicSuccessStory>>>(
    `${TABLE}?status=eq.approved&select=${PUBLIC_COLUMNS}&order=reviewed_at.desc&limit=60`,
    { method: "GET" },
  );
  return (await withMediaUrls(rows, storage)) as unknown as PublicSuccessStory[];
}

export async function listOwnStories(actor: StoryActor, request: StoryRequest = admin, storage: StoryMediaStorage = storyMediaStorage) {
  const rows = await request<Array<Row<OwnSuccessStory>>>(
    `${TABLE}?user_id=eq.${encodeURIComponent(actor.id)}&select=${OWN_COLUMNS}&order=created_at.desc&limit=200`,
    { method: "GET" },
  );
  // Retirado só aparece enquanto houver arquivo por apagar.
  const visible = rows.filter((row) => row.status !== "withdrawn" || mediaOf(row).length > 0);
  return (await withMediaUrls(visible, storage)) as unknown as OwnSuccessStory[];
}

export function assertCanSubmit(actor: StoryActor) {
  if (actor.role !== "client") {
    throw new SuccessStoryError("Somente contas de cliente enviam relatos.", 403);
  }
}

export async function createStory(
  actor: StoryActor,
  payload: unknown,
  media: ValidatedAttachment[] = [],
  request: StoryRequest = admin,
  storage: StoryMediaStorage = storyMediaStorage,
) {
  assertCanSubmit(actor);
  const input = parseStoryInput(payload, { hasAudio: media.some((item) => item.kind === "audio") });
  const pending = await request<Array<{ id: string }>>(
    `${TABLE}?user_id=eq.${encodeURIComponent(actor.id)}&status=eq.pending&select=id&limit=${MAX_PENDING_PER_USER}`,
    { method: "GET" },
  );
  if (pending.length >= MAX_PENDING_PER_USER) {
    throw new SuccessStoryError("Você já tem relatos aguardando aprovação. Espere a análise antes de enviar outro.", 409);
  }
  const id = crypto.randomUUID();
  const stored = media.length ? await storage.upload(id, media) : [];
  try {
    await request(TABLE, {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        ...input,
        id,
        photos: stored.filter((item) => item.kind === "image"),
        audio: stored.find((item) => item.kind === "audio") ?? null,
        user_id: actor.id,
        status: "pending",
        consent_at: new Date().toISOString(),
        consent_version: STORY_CONSENT_VERSION,
      }),
    });
  } catch (error) {
    // A resposta pode se perder depois de o banco gravar: só apaga se o relato não existe.
    const saved = stored.length
      ? await request<Array<{ id: string }>>(`${TABLE}?id=eq.${id}&select=id`, { method: "GET" }).catch(() => null)
      : [];
    if (saved && saved.length === 0) await storage.remove(stored.map((item) => item.path));
    throw error;
  }
}

export async function withdrawStory(
  actor: StoryActor,
  id: unknown,
  request: StoryRequest = admin,
  storage: StoryMediaStorage = storyMediaStorage,
) {
  if (typeof id !== "string" || requireUuid(id) !== id) throw new SuccessStoryError("Relato inválido.");
  const rows = await request<Array<{ id: string } & MediaColumns>>(
    `${TABLE}?id=eq.${id}&user_id=eq.${encodeURIComponent(actor.id)}&select=id,photos,audio`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ status: "withdrawn", updated_at: new Date().toISOString() }),
    },
  );
  if (!rows.length) throw new SuccessStoryError("Relato não encontrado.", 404);

  await discardMedia(id, rows[0], request, storage);
}

function assertModerator(actor: StoryActor) {
  if (actor.role !== "admin" && actor.role !== "specialist") {
    throw new SuccessStoryError("Acesso restrito a administradores e especialistas.", 403);
  }
}

export async function listStoriesForAdmin(actor: StoryActor, request: StoryRequest = admin, storage: StoryMediaStorage = storyMediaStorage) {
  assertModerator(actor);
  const list = (status: SuccessStoryStatus, order: string) =>
    request<Array<Row<AdminSuccessStory>>>(`${TABLE}?status=eq.${status}&select=${OWN_COLUMNS},user_id&order=${order}&limit=200`, { method: "GET" });
  // Uma consulta por situação: recusados não escondem a fila nem o que está no ar.
  const rows = (
    await Promise.all([list("pending", "created_at.asc"), list("approved", "reviewed_at.desc"), list("rejected", "reviewed_at.desc")])
  ).flat();
  if (!rows.length) return [];
  const stories = (await withMediaUrls(rows, storage)) as unknown as AdminSuccessStory[];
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
  storage: StoryMediaStorage = storyMediaStorage,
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
  const rows = await request<Array<{ id: string } & MediaColumns>>(`${TABLE}?id=eq.${id}&status=eq.${from}&select=id,photos,audio`, {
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
  // Recusado não volta ao ar, então foto e voz não ficam guardadas.
  if (to === "rejected") await discardMedia(id, rows[0], request, storage);
  return to;
}
