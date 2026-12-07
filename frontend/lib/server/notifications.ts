import { supabaseAdminRequest } from "./supabaseAdmin";

export const NOTIFICATION_EVENT_LABELS: Record<string, string> = {
  new_quote: "Novo orçamento",
  new_appointment: "Novo pedido de agendamento",
  new_technical_opinion: "Novo parecer técnico",
  human_review_requested: "Análise por especialista",
  client_message: "Mensagem do cliente",
  appointment_confirmed: "Agendamento confirmado",
  appointment_cancelled: "Agendamento cancelado",
  appointment_upcoming: "Agendamento próximo",
  request_unattended: "Sem atendimento",
  request_overdue: "Solicitação atrasada",
  delivery_failed: "Falha de entrega"
};

export type NotificationSource = "request" | "case" | "opinion";

export type NotificationEventRow = {
  id: string;
  event_type: string;
  source_type: string;
  source_id: string;
  priority: "normal" | "high" | "administrative";
  title: string;
  summary: string;
  status: string;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  read_at: string | null;
  archived_at: string | null;
  created_at: string;
  event: NotificationEventRow;
};

export type NotificationWorkItem = {
  source_type: NotificationSource;
  source_id: string;
  assigned_to: string | null;
  status: "new" | "in_progress" | "waiting_customer" | "resolved" | "cancelled";
  internal_notes: string;
  assignee_name?: string | null;
};

export type RequestContext = {
  id: string;
  source: string;
  name: string;
  city: string | null;
  state: string | null;
  service_type: string | null;
  request_type: string | null;
  status: string;
  created_at: string;
  preferred_date: string | null;
  preferred_time: string | null;
};

export type CaseContext = {
  id: string;
  user_id: string;
  crop: string | null;
  status: string;
  human_review_status: string;
  created_at: string;
};

export type OpinionContext = {
  id: string;
  title: string;
  status: string;
  created_at: string;
};

export type NotificationItem = {
  id: string;
  title: string;
  summary: string;
  eventType: string;
  category: string;
  priority: NotificationEventRow["priority"];
  sourceType: NotificationSource | "delivery";
  sourceId: string;
  createdAt: string;
  readAt: string | null;
  archivedAt: string | null;
  elapsedMinutes: number;
  customerName: string | null;
  location: string | null;
  service: string | null;
  businessStatus: string | null;
  workItem: NotificationWorkItem | null;
  href: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function inFilter(ids: string[]) {
  return `in.(${ids.filter(isUuid).join(",")})`;
}

export function notificationHref(event: NotificationEventRow, requestSource?: string) {
  const id = encodeURIComponent(event.source_id);
  if (event.source_type === "request") {
    return requestSource === "orcamento" || event.event_type === "new_quote" ? `/admin/orcamentos?requestId=${id}` : `/admin/agendamentos?requestId=${id}`;
  }
  if (event.source_type === "case") return `/painel-doutora?caso=${id}`;
  if (event.source_type === "opinion") return `/pareceres/${id}`;
  return "/notificacoes/historico";
}

function getBusinessStatus(sourceType: string, data: RequestContext | CaseContext | OpinionContext | undefined) {
  if (!data) return null;
  if (sourceType === "request") return (data as RequestContext).status;
  if (sourceType === "case") return (data as CaseContext).human_review_status;
  return (data as OpinionContext).status;
}

export async function loadNotificationItems(userId: string, limit = 100, includeArchived = false): Promise<NotificationItem[]> {
  const archiveFilter = includeArchived ? "" : "&archived_at=is.null";
  const rows = await supabaseAdminRequest<NotificationRow[]>(
    `/rest/v1/notifications?recipient_user_id=eq.${encodeURIComponent(userId)}${archiveFilter}&select=id,read_at,archived_at,created_at,event:notification_events!inner(id,event_type,source_type,source_id,priority,title,summary,status,created_at)&order=created_at.desc&limit=${Math.max(1, Math.min(limit, 200))}`,
    { method: "GET" }
  );

  const requestIds = [...new Set(rows.filter((row) => row.event.source_type === "request").map((row) => row.event.source_id).filter(isUuid))];
  const caseIds = [...new Set(rows.filter((row) => row.event.source_type === "case").map((row) => row.event.source_id).filter(isUuid))];
  const opinionIds = [...new Set(rows.filter((row) => row.event.source_type === "opinion").map((row) => row.event.source_id).filter(isUuid))];
  const allSourceIds = [...new Set([...requestIds, ...caseIds, ...opinionIds])];

  const [requests, cases, opinions, workItems] = await Promise.all([
    requestIds.length
      ? supabaseAdminRequest<RequestContext[]>(`/rest/v1/specialist_visit_requests?id=${inFilter(requestIds)}&select=id,source,name,city,state,service_type,request_type,status,created_at,preferred_date,preferred_time`, { method: "GET" })
      : Promise.resolve([] as RequestContext[]),
    caseIds.length
      ? supabaseAdminRequest<CaseContext[]>(`/rest/v1/agronomic_cases?id=${inFilter(caseIds)}&select=id,user_id,crop,status,human_review_status,created_at`, { method: "GET" })
      : Promise.resolve([] as CaseContext[]),
    opinionIds.length
      ? supabaseAdminRequest<OpinionContext[]>(`/rest/v1/technical_opinions?id=${inFilter(opinionIds)}&select=id,title,status,created_at`, { method: "GET" })
      : Promise.resolve([] as OpinionContext[]),
    allSourceIds.length
      ? supabaseAdminRequest<NotificationWorkItem[]>(`/rest/v1/notification_work_items?source_id=${inFilter(allSourceIds)}&select=source_type,source_id,assigned_to,status,internal_notes`, { method: "GET" })
      : Promise.resolve([] as NotificationWorkItem[])
  ]);

  const requestMap = new Map(requests.map((row) => [row.id, row]));
  const caseMap = new Map(cases.map((row) => [row.id, row]));
  const opinionMap = new Map(opinions.map((row) => [row.id, row]));
  const assignedIds = [...new Set(workItems.map((row) => row.assigned_to).filter(isUuid))];
  const assignedProfiles = assignedIds.length
    ? await supabaseAdminRequest<Array<{ id: string; full_name: string | null }>>(`/rest/v1/profiles?id=${inFilter(assignedIds)}&select=id,full_name`, { method: "GET" })
    : [];
  const nameById = new Map(assignedProfiles.map((profile) => [profile.id, profile.full_name]));
  const workMap = new Map(workItems.map((row) => [`${row.source_type}:${row.source_id}`, { ...row, assignee_name: row.assigned_to ? nameById.get(row.assigned_to) ?? null : null }]));
  const now = Date.now();

  return rows.map((row) => {
    const event = row.event;
    const source = event.source_type === "request"
      ? requestMap.get(event.source_id)
      : event.source_type === "case"
        ? caseMap.get(event.source_id)
        : event.source_type === "opinion"
          ? opinionMap.get(event.source_id)
          : undefined;
    const request = event.source_type === "request" ? requestMap.get(event.source_id) : undefined;
    const sourceCreated = source && "created_at" in source ? source.created_at : event.created_at;
    return {
      id: row.id,
      title: event.title,
      summary: event.summary,
      eventType: event.event_type,
      category: NOTIFICATION_EVENT_LABELS[event.event_type] ?? event.event_type,
      priority: event.priority,
      sourceType: event.source_type as NotificationSource | "delivery",
      sourceId: event.source_id,
      createdAt: row.created_at,
      readAt: row.read_at,
      archivedAt: row.archived_at,
      elapsedMinutes: Math.max(0, Math.floor((now - new Date(sourceCreated).getTime()) / 60000)),
      customerName: request?.name ?? null,
      location: request?.city ? `${request.city}${request.state ? `/${request.state}` : ""}` : null,
      service: request?.service_type ?? request?.request_type ?? null,
      businessStatus: getBusinessStatus(event.source_type, source),
      workItem: workMap.get(`${event.source_type}:${event.source_id}`) ?? null,
      href: notificationHref(event, request?.source)
    } satisfies NotificationItem;
  });
}

export function normalizeWorkStatus(sourceType: string, status: string | null | undefined): NotificationWorkItem["status"] {
  if (sourceType === "request") {
    if (status === "concluido") return "resolved";
    if (status === "cancelado") return "cancelled";
    if (status === "em_contato" || status === "confirmado") return "in_progress";
  } else if (sourceType === "case") {
    if (status === "completed" || status === "reviewed") return "resolved";
    if (status === "rejected" || status === "cancelled") return "cancelled";
    if (status === "in_review") return "in_progress";
  } else if (sourceType === "opinion") {
    if (status === "respondido" || status === "concluido") return "resolved";
    if (status === "cancelado") return "cancelled";
    if (status === "em_analise") return "in_progress";
    if (status === "aguardando_informacoes") return "waiting_customer";
  }
  return "new";
}

export function appBaseUrl() {
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL;
  if (!base) throw new Error("Configure NEXT_PUBLIC_APP_URL para gerar links internos das notificações.");
  return base.replace(/\/$/, "");
}
