"use client";

/** Fila de aprovação dos casos de sucesso (administradores e especialistas). */

import { useCallback, useEffect, useState } from "react";
import StoryMedia from "../../../components/success-stories/StoryMedia";
import { getCurrentAuthSession } from "../../../lib/supabaseAuth";
import type { SuccessStoryStatus } from "../../../lib/success-stories";
import type { AdminSuccessStory } from "../../../lib/server/success-stories";

type Action = "approve" | "reject" | "unpublish";

const TABS: Array<{ status: SuccessStoryStatus; label: string; empty: string }> = [
  { status: "pending", label: "Pendentes", empty: "Nenhum relato aguardando aprovação." },
  { status: "approved", label: "Publicados", empty: "Nenhum relato publicado." },
  { status: "rejected", label: "Não publicados", empty: "Nenhum relato recusado." },
];

async function api<T>(init: RequestInit = {}): Promise<T> {
  const session = await getCurrentAuthSession();
  if (!session?.access_token) throw new Error("Sessão expirada. Faça login novamente.");
  const response = await fetch("/api/admin/success-stories", {
    ...init,
    cache: "no-store",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || "Não foi possível concluir.");
  return payload as T;
}

export default function AdminSuccessStoriesPage() {
  const [stories, setStories] = useState<AdminSuccessStory[]>([]);
  const [tab, setTab] = useState<SuccessStoryStatus>("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      setStories((await api<{ stories: AdminSuccessStory[] }>()).stories);
      setLoadFailed(false);
    } catch (cause) {
      setLoadFailed(true);
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar os relatos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function moderate(id: string, action: Action) {
    if (action !== "approve" && !window.confirm("Esta decisão não pode ser desfeita, e as fotos e o áudio do relato serão apagados. Continuar?")) return;
    setNotice("");
    setBusyId(id);
    setError("");
    try {
      await api({ method: "PATCH", body: JSON.stringify({ id, action, reason: reasons[id] }) });
      setNotice(action === "approve" ? "Relato publicado." : action === "reject" ? "Relato recusado." : "Relato retirado do site.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o relato.");
    } finally {
      await load();
      setBusyId(null);
    }
  }

  const visible = stories.filter((story) => story.status === tab);

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:py-16">
      <h1 className="font-display text-3xl text-moss-900 sm:text-4xl">Aprovação de casos de sucesso</h1>
      <p className="mt-3 max-w-[68ch] text-base leading-7 text-slate-600">
        Só os relatos aprovados aparecem no site. Antes de aprovar, veja as fotos, ouça o áudio e confira se não há contato, documento, rosto ou dado de outra pessoa.
      </p>

      <div role="group" aria-label="Situação dos relatos" className="mt-6 flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.status}
            type="button"
            aria-pressed={tab === item.status}
            onClick={() => setTab(item.status)}
            className={`min-h-11 rounded-lg border px-4 text-sm font-semibold ${tab === item.status ? "border-moss-900 bg-moss-100 text-moss-900" : "border-paper-200 bg-white text-slate-700"}`}
          >
            {item.label} ({stories.filter((story) => story.status === item.status).length})
          </button>
        ))}
      </div>

      <p aria-live="polite" className="mt-4 text-sm font-semibold text-moss-900">{notice}</p>
      {error ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}

      {loading ? (
        <p className="mt-8 text-sm text-slate-600">Carregando relatos...</p>
      ) : loadFailed && !stories.length ? null : visible.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-paper-200 bg-paper-50 p-5 text-sm text-slate-600">
          {TABS.find((item) => item.status === tab)?.empty}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-paper-200 border-y border-paper-200">
          {visible.map((story) => (
            <li key={story.id} className="py-6">
              <h2 className="font-display text-2xl text-moss-900 [overflow-wrap:anywhere]">{story.title}</h2>
              <p className="mt-1 text-sm font-semibold text-leaf-700">
                {[story.display_name, [story.city, story.state].filter(Boolean).join("/"), story.crop].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">
                Conta que enviou: {story.author?.full_name || "sem nome no perfil"}
                {story.author?.created_at ? `, criada em ${new Date(story.author.created_at).toLocaleDateString("pt-BR")}` : ""}
              </p>
              <p className="mt-1 text-xs text-slate-600">Enviado em {new Date(story.created_at).toLocaleString("pt-BR")}</p>
              {story.body ? <p className="mt-3 whitespace-pre-wrap text-base leading-7 text-slate-700 [overflow-wrap:anywhere]">{story.body}</p> : null}
              <StoryMedia title={story.title} photoUrls={story.photo_urls} audioUrl={story.audio_url} />

              {story.status !== "rejected" ? (
                <div className="mt-4 grid gap-3 sm:flex sm:items-end">
                  <label className="block flex-1 text-sm font-semibold text-moss-900">
                    Motivo da recusa (opcional, o cliente verá)
                    <input
                      className="mt-1 w-full rounded-xl border border-paper-200 bg-white px-4 py-3 text-base"
                      maxLength={500}
                      value={reasons[story.id] ?? ""}
                      onChange={(event) => setReasons((current) => ({ ...current, [story.id]: event.target.value }))}
                    />
                  </label>
                  {story.status === "pending" ? (
                    <>
                      <button type="button" disabled={busyId !== null} aria-label={`Aprovar e publicar ${story.title}`} onClick={() => void moderate(story.id, "approve")} className="ps-button ps-button-primary disabled:opacity-60">Aprovar e publicar</button>
                      <button type="button" disabled={busyId !== null} aria-label={`Recusar ${story.title}`} onClick={() => void moderate(story.id, "reject")} className="ps-button ps-button-secondary disabled:opacity-60">Recusar</button>
                    </>
                  ) : (
                    <button type="button" disabled={busyId !== null} aria-label={`Tirar do site ${story.title}`} onClick={() => void moderate(story.id, "unpublish")} className="ps-button ps-button-secondary disabled:opacity-60">Tirar do site</button>
                  )}
                </div>
              ) : story.rejection_reason ? (
                <p className="mt-3 text-sm text-slate-600 [overflow-wrap:anywhere]">Motivo: {story.rejection_reason}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
