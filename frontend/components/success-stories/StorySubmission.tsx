"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { getCurrentAuthSession } from "../../lib/supabaseAuth";
import { STORY_CONSENT_TEXT, STORY_LIMITS, STORY_STATUS_LABELS, type OwnSuccessStory } from "../../lib/success-stories";

type Access = "loading" | "guest" | "team" | "client";

const EMPTY = { display_name: "", city: "", state: "", crop: "", title: "", body: "", consent: false };
const FIELD = "mt-1 w-full rounded-xl border border-paper-200 bg-white px-4 py-3 text-base text-moss-900";
const LABEL = "block text-sm font-semibold text-moss-900";

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const session = await getCurrentAuthSession();
  if (!session?.access_token) throw new Error("Sessão expirada. Faça login novamente.");
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || "Não foi possível concluir. Tente novamente.");
  return payload as T;
}

export default function StorySubmission() {
  const [access, setAccess] = useState<Access>("loading");
  const [form, setForm] = useState(EMPTY);
  const [mine, setMine] = useState<OwnSuccessStory[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMine = useCallback(async () => {
    const payload = await api<{ stories: OwnSuccessStory[] }>("/api/success-stories/mine");
    setMine(payload.stories);
  }, []);

  useEffect(() => {
    let active = true;
    getCurrentAuthSession()
      .catch(() => null)
      .then((session) => {
        if (!active) return;
        const role = session?.profile?.role;
        setAccess(!role ? "guest" : role === "client" ? "client" : "team");
        // Quem já enviou precisa conseguir retirar, mesmo que o papel tenha mudado.
        if (role) void loadMine().catch((cause) => setError(cause.message));
      });
    return () => {
      active = false;
    };
  }, [loadMine]);

  function set(key: keyof typeof EMPTY, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/success-stories", { method: "POST", body: JSON.stringify(form) });
      setForm(EMPTY);
      setNotice("Relato enviado. Ele aparecerá no site depois da aprovação.");
      await loadMine().catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar o relato.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(story: OwnSuccessStory) {
    if (!window.confirm(`Retirar o relato "${story.title}"? Para publicar de novo será preciso enviá-lo outra vez.`)) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/success-stories/mine?id=${encodeURIComponent(story.id)}`, { method: "DELETE" });
      setNotice("Relato retirado.");
      await loadMine();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível retirar o relato.");
    } finally {
      setBusy(false);
    }
  }

  const text = (key: "display_name" | "city" | "crop" | "title", label: string, required = true) => (
    <label className={LABEL}>
      {label}
      <input
        className={FIELD}
        value={form[key]}
        required={required}
        minLength={STORY_LIMITS[key].min || undefined}
        maxLength={STORY_LIMITS[key].max}
        onChange={(event) => set(key, event.target.value)}
      />
    </label>
  );

  return (
    <section aria-labelledby="contar-historia" className="mt-12 max-w-3xl">
      <h2 id="contar-historia" className="font-display text-3xl text-moss-900">Conte a sua experiência</h2>

      {access === "loading" ? <p className="mt-3 text-sm text-slate-600">Verificando sua conta...</p> : null}

      {access === "guest" ? (
        <div className="mt-3">
          <p className="text-base leading-7 text-slate-600">Entre na sua conta de cliente para enviar um relato.</p>
          <Link href="/login?next=%2Fcasos-de-sucesso" className="ps-button ps-button-primary mt-4">Entrar para contar</Link>
        </div>
      ) : null}

      {access === "team" ? (
        <p className="mt-3 text-base leading-7 text-slate-600">O envio de relatos é exclusivo para contas de cliente.</p>
      ) : null}

      {access === "client" ? (
        <>
          <p className="mt-3 text-base leading-7 text-slate-600">
            O relato passa pela aprovação do administrador antes de aparecer no site. Não inclua telefone, e-mail, documentos ou dados de outras pessoas.
          </p>
          <form onSubmit={submit} className="mt-6 grid gap-4">
            {text("display_name", "Nome que aparecerá no site")}
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
              {text("city", "Cidade (opcional)", false)}
              <label className={LABEL}>
                UF
                <input className={FIELD} value={form.state} maxLength={2} pattern="[A-Za-z]{2}" onChange={(event) => set("state", event.target.value)} />
              </label>
            </div>
            {text("crop", "Cultura")}
            {text("title", "Título do relato")}
            <label className={LABEL}>
              Seu relato
              <textarea
                className={FIELD}
                rows={7}
                required
                minLength={STORY_LIMITS.body.min}
                maxLength={STORY_LIMITS.body.max}
                value={form.body}
                onChange={(event) => set("body", event.target.value)}
                aria-describedby="relato-ajuda"
              />
              <span id="relato-ajuda" className="mt-1 block text-xs font-normal text-slate-600">
                De {STORY_LIMITS.body.min} a {STORY_LIMITS.body.max} caracteres. {form.body.length}/{STORY_LIMITS.body.max}
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-3 text-sm leading-6 text-slate-700">
              <input type="checkbox" required className="mt-1 h-5 w-5 shrink-0" checked={form.consent} onChange={(event) => set("consent", event.target.checked)} />
              {STORY_CONSENT_TEXT}
            </label>
            <div>
              <button type="submit" disabled={busy} className="ps-button ps-button-primary w-full disabled:opacity-60 sm:w-auto">
                {busy ? "Enviando..." : "Enviar para aprovação"}
              </button>
            </div>
          </form>
        </>
      ) : null}

      <div aria-live="polite">
        {notice ? <p className="mt-4 rounded-xl border border-leaf-200 bg-leaf-50 p-4 text-sm text-moss-900">{notice}</p> : null}
      </div>
      {error ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}

      {mine.length ? (
        <div className="mt-8">
          <h3 className="font-display text-2xl text-moss-900">Seus relatos</h3>
          <ul className="mt-3 divide-y divide-paper-200 border-y border-paper-200">
            {mine.map((story) => (
              <li key={story.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-moss-900 [overflow-wrap:anywhere]">{story.title}</p>
                  <p className="text-sm text-slate-600">{STORY_STATUS_LABELS[story.status]}</p>
                  {story.status === "rejected" && story.rejection_reason ? (
                    <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">Motivo: {story.rejection_reason}</p>
                  ) : null}
                </div>
                <button type="button" disabled={busy} aria-label={`Retirar o relato ${story.title}`} onClick={() => void withdraw(story)} className="ps-button ps-button-secondary shrink-0 disabled:opacity-60">Retirar</button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
