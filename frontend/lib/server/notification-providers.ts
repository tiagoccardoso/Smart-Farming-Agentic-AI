import { appBaseUrl, notificationHref, type NotificationEventRow } from "./notifications";
import { supabaseAdminRequest } from "./supabaseAdmin";

export class NotificationProviderError extends Error {
  readonly retryable: boolean;
  readonly code: string;

  constructor(code: string, retryable: boolean) {
    super(code);
    this.name = "NotificationProviderError";
    this.code = code;
    this.retryable = retryable;
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

async function internalUrl(event: NotificationEventRow) {
  let source: string | undefined;
  if (event.source_type === "request") {
    const rows = await supabaseAdminRequest<Array<{ source: string }>>(`/rest/v1/specialist_visit_requests?id=eq.${encodeURIComponent(event.source_id)}&select=source&limit=1`, { method: "GET" });
    source = rows[0]?.source;
  }
  return `${appBaseUrl()}${notificationHref(event, source)}`;
}

function plainMessage(event: NotificationEventRow, recipientName: string, url: string) {
  return [
    `Olá, ${recipientName || "equipe PlantaSa"}.`,
    "",
    `PlantaSa | ${event.title}`,
    event.summary,
    "",
    "Acesse a plataforma para consultar o registro e iniciar o atendimento:",
    url,
    "",
    "PlantaSa — Consultoria e Inteligência Agronômica"
  ].join("\n");
}

async function requestWithTimeout(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } catch {
    throw new NotificationProviderError("network_or_timeout", true);
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendNotificationEmail(args: {
  event: NotificationEventRow;
  recipientName: string;
  to: string;
  idempotencyKey: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_EMAIL_FROM;
  if (!apiKey || !from) throw new NotificationProviderError("email_not_configured", false);

  const url = await internalUrl(args.event);
  const text = plainMessage(args.event, args.recipientName, url);
  const response = await requestWithTimeout("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": args.idempotencyKey
    },
    body: JSON.stringify({
      from,
      to: [args.to],
      subject: `PlantaSa | ${args.event.title}`,
      text,
      html: `<div style="background:#fef9f0;padding:28px;font-family:Arial,sans-serif;color:#1f2933"><div style="max-width:600px;margin:auto;background:#fdfcfb;border:1px solid #e7e2d9;border-radius:16px;padding:28px"><p style="margin:0;color:#123f2a;font-size:20px;font-weight:700">PlantaSa</p><h1 style="color:#123f2a;font-size:22px;margin:24px 0 12px">${escapeHtml(args.event.title)}</h1><p style="line-height:1.6">${escapeHtml(args.event.summary)}</p><p style="line-height:1.6">Acesse a plataforma para consultar o registro e iniciar o atendimento.</p><p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#123f2a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:700">Visualizar solicitação</a></p><p style="font-size:12px;color:#475569">PlantaSa — Consultoria e Inteligência Agronômica · plantasa.com.br</p></div></div>`
    })
  });

  if (!response.ok) {
    throw new NotificationProviderError(`resend_http_${response.status}`, response.status === 429 || response.status >= 500);
  }
  const payload = await response.json().catch(() => null) as { id?: string } | null;
  if (!payload?.id) throw new NotificationProviderError("resend_missing_message_id", true);
  return payload.id;
}

export async function sendNotificationWhatsApp(args: {
  event: NotificationEventRow;
  to: string;
}) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const templateName = process.env.WHATSAPP_NOTIFICATION_TEMPLATE;
  const language = process.env.WHATSAPP_NOTIFICATION_TEMPLATE_LANGUAGE || "pt_BR";
  if (!token || !phoneNumberId || !templateName) throw new NotificationProviderError("whatsapp_not_configured", false);
  if (!/^[a-z0-9_]+$/.test(templateName)) throw new NotificationProviderError("whatsapp_template_name_invalid", false);

  const apiVersion = process.env.WHATSAPP_API_VERSION || "v27.0";
  if (!/^v\d+\.\d+$/.test(apiVersion)) throw new NotificationProviderError("whatsapp_api_version_invalid", false);
  const link = await internalUrl(args.event);
  const endpoint = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
  const response = await requestWithTimeout(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: args.to.replace(/\D/g, ""),
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: args.event.title.slice(0, 60) },
            { type: "text", text: args.event.summary.slice(0, 180) },
            { type: "text", text: link.slice(0, 200) }
          ]
        }]
      }
    })
  });

  if (!response.ok) {
    throw new NotificationProviderError(`whatsapp_http_${response.status}`, response.status === 429 || response.status >= 500);
  }
  const payload = await response.json().catch(() => null) as { messages?: Array<{ id?: string }> } | null;
  const id = payload?.messages?.[0]?.id;
  if (!id) throw new NotificationProviderError("whatsapp_missing_message_id", false);
  return id;
}

export function getNotificationProviderAvailability() {
  const globallyEnabled = process.env.NOTIFICATIONS_ENABLED === "true";
  return {
    email: {
      enabled: globallyEnabled && process.env.NOTIFICATIONS_EMAIL_ENABLED === "true",
      configured: Boolean(process.env.RESEND_API_KEY && process.env.NOTIFICATION_EMAIL_FROM && process.env.RESEND_WEBHOOK_SECRET)
    },
    whatsapp: {
      enabled: globallyEnabled && process.env.NOTIFICATIONS_WHATSAPP_ENABLED === "true",
      configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
        && process.env.WHATSAPP_BUSINESS_ACCOUNT_ID && process.env.WHATSAPP_NOTIFICATION_TEMPLATE
        && process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET)
    }
  };
}

export function getQuietHoursDeferral(start: string | null, end: string | null, now = new Date()) {
  if (!start || !end || start === end) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(now);
  const value = Number(parts.find((part) => part.type === "hour")?.value) * 60 + Number(parts.find((part) => part.type === "minute")?.value);
  const [startHour, startMinute] = start.slice(0, 5).split(":").map(Number);
  const [endHour, endMinute] = end.slice(0, 5).split(":").map(Number);
  const startValue = startHour * 60 + startMinute;
  const endValue = endHour * 60 + endMinute;
  const inside = startValue < endValue ? value >= startValue && value < endValue : value >= startValue || value < endValue;
  if (!inside) return null;
  const minutes = (endValue - value + 1440) % 1440 || 1440;
  return new Date(now.getTime() + minutes * 60_000).toISOString();
}
