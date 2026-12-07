"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import SectionTitle from "../../../components/SectionTitle";

type Setting = { event_type: string; enabled: boolean; email_enabled: boolean; whatsapp_enabled: boolean; reminder_hours: number[]; max_reminders: number };
type Provider = { enabled: boolean; configured: boolean; lastTest: { success: boolean; createdAt: string } | null };
type Recipient = {
  id: string | null; user_id: string; display_name: string | null; email: string | null; whatsapp: string | null;
  active: boolean; event_types: string[]; channels: string[]; quiet_start: string | null; quiet_end: string | null;
  role: string; configured: boolean;
};
type Delivery = { channel: string; status: string; last_error: string | null; last_attempt_at: string | null; delivered_at: string | null; created_at: string };
type History = { deliveries: Delivery[]; queued: number };

const EVENTS = [
  ["new_quote", "Novo orçamento"], ["new_appointment", "Novo pedido de agendamento"],
  ["new_technical_opinion", "Novo parecer técnico"], ["human_review_requested", "Análise por especialista"],
  ["client_message", "Mensagem do cliente"], ["appointment_confirmed", "Agendamento confirmado"],
  ["appointment_cancelled", "Cancelamento"], ["appointment_upcoming", "Agendamento próximo"],
  ["request_unattended", "Solicitação sem atendimento"], ["request_overdue", "Solicitação atrasada"],
  ["delivery_failed", "Falha no envio"]
] as const;

function formatDate(value: string | null | undefined) {
  if (!value) return "Ainda não houve envio";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

function defaultRecipient(userId: string): Recipient {
  return { id: null, user_id: userId, display_name: "", email: "", whatsapp: "", active: true, event_types: EVENTS.map(([event]) => event).filter((event) => event !== "delivery_failed"), channels: [], quiet_start: null, quiet_end: null, role: "specialist", configured: false };
}

export default function NotificationSettingsPage() {
  const [settings, setSettings] = useState<Setting[]>([]);
  const [providers, setProviders] = useState<{ email: Provider; whatsapp: Provider } | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [history, setHistory] = useState<History | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [recipientForm, setRecipientForm] = useState<Recipient | null>(null);
  const [reminderDrafts, setReminderDrafts] = useState<Record<string, string>>({});
  const [maxReminderDrafts, setMaxReminderDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [settingResponse, recipientResponse, historyResponse] = await Promise.all([
        fetch("/api/admin/notifications/settings", { cache: "no-store", credentials: "same-origin" }),
        fetch("/api/admin/notifications/recipients", { cache: "no-store", credentials: "same-origin" }),
        fetch("/api/admin/notifications/history", { cache: "no-store", credentials: "same-origin" })
      ]);
      const [settingPayload, recipientPayload, historyPayload] = await Promise.all([settingResponse.json(), recipientResponse.json(), historyResponse.json()]);
      if (!settingResponse.ok) throw new Error(settingPayload?.error || "Não foi possível carregar os canais.");
      if (!recipientResponse.ok) throw new Error(recipientPayload?.error || "Não foi possível carregar os destinatários.");
      if (!historyResponse.ok) throw new Error(historyPayload?.error || "Não foi possível carregar o monitoramento.");
      setSettings(settingPayload.settings ?? []);
      setProviders(settingPayload.providers ?? null);
      setRecipients(recipientPayload.recipients ?? []);
      setHistory(historyPayload);
      setReminderDrafts(Object.fromEntries((settingPayload.settings ?? []).map((item: Setting) => [item.event_type, (item.reminder_hours ?? []).join(", ")])));
      setMaxReminderDrafts(Object.fromEntries((settingPayload.settings ?? []).map((item: Setting) => [item.event_type, String(item.max_reminders ?? 0)])));
      setSelectedUserId((current: string) => current || recipientPayload.recipients?.[0]?.user_id || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar as configurações.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const selected = recipients.find((recipient) => recipient.user_id === selectedUserId);
    setRecipientForm(selected ? { ...selected, event_types: [...selected.event_types], channels: [...selected.channels] } : selectedUserId ? defaultRecipient(selectedUserId) : null);
  }, [recipients, selectedUserId]);

  const lastEmail = useMemo(() => history?.deliveries.find((item) => item.channel === "email"), [history]);
  const lastWhatsApp = useMemo(() => history?.deliveries.find((item) => item.channel === "whatsapp"), [history]);

  async function patchSetting(eventType: string, values: Record<string, unknown>) {
    setBusy(eventType); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/notifications/settings", { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event_type: eventType, ...values }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível salvar esta preferência.");
      setSettings((current) => current.map((item) => item.event_type === eventType ? payload.setting : item));
      setNotice("Preferência atualizada.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar esta preferência."); }
    finally { setBusy(""); }
  }

  async function saveReminders(eventType: string) {
    const raw = reminderDrafts[eventType]?.trim() ?? "";
    const reminderHours = raw ? raw.split(",").map((part) => Number(part.trim())) : [];
    const maxReminders = Number(maxReminderDrafts[eventType]);
    if (reminderHours.some((value) => !Number.isInteger(value) || value < 0 || value > 720) || !Number.isInteger(maxReminders) || maxReminders < 0 || maxReminders > 10) {
      setError("Informe intervalos inteiros entre 0 e 720 horas e até 10 lembretes."); return;
    }
    await patchSetting(eventType, { reminder_hours: [...new Set(reminderHours)], max_reminders: maxReminders });
  }

  function updateRecipient(field: keyof Recipient, value: unknown) {
    setRecipientForm((current) => current ? { ...current, [field]: value } as Recipient : current);
  }

  async function saveRecipient(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recipientForm) return;
    setBusy("recipient"); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/notifications/recipients", { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(recipientForm) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Não foi possível salvar o destinatário.");
      setNotice("Destinatário salvo.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar o destinatário."); }
    finally { setBusy(""); }
  }

  async function sendTest(channel: "email" | "whatsapp") {
    if (!recipientForm) return;
    setBusy(`test-${channel}`); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/notifications/test", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ recipientId: recipientForm.user_id, channel }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "O teste não foi enviado.");
      setNotice(`Teste de ${channel === "email" ? "e-mail" : "WhatsApp"} enviado ao membro selecionado.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "O teste não foi enviado."); }
    finally { setBusy(""); }
  }

  function toggleRecipientList(field: "event_types" | "channels", value: string) {
    if (!recipientForm) return;
    const current = recipientForm[field];
    updateRecipient(field, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }

  if (loading) return <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><p className="text-sm text-slate-600">Carregando configurações…</p></section>;

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 md:py-12 lg:px-8">
      <div className="flex flex-col gap-3 border-b border-paper-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div><SectionTitle title="Configurações de Notificações" subtitle="Gerencie eventos, canais, destinatários e horários de silêncio." /></div>
        <Link href="/notificacoes" className="text-sm font-semibold text-leaf-800 underline-offset-4 hover:underline">Voltar à Central</Link>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-xl border border-moss-200 bg-moss-50 px-4 py-3 text-sm text-moss-800">{notice}</p>}

      <section aria-labelledby="integration-status" className="border-b border-paper-200 py-6">
        <h2 id="integration-status" className="text-lg font-bold text-moss-800">Estado das integrações</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Credenciais e remetentes ficam nas variáveis de ambiente do deploy. Um envio de teste bem-sucedido é exigido antes de ativar um canal em eventos.</p>
        <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {(["email", "whatsapp"] as const).map((channel) => {
            const provider = providers?.[channel];
            const last = channel === "email" ? lastEmail : lastWhatsApp;
            const label = channel === "email" ? "E-mail" : "WhatsApp";
            return <div key={channel} className="border-t border-paper-200 pt-3">
              <dt className="text-sm font-bold text-moss-800">{label}</dt>
              <dd className="mt-1 text-sm text-slate-700">{!provider?.configured ? "Aguardando credenciais" : provider.enabled ? "Configurado e habilitado no ambiente" : "Configurado, envio desligado no ambiente"}</dd>
              <dd className="mt-1 text-xs text-slate-600">Último teste: {provider?.lastTest ? `${provider.lastTest.success ? "aprovado" : "falhou"} · ${formatDate(provider.lastTest.createdAt)}` : "ainda não realizado"}</dd>
              <dd className="mt-1 text-xs text-slate-600">Última tentativa: {formatDate(last?.last_attempt_at ?? last?.created_at)} · Falhas: {history?.deliveries.filter((item) => item.channel === channel && ["failed", "blocked", "unknown"].includes(item.status)).length ?? 0}</dd>
            </div>;
          })}
          <div className="border-t border-paper-200 pt-3"><dt className="text-sm font-bold text-moss-800">Fila</dt><dd className="mt-1 text-sm text-slate-700">{history?.queued ?? 0} eventos aguardando processamento</dd></div>
          <div className="border-t border-paper-200 pt-3"><dt className="text-sm font-bold text-moss-800">E-mail entregue</dt><dd className="mt-1 text-sm text-slate-700">{history?.deliveries.filter((item) => item.channel === "email" && item.status === "delivered").length ?? 0} registros no histórico carregado</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-5 text-slate-600">Os registros de monitoramento exibidos nesta página são uma janela recente do histórico. SPF, DKIM, DMARC e modelos aprovados são conferidos no provedor.</p>
      </section>

      <section aria-labelledby="event-settings" className="border-b border-paper-200 py-6">
        <h2 id="event-settings" className="text-lg font-bold text-moss-800">Preferências por evento</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead><tr className="border-b border-paper-300 text-xs uppercase tracking-wide text-slate-600"><th className="py-3 pr-4">Evento</th><th className="px-3 py-3">Plataforma</th><th className="px-3 py-3">E-mail</th><th className="px-3 py-3">WhatsApp</th><th className="px-3 py-3">Intervalos (h)</th><th className="px-3 py-3">Máx.</th><th className="px-3 py-3"></th></tr></thead>
            <tbody>{settings.map((setting) => {
              const emailReady = Boolean(providers && providers.email.enabled && providers.email.configured && providers.email.lastTest?.success);
              const whatsappReady = Boolean(providers && providers.whatsapp.enabled && providers.whatsapp.configured && providers.whatsapp.lastTest?.success);
              const eventLabel = EVENTS.find(([event]) => event === setting.event_type)?.[1] ?? setting.event_type;
              return <tr key={setting.event_type} className="border-b border-paper-100 align-middle">
                <th scope="row" className="py-3 pr-4 font-semibold text-slate-800">{eventLabel}</th>
                <td className="px-3 py-3"><label className="inline-flex items-center gap-2"><input type="checkbox" checked={setting.enabled} disabled={busy === setting.event_type} onChange={(event) => void patchSetting(setting.event_type, { enabled: event.target.checked })} className="h-4 w-4 accent-moss-700" /><span className="sr-only">Ativar {eventLabel} na plataforma</span><span className="text-xs">Ativo</span></label></td>
                <td className="px-3 py-3"><input type="checkbox" aria-label={`Enviar ${eventLabel} por e-mail`} checked={setting.email_enabled} disabled={busy === setting.event_type || (!emailReady && !setting.email_enabled)} onChange={(event) => void patchSetting(setting.event_type, { email_enabled: event.target.checked })} className="h-4 w-4 accent-moss-700" /></td>
                <td className="px-3 py-3"><input type="checkbox" aria-label={`Enviar ${eventLabel} por WhatsApp`} checked={setting.whatsapp_enabled} disabled={busy === setting.event_type || (!whatsappReady && !setting.whatsapp_enabled)} onChange={(event) => void patchSetting(setting.event_type, { whatsapp_enabled: event.target.checked })} className="h-4 w-4 accent-moss-700" /></td>
                <td className="px-3 py-3"><input value={reminderDrafts[setting.event_type] ?? ""} onChange={(event) => setReminderDrafts((current) => ({ ...current, [setting.event_type]: event.target.value }))} aria-label={`Intervalos de lembrete para ${eventLabel}, em horas`} placeholder="sem lembretes" className="w-32 rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-sm" /></td>
                <td className="px-3 py-3"><input type="number" min="0" max="10" value={maxReminderDrafts[setting.event_type] ?? "0"} onChange={(event) => setMaxReminderDrafts((current) => ({ ...current, [setting.event_type]: event.target.value }))} aria-label={`Máximo de lembretes para ${eventLabel}`} className="w-16 rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-sm" /></td>
                <td className="px-3 py-3"><button type="button" onClick={() => void saveReminders(setting.event_type)} disabled={busy === setting.event_type} className="rounded-full border border-paper-300 px-3 py-1.5 text-xs font-semibold text-moss-800 hover:bg-paper-50 disabled:opacity-50">Salvar lembretes</button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-600">Padrão inicial: 1 h sem atendimento, 24/48 h em atraso e 24/1 h antes de agendamentos confirmados. Intervalos e quantidade máxima podem ser ajustados por evento. O agendador do Supabase precisa estar habilitado conforme o manual técnico.</p>
      </section>

      <section aria-labelledby="recipients-title" className="py-6">
        <h2 id="recipients-title" className="text-lg font-bold text-moss-800">Destinatários da equipe</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">A Central da plataforma é criada para todos os administradores e especialistas ativos. Esta lista controla os canais externos, os eventos recebidos e os horários de silêncio.</p>
        <label className="mt-4 block max-w-xl text-sm font-semibold text-slate-700">Membro da equipe
          <select value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)} className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 font-normal text-slate-800"><option value="">Selecione uma pessoa</option>{recipients.map((recipient) => <option key={recipient.user_id} value={recipient.user_id}>{recipient.display_name || "Sem nome"} · {recipient.role === "admin" ? "Administrador" : "Especialista"}</option>)}</select>
        </label>
        {recipientForm && <form className="mt-5 max-w-4xl" onSubmit={saveRecipient}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-700">Nome para notificações<input value={recipientForm.display_name ?? ""} onChange={(event) => updateRecipient("display_name", event.target.value)} maxLength={120} className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 font-normal" /></label>
            <label className="text-sm font-semibold text-slate-700">E-mail<input type="email" value={recipientForm.email ?? ""} onChange={(event) => updateRecipient("email", event.target.value)} className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 font-normal" /></label>
            <label className="text-sm font-semibold text-slate-700">WhatsApp com DDI<input type="tel" value={recipientForm.whatsapp ?? ""} onChange={(event) => updateRecipient("whatsapp", event.target.value)} placeholder="+55 11 99999-9999" className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 font-normal" /></label>
            <div className="flex items-end gap-5 pb-2 text-sm text-slate-700"><label className="flex items-center gap-2"><input type="checkbox" checked={recipientForm.active} onChange={(event) => updateRecipient("active", event.target.checked)} className="h-4 w-4 accent-moss-700" />Ativo</label><label className="flex items-center gap-2"><input type="checkbox" checked={recipientForm.channels.includes("email")} disabled={!providers?.email.enabled || !providers.email.configured || providers.email.lastTest?.success !== true} onChange={() => toggleRecipientList("channels", "email")} className="h-4 w-4 accent-moss-700" />E-mail</label><label className="flex items-center gap-2"><input type="checkbox" checked={recipientForm.channels.includes("whatsapp")} disabled={!providers?.whatsapp.enabled || !providers.whatsapp.configured || providers.whatsapp.lastTest?.success !== true} onChange={() => toggleRecipientList("channels", "whatsapp")} className="h-4 w-4 accent-moss-700" />WhatsApp</label></div>
            <label className="text-sm font-semibold text-slate-700">Silêncio a partir de<input type="time" value={recipientForm.quiet_start ?? ""} onChange={(event) => updateRecipient("quiet_start", event.target.value || null)} className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 font-normal" /></label>
            <label className="text-sm font-semibold text-slate-700">Silêncio até<input type="time" value={recipientForm.quiet_end ?? ""} onChange={(event) => updateRecipient("quiet_end", event.target.value || null)} className="mt-1 w-full rounded-xl border border-paper-300 bg-white px-3 py-2.5 font-normal" /></label>
          </div>
          <fieldset className="mt-5"><legend className="text-sm font-semibold text-slate-700">Eventos recebidos</legend><div className="mt-2 grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">{EVENTS.map(([event, label]) => <label key={event} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={recipientForm.event_types.includes(event)} onChange={() => toggleRecipientList("event_types", event)} className="h-4 w-4 accent-moss-700" />{label}</label>)}</div></fieldset>
          <div className="mt-5 flex flex-wrap items-center gap-3"><button type="submit" disabled={busy === "recipient"} className="rounded-full bg-moss-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-moss-800 disabled:opacity-50">{busy === "recipient" ? "Salvando…" : "Salvar destinatário"}</button><button type="button" disabled={!providers?.email.configured || !recipientForm.email || busy !== ""} onClick={() => void sendTest("email")} className="rounded-full border border-paper-300 bg-white px-4 py-2.5 text-sm font-semibold text-moss-800 hover:bg-paper-50 disabled:cursor-not-allowed disabled:text-slate-400">{busy === "test-email" ? "Enviando teste…" : "Testar e-mail"}</button><button type="button" disabled={!providers?.whatsapp.configured || !recipientForm.whatsapp || busy !== ""} onClick={() => void sendTest("whatsapp")} className="rounded-full border border-paper-300 bg-white px-4 py-2.5 text-sm font-semibold text-moss-800 hover:bg-paper-50 disabled:cursor-not-allowed disabled:text-slate-400">{busy === "test-whatsapp" ? "Enviando teste…" : "Testar WhatsApp"}</button></div>
          <p className="mt-3 max-w-3xl text-xs leading-5 text-slate-600">O teste envia uma mensagem real somente ao membro selecionado. Confira o endereço e o número antes de usar. Os demais clientes não recebem mensagens de teste.</p>
        </form>}
      </section>
    </section>
  );
}
