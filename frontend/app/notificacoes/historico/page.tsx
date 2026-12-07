"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import SectionTitle from "../../../components/SectionTitle";

type Event = { id: string; event_type: string; title: string; summary: string; status: string; attempts: number; created_at: string; processed_at: string | null; last_error: string | null };
type Delivery = { id: string; event_id: string; recipient_user_id: string; recipient_name: string; channel: string; status: string; attempts: number; provider_message_id: string | null; last_error: string | null; last_attempt_at: string | null; delivered_at: string | null; created_at: string; event: Event | null };
type HistoryPayload = { events: Event[]; deliveries: Delivery[]; queued: number };

const STATUS_LABELS: Record<string, string> = { pending: "Na fila", processing: "Em processamento", retry: "Nova tentativa", processed: "Processado", sent: "Aceito pelo provedor", delivered: "Entregue", failed: "Falhou", unknown: "Resultado desconhecido", blocked: "Bloqueado" };

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export default function NotificationHistoryPage() {
  const [data, setData] = useState<HistoryPayload>({ events: [], deliveries: [], queued: 0 });
  const [status, setStatus] = useState("all");
  const [channel, setChannel] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/notifications/history", { cache: "no-store", credentials: "same-origin" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível carregar o histórico.");
      setData(payload);
      setSelected([]);
      setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar o histórico."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  const visible = useMemo(() => data.deliveries
    .filter((delivery) => status === "all" || delivery.status === status)
    .filter((delivery) => channel === "all" || delivery.channel === channel), [data.deliveries, status, channel]);
  const eligibleIds = visible.filter((delivery) => ["failed", "blocked"].includes(delivery.status)).map((delivery) => delivery.id);

  function toggleSelected(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  async function reprocess() {
    const deliveryIds = selected.filter((id) => eligibleIds.includes(id));
    if (!deliveryIds.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/notifications/history", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deliveryIds }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível reprocessar as falhas.");
      setNotice(`${payload.reprocessed} tentativa(s) recolocada(s) na fila.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível reprocessar as falhas."); }
    finally { setBusy(false); }
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12 lg:px-8">
      <div className="flex flex-col gap-3 border-b border-paper-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div><SectionTitle title="Histórico de notificações" subtitle="Acompanhe a fila, as tentativas e os retornos dos provedores externos." /></div>
        <Link href="/notificacoes" className="text-sm font-semibold text-leaf-800 underline-offset-4 hover:underline">Voltar à Central</Link>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl border border-moss-200 bg-moss-50 px-4 py-3 text-sm text-moss-800">{notice}</p>}

      <dl className="flex flex-wrap gap-x-7 gap-y-2 border-b border-paper-200 py-4 text-sm">
        <div><dt className="inline text-slate-600">Na fila </dt><dd className="inline font-bold tabular-nums text-moss-800">{data.queued}</dd></div>
        <div><dt className="inline text-slate-600">Aceitas/entregues </dt><dd className="inline font-bold tabular-nums text-moss-800">{data.deliveries.filter((item) => ["sent", "delivered"].includes(item.status)).length}</dd></div>
        <div><dt className="inline text-slate-600">Falhas ou bloqueios </dt><dd className="inline font-bold tabular-nums text-red-800">{data.deliveries.filter((item) => ["failed", "blocked", "unknown"].includes(item.status)).length}</dd></div>
      </dl>

      <div className="flex flex-col gap-3 border-b border-paper-200 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <label className="text-xs font-semibold text-slate-600">Status<select value={status} onChange={(event) => setStatus(event.target.value)} className="ml-2 rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-800"><option value="all">Todos</option>{Object.entries(STATUS_LABELS).filter(([value]) => value !== "processed" && value !== "retry").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600">Canal<select value={channel} onChange={(event) => setChannel(event.target.value)} className="ml-2 rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-800"><option value="all">Todos</option><option value="email">E-mail</option><option value="whatsapp">WhatsApp</option></select></label>
        </div>
        <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => setSelected(eligibleIds)} disabled={!eligibleIds.length} className="text-sm font-semibold text-leaf-800 underline-offset-4 hover:underline disabled:text-slate-400">Selecionar falhas elegíveis</button><button type="button" onClick={() => void reprocess()} disabled={busy || !selected.some((id) => eligibleIds.includes(id))} className="rounded-full bg-moss-700 px-4 py-2 text-sm font-semibold text-white hover:bg-moss-800 disabled:cursor-not-allowed disabled:bg-slate-300">{busy ? "Enfileirando…" : "Reprocessar selecionadas"}</button></div>
      </div>

      <div className="mt-2">
        {loading && <p className="py-8 text-sm text-slate-600" aria-live="polite">Carregando histórico…</p>}
        {!loading && !visible.length && <p className="py-10 text-sm text-slate-600">Nenhuma tentativa corresponde a estes filtros.</p>}
        {!loading && visible.map((delivery) => {
          const reprocessable = ["failed", "blocked"].includes(delivery.status);
          return <article key={delivery.id} className="grid gap-3 border-b border-paper-200 py-4 sm:grid-cols-[auto_minmax(0,1fr)_12rem] sm:items-start">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={selected.includes(delivery.id)} disabled={!reprocessable} onChange={() => toggleSelected(delivery.id)} aria-label={`Selecionar tentativa para ${delivery.event?.title ?? "reprocessamento"}`} className="h-4 w-4 accent-moss-700 disabled:opacity-30" /></label>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-moss-800">{delivery.event?.title ?? "Evento da Central"}</h2>
              <p className="mt-1 text-sm leading-5 text-slate-700">{delivery.event?.summary ?? "Não há resumo disponível."}</p>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600"><span>{delivery.channel === "email" ? "E-mail" : "WhatsApp"}</span><span>Para: {delivery.recipient_name}</span><span>{formatDate(delivery.last_attempt_at ?? delivery.created_at)}</span><span>Tentativas: {delivery.attempts}</span>{delivery.provider_message_id && <span>ID do provedor: {delivery.provider_message_id}</span>}</p>
              {delivery.last_error && <p className="mt-1 text-xs text-red-800">Detalhe: {delivery.last_error}</p>}
            </div>
            <div className="text-sm font-semibold text-slate-700 sm:text-right"><span className={delivery.status === "failed" || delivery.status === "blocked" || delivery.status === "unknown" ? "text-red-800" : delivery.status === "delivered" ? "text-leaf-800" : "text-slate-700"}>{STATUS_LABELS[delivery.status] ?? delivery.status}</span><time className="mt-1 block text-xs font-normal text-slate-500">{delivery.delivered_at ? `Entregue ${formatDate(delivery.delivered_at)}` : ""}</time></div>
          </article>;
        })}
      </div>

      <section aria-labelledby="queue-title" className="mt-10 border-t border-paper-200 pt-6">
        <h2 id="queue-title" className="text-lg font-bold text-moss-800">Fila de eventos</h2>
        <div className="mt-3 divide-y divide-paper-200">
          {data.events.filter((event) => ["pending", "retry", "processing", "failed"].includes(event.status)).map((event) => <article key={event.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between"><div><h3 className="text-sm font-semibold text-slate-800">{event.title}</h3><p className="mt-1 text-xs text-slate-600">{event.summary} · Criado em {formatDate(event.created_at)}</p>{event.last_error && <p className="mt-1 text-xs text-red-800">{event.last_error}</p>}</div><span className="shrink-0 text-xs font-semibold text-slate-600">{STATUS_LABELS[event.status] ?? event.status} · {event.attempts} tentativas</span></article>)}
          {!data.events.some((event) => ["pending", "retry", "processing", "failed"].includes(event.status)) && <p className="py-5 text-sm text-slate-600">Nenhum evento aguarda processamento.</p>}
        </div>
      </section>
    </section>
  );
}
