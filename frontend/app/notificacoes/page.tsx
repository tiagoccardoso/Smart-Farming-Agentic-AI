"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import SectionTitle from "../../components/SectionTitle";
import { useNotifications } from "../../components/notifications/NotificationProvider";
import type { NotificationItem, NotificationSource } from "../../lib/server/notifications";

const CATEGORY_OPTIONS = [
  ["new_quote", "Orçamentos"], ["new_appointment", "Agendamentos"], ["new_technical_opinion", "Pareceres técnicos"],
  ["human_review_requested", "Análises por especialista"], ["client_message", "Mensagens do cliente"],
  ["appointment_confirmed", "Agendamentos confirmados"], ["appointment_cancelled", "Cancelamentos"],
  ["appointment_upcoming", "Agendamentos próximos"], ["request_unattended", "Sem atendimento"],
  ["request_overdue", "Atrasadas"], ["delivery_failed", "Falhas de entrega"]
] as const;
const CLIENT_CATEGORY_OPTIONS = [
  ["client_case_update", "Atualizações dos seus casos"],
  ["client_opinion_response", "Respostas da equipe técnica"]
] as const;

const WORK_STATUS: Array<[string, string]> = [
  ["new", "Novo"], ["in_progress", "Em atendimento"], ["waiting_customer", "Aguardando cliente"]
];
const WORK_STATUS_FILTERS: Array<[string, string]> = [
  ["active", "Pendências ativas"], ["new", "Novo"], ["in_progress", "Em atendimento"],
  ["waiting_customer", "Aguardando cliente"], ["resolved", "Concluído"], ["cancelled", "Cancelado"]
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function formatWait(minutes: number) {
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

function workStatusLabel(value: string | null) {
  if (!value) return "Sem status";
  const map: Record<string, string> = { novo: "Novo", em_contato: "Em contato", confirmado: "Confirmado", concluido: "Concluído", cancelado: "Cancelado", waiting_review: "Aguardando revisão", pending: "Pendente", in_review: "Em revisão", reviewed: "Revisado", aberto: "Aberto", em_analise: "Em análise", aguardando_informacoes: "Aguardando informações", respondido: "Respondido" };
  return map[value] ?? value;
}

function requestSourceType(item: NotificationItem): NotificationSource | null {
  return ["request", "case", "opinion"].includes(item.sourceType) ? item.sourceType as NotificationSource : null;
}

export default function NotificationsPage() {
  const { profile, summary, markRead, markAllRead, refresh } = useNotifications();
  const isClient = profile?.role === "client";
  const isStaff = profile?.role === "admin" || profile?.role === "specialist";
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [assignees, setAssignees] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [readStatus, setReadStatus] = useState("all");
  const [attendanceStatus, setAttendanceStatus] = useState("active");
  const [assignee, setAssignee] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/notifications?limit=200&archived=${showArchived}`, { cache: "no-store", credentials: "same-origin" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível carregar a Central.");
      setItems(payload.items ?? []);
      setAssignees(payload.assignees ?? []);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar a Central.");
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const filtered = useMemo(() => items.filter((item) => {
    if (category && item.eventType !== category) return false;
    if (readStatus === "unread" && item.readAt) return false;
    if (readStatus === "read" && !item.readAt) return false;
    if (isStaff) {
      if (priority && item.priority !== priority) return false;
      if (attendanceStatus === "active" && item.workItem && !["new", "in_progress", "waiting_customer"].includes(item.workItem.status)) return false;
      if (attendanceStatus !== "active" && attendanceStatus !== "all" && item.workItem?.status !== attendanceStatus) return false;
      if (assignee === "mine" && item.workItem?.assigned_to !== profile?.id) return false;
      if (assignee === "unassigned" && item.workItem?.assigned_to) return false;
      if (assignee !== "all" && assignee !== "mine" && assignee !== "unassigned" && item.workItem?.assigned_to !== assignee) return false;
    }
    if (from && item.createdAt.slice(0, 10) < from) return false;
    if (to && item.createdAt.slice(0, 10) > to) return false;
    const q = search.trim().toLocaleLowerCase("pt-BR");
    const searchable = isStaff
      ? [item.title, item.summary, item.customerName ?? "", item.location ?? "", item.service ?? ""].join(" ")
      : item.title + " " + item.summary;
    if (q && !searchable.toLocaleLowerCase("pt-BR").includes(q)) return false;
    return true;
  }), [items, category, priority, readStatus, attendanceStatus, assignee, profile?.id, from, to, search, isStaff]);

  async function saveWorkItem(item: NotificationItem, body: Record<string, unknown>, success: string) {
    const sourceType = requestSourceType(item);
    if (!sourceType) return;
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/notifications/work-items", {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceType, sourceId: item.sourceId, ...body })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível atualizar o atendimento.");
      setNotice(success);
      await refresh();
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o atendimento.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkRead(item: NotificationItem) {
    if (item.readAt) return;
    setBusyId(item.id);
    setError("");
    try { await markRead(item.id); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível marcar como lida."); }
    finally { setBusyId(null); }
  }

  async function handleReadAll() {
    setError("");
    try {
      await markAllRead();
      await load();
      setNotice(isClient
        ? "Suas notificações foram marcadas como lidas."
        : "Notificações marcadas como lidas. As solicitações continuam na fila de atendimento.");
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível atualizar as notificações."); }
  }

  async function handleArchive(item: NotificationItem) {
    setBusyId(item.id);
    setError("");
    try {
      const response = await fetch(`/api/notifications/${encodeURIComponent(item.id)}`, { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "archive" }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível arquivar a notificação.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível arquivar a notificação."); }
    finally { setBusyId(null); }
  }

  function renderAdvancedFilters() {
    return (
      <>
        <label>
          <span className="sr-only">Categoria</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800">
            <option value="">Todas as categorias</option>
            {(isClient ? CLIENT_CATEGORY_OPTIONS : isStaff ? CATEGORY_OPTIONS : []).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {isStaff && <label>
          <span className="sr-only">Prioridade</span>
          <select value={priority} onChange={(event) => setPriority(event.target.value)} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800">
            <option value="">Todas as prioridades</option>
            <option value="high">Alta</option>
            <option value="normal">Normal</option>
            <option value="administrative">Administrativa</option>
          </select>
        </label>}
        {isStaff && <label>
          <span className="sr-only">Leitura</span>
          <select value={readStatus} onChange={(event) => setReadStatus(event.target.value)} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800">
            <option value="all">Lidas e não lidas</option>
            <option value="unread">Não lidas</option>
            <option value="read">Lidas</option>
          </select>
        </label>}
        {isStaff && <label>
          <span className="sr-only">Status do atendimento</span>
          <select value={attendanceStatus} onChange={(event) => setAttendanceStatus(event.target.value)} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800">
            <option value="all">Todos os atendimentos</option>
            {WORK_STATUS_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        <label>
          <span className="sr-only">Responsável</span>
          <select value={assignee} onChange={(event) => setAssignee(event.target.value)} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800">
            <option value="all">Todos os responsáveis</option>
            <option value="mine">Atribuídas a mim</option>
            <option value="unassigned">Sem responsável</option>
            {assignees.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2 sm:col-span-2">
          <label><span className="sr-only">De</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Data inicial" className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800" /></label>
          <label><span className="sr-only">Até</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Data final" className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800" /></label>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} className="h-4 w-4 accent-moss-700" />
          Incluir notificações arquivadas
        </label>
        <div className="flex items-center justify-end sm:col-span-2">
          <button type="button" onClick={handleReadAll} disabled={!summary?.unreadCount} className="rounded-full px-3 py-2 text-sm font-semibold text-leaf-800 underline-offset-4 hover:bg-leaf-50 hover:underline disabled:cursor-not-allowed disabled:text-slate-400">
            Marcar todas como lidas
          </button>
        </div>
      </>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12 lg:px-8">
      <div className="flex flex-col gap-4 border-b border-paper-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div><SectionTitle title="Central de Notificações" subtitle={isClient ? "Acompanhe as atualizações dos seus casos e pareceres." : "Acompanhe o que exige resposta, o tempo de espera e quem está atendendo."} /></div>
        <div className="flex flex-wrap gap-2">
          {profile?.role === "admin" && <Link href="/notificacoes/historico" className="rounded-full border border-paper-300 bg-white px-4 py-2 text-sm font-semibold text-moss-800 hover:bg-paper-50">Histórico de envios</Link>}
          {profile?.role === "admin" && <Link href="/notificacoes/configuracoes" className="rounded-full bg-moss-700 px-4 py-2 text-sm font-semibold text-white hover:bg-moss-800">Configurar canais</Link>}
        </div>
      </div>

      {isClient && <dl className="flex flex-wrap gap-x-6 gap-y-2 border-b border-paper-200 py-4 text-sm">
        <div><dt className="inline text-slate-600">Não lidas </dt><dd className="inline font-bold tabular-nums text-moss-800">{summary?.unreadCount ?? "—"}</dd></div>
      </dl>}
      {isStaff && <dl className="flex flex-wrap gap-x-6 gap-y-2 border-b border-paper-200 py-4 text-sm">
        <div><dt className="inline text-slate-600">Pendências </dt><dd className="inline font-bold tabular-nums text-moss-800">{summary?.pendingCount ?? "—"}</dd></div>
        <div><dt className="inline text-slate-600">Não lidas </dt><dd className="inline font-bold tabular-nums text-moss-800">{summary?.unreadCount ?? "—"}</dd></div>
        <div><dt className="inline text-slate-600">Em atraso </dt><dd className="inline font-bold tabular-nums text-amber-800">{summary?.categories.overdue ?? "—"}</dd></div>
        <div><dt className="inline text-slate-600">Próximos agendamentos </dt><dd className="inline font-bold tabular-nums text-moss-800">{summary?.categories.upcoming ?? "—"}</dd></div>
        <div><dt className="inline text-slate-600">Atendidas </dt><dd className="inline font-bold tabular-nums text-moss-800">{summary?.resolvedCount ?? "—"}</dd></div>
      </dl>}

      <form className="grid gap-3 border-b border-paper-200 py-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => event.preventDefault()} aria-label="Filtros da Central">
        <label className="sm:col-span-2 lg:col-span-2">
          <span className="sr-only">{isClient ? "Buscar nas suas notificações" : "Cliente ou solicitação"}</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isClient ? "Buscar nos seus casos" : "Buscar cliente ou solicitação"} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-600 focus:border-leaf-600" />
        </label>

        <details className="group sm:col-span-2 lg:hidden">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl border border-paper-300 bg-white px-4 py-3 text-sm font-semibold text-moss-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf-600 [&::-webkit-details-marker]:hidden">
            Mais filtros
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 7.5 5 5 5-5" /></svg>
          </summary>
          <div className="grid gap-3 px-1 pt-3 sm:grid-cols-2">
            {renderAdvancedFilters()}
          </div>
        </details>

        <div className="hidden lg:contents">{renderAdvancedFilters()}</div>
      </form>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl border border-moss-200 bg-moss-50 px-4 py-3 text-sm text-moss-800">{notice}</p>}

      <div className="mt-2">
        <div className="flex items-center justify-between gap-3 border-b border-paper-200 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
          <span>{loading ? (isClient ? "Carregando notificações" : "Carregando fila") : filtered.length + (isClient ? " notificações" : " registros")}</span><span className="hidden sm:inline">Mais recentes primeiro · horários de Brasília</span>
        </div>
        {loading && <div className="space-y-3 py-5" aria-live="polite"><div className="h-20 animate-pulse rounded-xl bg-paper-100" /><div className="h-20 animate-pulse rounded-xl bg-paper-100" /></div>}
        {!loading && !filtered.length && <div className="py-12 text-center"><h2 className="text-lg font-bold text-moss-800">{items.length ? "Nenhum registro corresponde aos filtros" : isClient ? "Sem atualizações por enquanto" : "A fila está vazia"}</h2><p className="mt-2 text-sm text-slate-600">{items.length ? "Ajuste os filtros para ver outras notificações." : isClient ? "As atualizações dos seus casos e pareceres aparecerão aqui." : "As novas solicitações aparecerão aqui quando forem registradas."}</p></div>}
        {!loading && filtered.map((item) => {
          const sourceType = requestSourceType(item);
          const assignedTo = item.workItem?.assigned_to ?? null;
          const ownedByMe = assignedTo && assignedTo === profile?.id;
          const assignedElsewhere = assignedTo && assignedTo !== profile?.id;
          const canAssign = sourceType && (profile?.role === "admin" || !assignedElsewhere);
          return (
            <article key={item.id} className={`border-b border-paper-200 py-5 ${item.readAt ? "" : "bg-moss-50/35"}`}>
              <div className={isStaff ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-8" : "grid gap-4"}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-base font-bold text-moss-800">{item.title}</h2>
                    {isStaff && <span className={item.priority === "high" ? "text-xs font-bold text-amber-800" : item.priority === "administrative" ? "text-xs font-bold text-red-800" : "text-xs font-bold text-slate-600"}>{item.priority === "high" ? "Prioridade alta" : item.priority === "administrative" ? "Administrativa" : "Normal"}</span>}
                    {!item.readAt && <span className="rounded-full bg-moss-100 px-2 py-0.5 text-[11px] font-semibold text-moss-800">Não lida</span>}
                    {item.archivedAt && <span className="text-xs font-semibold text-slate-500">Arquivada</span>}
                  </div>
                  <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-700">{item.summary}</p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span>{item.category}</span>
                    {isStaff && item.customerName && <span>Cliente: {item.customerName}</span>}
                    {isStaff && item.location && <span>{item.location}</span>}
                    {isStaff && item.service && <span>{item.service}</span>}
                    <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                    {isStaff && <span>Espera: {formatWait(item.elapsedMinutes)}</span>}
                    {isStaff && <span>Atendimento: {workStatusLabel(item.workItem?.status ?? item.businessStatus)}</span>}
                    {isStaff && <span>{assignedTo ? "Responsável: " + (item.workItem?.assignee_name ?? "equipe") : "Sem responsável"}</span>}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Link href={item.href} className="rounded-full bg-moss-700 px-4 py-2 text-sm font-semibold text-white hover:bg-moss-800">{isClient ? item.sourceType === "case" ? "Abrir meus casos" : "Abrir meus relatórios" : "Abrir registro"}</Link>
                    {!item.readAt && <button type="button" onClick={() => void handleMarkRead(item)} disabled={busyId === item.id} className="rounded-full px-3 py-2 text-sm font-semibold text-leaf-800 underline-offset-4 hover:bg-leaf-50 hover:underline disabled:opacity-60">Marcar como lida</button>}
                    {!item.archivedAt && <button type="button" onClick={() => void handleArchive(item)} disabled={busyId === item.id} className="rounded-full px-3 py-2 text-sm font-semibold text-slate-600 underline-offset-4 hover:bg-paper-100 hover:underline disabled:opacity-60">Arquivar</button>}
                  </div>
                </div>

                {isStaff && sourceType && <div className="flex flex-col gap-2 border-t border-paper-200 pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                  {canAssign && <button type="button" disabled={busyId === item.id} onClick={() => void saveWorkItem(item, { assignedTo: ownedByMe ? null : profile?.id }, ownedByMe ? "Atendimento liberado." : "Solicitação atribuída a você.")} className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-left text-sm font-semibold text-moss-800 hover:bg-paper-50 disabled:opacity-60">{ownedByMe ? "Liberar atendimento" : "Assumir atendimento"}</button>}
                  {assignedElsewhere && profile?.role !== "admin" && <p className="text-xs leading-5 text-slate-600">Este atendimento está atribuído a {item.workItem?.assignee_name ?? "outra pessoa da equipe"}.</p>}
                  {item.workItem && ["resolved", "cancelled"].includes(item.workItem.status) ? <p className="text-xs leading-5 text-slate-600">Atendimento {item.workItem.status === "resolved" ? "concluído" : "cancelado"} no registro de origem.</p> : <label className="text-xs font-semibold text-slate-600">Status do atendimento
                    <select value={item.workItem?.status ?? "new"} disabled={busyId === item.id} onChange={(event) => void saveWorkItem(item, { status: event.target.value }, "Status do atendimento atualizado.")} className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm font-normal text-slate-800">
                      {WORK_STATUS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>}
                  <details className="text-sm">
                    <summary className="cursor-pointer rounded-lg py-1 font-semibold text-leaf-800 underline-offset-4 hover:underline">Observação interna</summary>
                    <form className="mt-2" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const input = form.elements.namedItem("note") as HTMLTextAreaElement; void saveWorkItem(item, { internalNotes: input.value }, "Observação interna salva."); }}>
                      <textarea name="note" maxLength={4000} defaultValue={item.workItem?.internal_notes ?? ""} rows={3} aria-label="Observação interna do atendimento" placeholder="Registre um contexto para a equipe" className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-sm text-slate-800" />
                      <button type="submit" disabled={busyId === item.id} className="mt-2 rounded-full border border-moss-700 px-3 py-1.5 text-xs font-semibold text-moss-800 hover:bg-moss-50 disabled:opacity-60">Salvar observação</button>
                    </form>
                  </details>
                </div>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
