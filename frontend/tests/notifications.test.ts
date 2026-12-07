import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST as processNotifications } from "../app/api/notifications/worker/route";
import { getQuietHoursDeferral, sendNotificationEmail, sendNotificationWhatsApp } from "../lib/server/notification-providers";
import { appBaseUrl, isUuid, normalizeWorkStatus, notificationHref, type NotificationEventRow } from "../lib/server/notifications";
import { verifyMetaSignature, verifyResendSignature } from "../lib/server/notification-webhooks";
import { installFetchMock, setTestEnv } from "./helpers/http-mock";

setTestEnv();

function event(overrides: Partial<NotificationEventRow> = {}): NotificationEventRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    event_type: "new_quote",
    source_type: "opinion",
    source_id: "22222222-2222-4222-8222-222222222222",
    priority: "high",
    title: "Novo orçamento <script>",
    summary: "Solicitação aguarda triagem & revisão.",
    status: "pending",
    created_at: "2026-12-07T12:00:00.000Z",
    ...overrides
  };
}

function withEnv(values: Record<string, string>, callback: () => Promise<void>) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  return callback().finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test("valida UUID e cria deep links para os registros certos", () => {
  assert.equal(isUuid("11111111-1111-4111-8111-111111111111"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(notificationHref(event({ source_type: "request", source_id: "11111111-1111-4111-8111-111111111111" }), "orcamento"), "/admin/orcamentos?requestId=11111111-1111-4111-8111-111111111111");
  assert.equal(notificationHref(event({ event_type: "new_appointment", source_type: "request", source_id: "11111111-1111-4111-8111-111111111111" }), "agendamento"), "/admin/agendamentos?requestId=11111111-1111-4111-8111-111111111111");
  assert.equal(notificationHref(event({ source_type: "case" })), "/painel-doutora?caso=22222222-2222-4222-8222-222222222222");
  assert.equal(notificationHref(event({ source_type: "opinion" })), "/pareceres/22222222-2222-4222-8222-222222222222");
});

test("mapeia status comerciais sem confundir leitura com atendimento", () => {
  assert.equal(normalizeWorkStatus("request", "concluido"), "resolved");
  assert.equal(normalizeWorkStatus("request", "em_contato"), "in_progress");
  assert.equal(normalizeWorkStatus("case", "in_review"), "in_progress");
  assert.equal(normalizeWorkStatus("opinion", "aguardando_informacoes"), "waiting_customer");
  assert.equal(normalizeWorkStatus("opinion", "aberto"), "new");
});

test("aplica horário de silêncio no fuso de São Paulo, inclusive virada do dia", () => {
  const deferred = getQuietHoursDeferral("22:00", "08:00", new Date("2026-12-07T02:00:00.000Z"));
  assert.equal(deferred, "2026-12-07T11:00:00.000Z");
  assert.equal(getQuietHoursDeferral("22:00", "08:00", new Date("2026-12-07T13:30:00.000Z")), null);
});

test("monta e-mail seguro com conteúdo HTML escapado e chave de idempotência", async () => {
  await withEnv({ RESEND_API_KEY: "re_test_notification", NOTIFICATION_EMAIL_FROM: "avisos@example.test", NEXT_PUBLIC_APP_URL: "https://plantasa.test" }, async () => {
    const mock = installFetchMock((call) => call.url === "https://api.resend.com/emails" ? { body: { id: "resend-test-id" } } : undefined);
    try {
      const id = await sendNotificationEmail({ event: event(), recipientName: "Equipe", to: "equipe@example.test", idempotencyKey: "notification:test:email" });
      assert.equal(id, "resend-test-id");
      const call = mock.calls[0];
      assert.equal(call.method, "POST");
      assert.equal((call.body as { to: string[] }).to[0], "equipe@example.test");
      assert.equal(call.headers.get("Idempotency-Key"), "notification:test:email");
      assert.match((call.body as { html: string }).html, /&lt;script&gt;/);
      assert.doesNotMatch((call.body as { html: string }).html, /<script>/);
    } finally { mock.restore(); }
  });
});

test("envia template WhatsApp sem anexos e usa URL autenticada", async () => {
  await withEnv({ WHATSAPP_ACCESS_TOKEN: "fake-token-for-test", WHATSAPP_PHONE_NUMBER_ID: "12345", WHATSAPP_NOTIFICATION_TEMPLATE: "plantasa_alerta", NEXT_PUBLIC_APP_URL: "https://plantasa.test" }, async () => {
    const mock = installFetchMock((call) => call.url.includes("graph.facebook.com/v27.0/12345/messages") ? { body: { messages: [{ id: "wamid.test" }] } } : undefined);
    try {
      const id = await sendNotificationWhatsApp({ event: event(), to: "+5546999999999" });
      assert.equal(id, "wamid.test");
      const payload = mock.calls[0].body as { messaging_product: string; to: string; type: string; template: { name: string; components: Array<{ parameters: Array<{ text: string }> }> } };
      assert.equal(payload.messaging_product, "whatsapp");
      assert.equal(payload.to, "5546999999999");
      assert.equal(payload.type, "template");
      assert.equal(payload.template.name, "plantasa_alerta");
      assert.equal(payload.template.components[0].parameters[2].text, "https://plantasa.test/pareceres/22222222-2222-4222-8222-222222222222");
      assert.equal(mock.calls[0].body && JSON.stringify(mock.calls[0].body).includes("attachments"), false);
    } finally { mock.restore(); }
  });
});

test("valida assinaturas HMAC e rejeita timestamp antigo do Resend", () => {
  const body = "{\"type\":\"email.delivered\"}";
  const secret = "whsec_" + Buffer.from("fake-signing-secret").toString("base64");
  const id = "evt_test";
  const timestamp = "1796644800";
  const signature = createHmac("sha256", Buffer.from("fake-signing-secret")).update(`${id}.${timestamp}.${body}`).digest("base64");
  assert.equal(verifyResendSignature({ rawBody: body, secret, id, timestamp, signature: `v1,${signature}`, now: 1796644800000 }), true);
  assert.equal(verifyResendSignature({ rawBody: body, secret, id, timestamp, signature: `v1,${signature}`, now: 1796645200000 }), false);
  const appSecret = "meta-signing-secret";
  const metaSignature = createHmac("sha256", appSecret).update(body, "utf8").digest("hex");
  assert.equal(verifyMetaSignature(body, `sha256=${metaSignature}`, appSecret), true);
  assert.equal(verifyMetaSignature(body, "sha256=00", appSecret), false);
});

test("worker não cria uma cadeia infinita de eventos quando falha uma notificação de falha", async () => {
  await withEnv({
    CRON_SECRET: "cron-test-secret",
    NOTIFICATIONS_ENABLED: "true",
    NOTIFICATIONS_EMAIL_ENABLED: "true",
    RESEND_API_KEY: "re_test_notification",
    RESEND_WEBHOOK_SECRET: "whsec_test_notification",
    NOTIFICATION_EMAIL_FROM: "avisos@example.test",
    NEXT_PUBLIC_APP_URL: "https://plantasa.test"
  }, async () => {
    const eventId = "33333333-3333-4333-8333-333333333333";
    const deliveryId = "44444444-4444-4444-8444-444444444444";
    const mock = installFetchMock((call) => {
      if (call.url.endsWith("/rest/v1/rpc/enqueue_notification_reminders")) return { body: 0 };
      if (call.url.endsWith("/rest/v1/rpc/claim_notification_events")) return { body: [{ ...event({ id: eventId, event_type: "delivery_failed", source_type: "delivery", source_id: deliveryId, title: "Falha de entrega" }), event_key: "failure:test", attempts: 1 }] };
      if (call.url.includes("/rest/v1/notification_settings?")) return { body: [{ event_type: "delivery_failed", enabled: true, email_enabled: true, whatsapp_enabled: false, max_reminders: 0 }] };
      if (call.url.includes("/rest/v1/notification_recipients?")) return { body: [{ user_id: "55555555-5555-4555-8555-555555555555", display_name: "Admin de teste", email: "admin@example.test", whatsapp: null, active: true, event_types: ["delivery_failed"], channels: ["email"], quiet_start: null, quiet_end: null }] };
      if (call.url.includes("/rest/v1/notification_deliveries?") && call.method === "GET") return { body: [] };
      if (call.url.endsWith("/rest/v1/notification_deliveries?select=id,status,attempts,available_at,idempotency_key,provider_message_id,last_attempt_at") && call.method === "POST") return { status: 201, body: [{ id: deliveryId, status: "processing", attempts: 1, available_at: "2026-12-07T12:00:00.000Z", idempotency_key: "notification:test", provider_message_id: null, last_attempt_at: "2026-12-07T12:00:00.000Z" }] };
      if (call.url.endsWith("https://api.resend.com/emails")) return { status: 400, body: { message: "bad request" } };
      if (call.url.includes("/rest/v1/notification_deliveries?id=eq.")) return { status: 204 };
      if (call.url.includes("/rest/v1/notification_events?id=eq.")) return { status: 204 };
      return undefined;
    });
    try {
      const response = await processNotifications(new NextRequest("https://plantasa.test/api/notifications/worker", { method: "POST", headers: { "x-cron-secret": "cron-test-secret" } }));
      assert.equal(response.status, 200);
      assert.equal(mock.calls.some((call) => call.url.endsWith("/rest/v1/rpc/enqueue_notification_event")), false);
    } finally { mock.restore(); }
  });
});

test("URL base usa somente a configuração pública da aplicação", async () => {
  await withEnv({ NEXT_PUBLIC_APP_URL: "https://plantasa.example/", NEXT_PUBLIC_SITE_URL: "", APP_URL: "" }, async () => {
    assert.equal(appBaseUrl(), "https://plantasa.example");
  });
});
