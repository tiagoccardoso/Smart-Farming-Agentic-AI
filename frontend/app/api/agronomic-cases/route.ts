import { NextRequest, NextResponse } from "next/server";
import {
  pickClientReviewRow,
  redactUnfinishedReview,
} from "../../../lib/agronomic/client-review";
import {
  PLAN_LIMIT_REACHED_MESSAGE,
  PlanFeatureUnavailableError,
  assertPlanFeature,
  getPlanLimitCheck,
} from "../../../lib/billing/check-plan-limits";
import {
  getSafeUploadContentType,
  isAllowedUploadFile,
} from "../../../lib/mobile-image-upload";
import { resolveUserAccess } from "../../../lib/billing/entitlements";
import {
  HumanOpinionUnavailableError,
  findOpinionByIdempotencyKey,
  getHumanOpinionStatus,
  normalizeIdempotencyKey,
  requestHumanOpinionForCase,
  statusCodeFor,
  toPublicHumanOpinionStatus,
} from "../../../lib/billing/human-opinions";
import { supabaseAdminRequest } from "../../../lib/server/supabaseAdmin";
import { SupabaseRestError } from "../../../lib/server/supabase-rest";
import { assertOwnedCasePath, getAttachmentServiceKey, supabaseAttachmentRequest } from "../../../lib/server/case-attachment-writes";

const STORAGE_BUCKET = "agronomic-cases";
// Mesmo limite do navegador (CASE_ATTACHMENT_LIMITS): a Vercel recusa corpos
// acima de 4,5 MB antes de o código rodar, então 10 MB nunca era alcançável.
const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024;
const MAX_FILE_SIZE_LABEL = "4MB";
const ACCEPTED_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];
const ACCEPTED_PHOTO_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
  "heif",
];
const ACCEPTED_SOIL_ANALYSIS_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
];
const ACCEPTED_SOIL_ANALYSIS_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];

type SupabaseConfig = { supabaseUrl: string; anonKey: string };
type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "AUTH_REQUIRED"
  | "PLAN_LIMIT_REACHED"
  | "SERVER_CONFIGURATION_ERROR"
  | "DATABASE_SAVE_FAILED"
  | "DATABASE_PERMISSION_DENIED"
  | "UPLOAD_FAILED"
  | "UNKNOWN_ERROR";

type ErrorResponseBody = {
  error: string;
  code: ApiErrorCode;
  fieldErrors?: Record<string, string>;
};

type SupabaseErrorPayload = {
  message?: string;
  error_description?: string;
  error?: string | { message?: string };
  code?: string;
  details?: string;
  hint?: string;
};

class FriendlyRequestError extends Error {
  status: number;
  code: ApiErrorCode;
  fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status = 400,
    code: ApiErrorCode = "VALIDATION_ERROR",
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "FriendlyRequestError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

class ConfigurationError extends Error {
  status = 500;
  code: ApiErrorCode = "SERVER_CONFIGURATION_ERROR";

  constructor(
    message = "Configuração de Supabase ausente para criação de casos.",
  ) {
    super(message);
    this.name = "ConfigurationError";
  }
}

class SupabaseRequestError extends Error {
  status: number;
  supabaseCode?: string;
  details?: string;
  hint?: string;

  constructor(
    status: number,
    payload: SupabaseErrorPayload | null,
    fallbackMessage: string,
  ) {
    const payloadMessage = getPayloadMessage(payload);
    super(payloadMessage || fallbackMessage);
    this.name = "SupabaseRequestError";
    this.status = status;
    this.supabaseCode = payload?.code;
    this.details = payload?.details;
    this.hint = payload?.hint;
  }
}

function getPayloadMessage(payload: SupabaseErrorPayload | null) {
  if (!payload) return "";
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.error_description === "string")
    return payload.error_description;
  if (typeof payload.error === "string") return payload.error;
  if (typeof payload.error?.message === "string") return payload.error.message;
  return "";
}

function parseJsonSafely(text: string): SupabaseErrorPayload | null {
  if (!text) return null;

  try {
    return JSON.parse(text) as SupabaseErrorPayload;
  } catch {
    return null;
  }
}

function getSupabaseConfig(): SupabaseConfig {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    throw new ConfigurationError();
  }

  return { supabaseUrl: supabaseUrl.replace(/\/$/, ""), anonKey };
}

function isFile(value: FormDataEntryValue | null): value is File {
  return value instanceof File && value.size > 0;
}

function requiredText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(formData: FormData, key: string) {
  const value = requiredText(formData, key);
  return value.length > 0 ? value : null;
}

function optionalNumber(formData: FormData, key: string, label: string) {
  const rawValue = requiredText(formData, key);
  const value = rawValue.replace(",", ".");

  if (!value) {
    return null;
  }

  const numberValue = Number(value);

  if (!Number.isFinite(numberValue) || numberValue <= 0) {
    throw new FriendlyRequestError(
      `${label} deve ser um número maior que zero.`,
      400,
      "VALIDATION_ERROR",
      {
        [key]: `${label} deve ser um número maior que zero.`,
      },
    );
  }

  return numberValue;
}

function sanitizeFileName(fileName: string) {
  const sanitized = fileName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  return sanitized || "arquivo";
}

async function validateUploadFile(
  file: File,
  allowedTypes: string[],
  allowedExtensions: string[],
  label: string,
) {
  if (!(await isAllowedUploadFile(file, allowedTypes, allowedExtensions))) {
    throw new FriendlyRequestError(
      `${label} "${file.name}" não está em um formato aceito.`,
      400,
      "VALIDATION_ERROR",
    );
  }

  if (file.size === 0) {
    throw new FriendlyRequestError(
      `${label} "${file.name}" está vazio. Escolha o arquivo novamente.`,
      400,
      "VALIDATION_ERROR",
    );
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new FriendlyRequestError(
      `${label} "${file.name}" excede o limite de ${MAX_FILE_SIZE_LABEL}.`,
      400,
      "VALIDATION_ERROR",
    );
  }
}

function buildNullableTextFilter(column: string, value: string | null) {
  return value
    ? `${column}=eq.${encodeURIComponent(value)}`
    : `${column}=is.null`;
}

function buildStoredFilePath(
  userId: string,
  caseId: string,
  fileName: string,
  index: number,
) {
  return `${userId}/${caseId}/${Date.now()}-${index}-${crypto.randomUUID()}-${sanitizeFileName(fileName)}`;
}

async function supabaseRequest<T>(
  path: string,
  init: RequestInit,
  token: string,
  config: SupabaseConfig,
) {
  const response = await fetch(`${config.supabaseUrl}${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`,
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...init.headers,
    },
    cache: "no-store",
  });

  const text = await response.text();
  const payload = parseJsonSafely(text);

  if (!response.ok) {
    throw new SupabaseRequestError(
      response.status,
      payload,
      "Erro ao comunicar com o banco de dados.",
    );
  }

  return payload as T;
}

async function uploadToStorage(
  file: File,
  path: string,
  owner: { userId: string; caseId: string },
  config: SupabaseConfig,
) {
  assertOwnedCasePath(path, owner.userId, owner.caseId);
  const serviceKey = getAttachmentServiceKey();
  const response = await fetch(
    `${config.supabaseUrl}/storage/v1/object/${STORAGE_BUCKET}/${path}`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": await getSafeUploadContentType(file),
        "x-upsert": "false",
      },
      body: Buffer.from(await file.arrayBuffer()),
      cache: "no-store",
    },
  );

  const text = await response.text();
  const payload = parseJsonSafely(text);

  if (!response.ok) {
    if (process.env.NODE_ENV !== "production") {
      console.error("Falha no upload de anexo do caso agronômico.", {
        status: response.status,
        code: payload?.code,
        message: getPayloadMessage(payload),
        details: payload?.details,
      });
    }

    if (response.status === 409) {
      throw new FriendlyRequestError(
        `Já existe um arquivo chamado ${file.name} neste caso. Renomeie o arquivo e tente novamente.`,
        409,
        "UPLOAD_FAILED",
      );
    }

    if (response.status === 401) {
      throw new FriendlyRequestError(
        "Sua sessão expirou durante o upload. Faça login novamente e tente enviar o caso.",
        401,
        "AUTH_REQUIRED",
      );
    }

    const storageMessage = [
      getPayloadMessage(payload),
      payload?.details,
      payload?.hint,
    ]
      .filter(Boolean)
      .join(" ");

    if (
      response.status === 413 ||
      /size|too large|file_size/i.test(storageMessage)
    ) {
      throw new FriendlyRequestError(
        `A imagem "${file.name}" está acima do tamanho permitido. Tente tirar outra foto ou escolha uma imagem menor.`,
        400,
        "UPLOAD_FAILED",
      );
    }

    if (
      /mime|content.?type|allowed_mime_types|not allowed/i.test(storageMessage)
    ) {
      throw new FriendlyRequestError(
        `O storage recusou o formato da imagem "${file.name}". Aplique a migration de upload mobile ou envie uma foto em JPG, PNG ou WEBP.`,
        400,
        "UPLOAD_FAILED",
      );
    }

    if (response.status === 403 || payload?.code === "42501") {
      throw new FriendlyRequestError(
        "Não foi possível anexar o arquivo por falta de permissão no storage.",
        403,
        "DATABASE_PERMISSION_DENIED",
      );
    }

    throw new FriendlyRequestError(
      `Não foi possível anexar o arquivo "${file.name}". Tente novamente em instantes.`,
      response.status >= 500 ? 502 : 400,
      "UPLOAD_FAILED",
    );
  }

  return `${config.supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
}

async function getAuthenticatedUser(token: string, config: SupabaseConfig) {
  return supabaseRequest<{ id: string }>(
    "/auth/v1/user",
    { method: "GET", headers: { "Content-Type": "application/json" } },
    token,
    config,
  );
}

function toErrorResponse(error: unknown): {
  body: ErrorResponseBody;
  status: number;
} {
  // Gravações de anexos usam o cliente compartilhado, com outra classe de erro.
  if (error instanceof SupabaseRestError) {
    error = new SupabaseRequestError(
      error.status,
      { code: error.code ?? undefined, details: error.details ?? undefined, message: error.message },
      error.message,
    );
  }

  if (error instanceof FriendlyRequestError) {
    return {
      status: error.status,
      body: {
        error: error.message,
        code: error.code,
        fieldErrors: error.fieldErrors,
      },
    };
  }

  if (error instanceof ConfigurationError) {
    return {
      status: error.status,
      body: {
        error:
          "Serviço de envio de casos indisponível por configuração do servidor. Avise o suporte.",
        code: error.code,
      },
    };
  }

  if (error instanceof SupabaseRequestError) {
    if (error.status === 401) {
      return {
        status: 401,
        body: {
          error: "Sua sessão expirou. Faça login novamente para enviar o caso.",
          code: "AUTH_REQUIRED",
        },
      };
    }

    if (error.status === 403 || error.supabaseCode === "42501") {
      return {
        status: 403,
        body: {
          error:
            "Você não tem permissão para salvar este caso. Verifique sua sessão e as permissões da conta.",
          code: "DATABASE_PERMISSION_DENIED",
        },
      };
    }

    if (error.supabaseCode === "23502") {
      return {
        status: 400,
        body: {
          error: "Há um campo obrigatório ausente no cadastro do caso.",
          code: "VALIDATION_ERROR",
        },
      };
    }

    if (error.supabaseCode === "23503") {
      return {
        status: 400,
        body: {
          error:
            "Não foi possível relacionar o caso ao usuário ou à propriedade informada.",
          code: "VALIDATION_ERROR",
        },
      };
    }

    if (error.supabaseCode === "23514") {
      return {
        status: 400,
        body: {
          error:
            "Algum valor enviado não é aceito pelas regras do banco de dados.",
          code: "VALIDATION_ERROR",
        },
      };
    }

    if (error.supabaseCode === "22P02") {
      return {
        status: 400,
        body: {
          error: "Foi enviado um identificador ou número em formato inválido.",
          code: "VALIDATION_ERROR",
        },
      };
    }

    return {
      status: error.status >= 500 ? 502 : error.status,
      body: {
        error:
          "Falha ao salvar o caso no banco de dados. Tente novamente em instantes.",
        code: "DATABASE_SAVE_FAILED",
      },
    };
  }

  const message =
    error instanceof Error
      ? error.message
      : "Erro desconhecido ao salvar o caso.";

  if (/SUPABASE|NEXT_PUBLIC|SERVICE_ROLE|secret|token|apikey/i.test(message)) {
    return {
      status: 500,
      body: {
        error:
          "Serviço de envio de casos indisponível por configuração do servidor. Avise o suporte.",
        code: "SERVER_CONFIGURATION_ERROR",
      },
    };
  }

  return {
    status: 500,
    body: {
      error:
        "Não foi possível salvar o caso agronômico. Tente novamente em instantes.",
      code: "UNKNOWN_ERROR",
    },
  };
}

/**
 * Descarta (soft delete) o caso criado nesta requisição quando o parecer não
 * pôde ser registrado. Assim um novo envio não deixa registros técnicos
 * duplicados e nenhum parecer é consumido sem caso válido.
 */
async function discardCaseWithoutOpinion(caseId: string, userId: string) {
  try {
    await supabaseAdminRequest(
      `/rest/v1/agronomic_cases?id=eq.${encodeURIComponent(caseId)}&user_id=eq.${encodeURIComponent(userId)}&human_review_requested=eq.false`,
      {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          status: "deleted",
          deleted_at: new Date().toISOString(),
        }),
      },
    );
  } catch (error) {
    logServerError("Não foi possível descartar caso sem parecer", error);
  }
}

async function finalizeHumanOpinionRequest(input: {
  access: Awaited<ReturnType<typeof resolveUserAccess>>;
  caseId: string;
  userId: string;
  idempotencyKey: string | null;
  crop: string;
  symptoms: string;
}) {
  try {
    const result = await requestHumanOpinionForCase({
      access: input.access,
      caseId: input.caseId,
      idempotencyKey: input.idempotencyKey,
      title: `${input.crop} — parecer agronômico`,
      description: input.symptoms,
    });

    const resolvedCaseId = result.opinion.case_id ?? input.caseId;

    // Duas requisições simultâneas com a mesma chave: a segunda recebe o
    // registro da primeira e descarta o caso que acabou de criar.
    if (result.replayed && resolvedCaseId !== input.caseId) {
      await discardCaseWithoutOpinion(input.caseId, input.userId);
    }

    return NextResponse.json({
      caseId: resolvedCaseId,
      opinionId: result.opinion.id,
      replayed: result.replayed,
      message:
        "Caso enviado para parecer agronômico humano. A especialista vai analisar as informações enviadas.",
      humanOpinion: toPublicHumanOpinionStatus(result.status),
    });
  } catch (error) {
    await discardCaseWithoutOpinion(input.caseId, input.userId);

    if (error instanceof HumanOpinionUnavailableError) {
      return NextResponse.json(
        {
          error: error.message,
          code: "HUMAN_OPINION_UNAVAILABLE",
          reason: error.reason,
          humanOpinion: error.opinionStatus
            ? toPublicHumanOpinionStatus(error.opinionStatus)
            : null,
          cta: { label: "Ver planos", href: "/planos" },
        },
        { status: error.status },
      );
    }

    logServerError("Erro ao registrar parecer agronômico do caso", error);
    return NextResponse.json(
      {
        error:
          "Não foi possível registrar a solicitação de parecer. Nenhum parecer foi consumido. Tente novamente em instantes.",
        code: "DATABASE_SAVE_FAILED",
      },
      { status: 502 },
    );
  }
}

function logServerError(context: string, error: unknown) {
  if (process.env.NODE_ENV === "production") {
    console.error(
      context,
      error instanceof Error
        ? { name: error.name, message: error.message }
        : error,
    );
    return;
  }

  console.error(context, error);
}

type ListedCaseRow = {
  id: string;
  user_id: string | null;
  crop: string;
  growth_stage: string | null;
  symptoms: string;
  history: string | null;
  soil_analysis_url: string | null;
  status: string | null;
  risk_level: string | null;
  ai_summary: string | null;
  ai_recommendation: string | null;
  ai_analysis_json?: unknown | null;
  human_review_requested: boolean;
  human_review_status: string | null;
  created_at: string | null;
  updated_at?: string | null;
  farm_id: string | null;
};

type ListedFarm = {
  id: string;
  name: string | null;
  city: string | null;
  state: string | null;
  area_hectares: number | null;
  soil_type: string | null;
};

type ListedHumanReview = {
  id: string;
  case_id: string;
  status: string | null;
  review_text: string | null;
  technical_recommendation: string | null;
  final_observations: string | null;
  reviewed_at: string | null;
  created_at: string | null;
};

type ListedReport = {
  id: string;
  case_id: string;
  report_url: string | null;
  report_type: string | null;
  created_at: string | null;
};

type ListedOneTimeOrder = {
  id: string;
  case_id: string | null;
  service_type: string | null;
  price_cents: number | null;
  payment_status: string | null;
  stripe_checkout_session_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

function buildInFilter(values: string[]) {
  return `in.(${values.map(encodeURIComponent).join(",")})`;
}

export async function GET(request: NextRequest) {
  try {
    const config = getSupabaseConfig();
    const token = request.headers
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return NextResponse.json(
        { error: "Faça login para consultar seus casos agronômicos." },
        { status: 401 },
      );
    }

    const user = await getAuthenticatedUser(token, config);
    const { searchParams } = request.nextUrl;
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get("limit") ?? "50") || 50),
    );
    const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
    const offset = (page - 1) * limit;
    const scope = searchParams.get("scope");
    const statusFilter =
      scope === "human_review"
        ? "&human_review_requested=eq.true"
        : scope === "ai_analyzed"
          ? "&or=(status.eq.ai_analyzed,ai_summary.not.is.null)"
          : "";
    const cases = await supabaseRequest<ListedCaseRow[]>(
      `/rest/v1/agronomic_cases?user_id=eq.${encodeURIComponent(user.id)}&deleted_at=is.null${statusFilter}&select=id,user_id,crop,growth_stage,symptoms,history,soil_analysis_url,status,risk_level,ai_summary,ai_recommendation,ai_analysis_json,human_review_requested,human_review_status,created_at,updated_at,farm_id&order=updated_at.desc&limit=${limit}&offset=${offset}`,
      { method: "GET" },
      token,
      config,
    );

    if (cases.length === 0) {
      const planCheck = await getPlanLimitCheck(user.id, "case_analysis").catch(
        () => null,
      );
      return NextResponse.json({
        cases: [],
        pagination: { page, limit, hasMore: false },
        plan: planCheck
          ? {
              slug:
                planCheck.planSlug === "ia-revisao-humana"
                  ? "premium"
                  : planCheck.planSlug,
              label:
                planCheck.planSlug === "ia-revisao-humana"
                  ? "Premium"
                  : planCheck.planLabel.replace("Plano ", ""),
              remaining: planCheck.remaining,
              subscriptionStatus:
                planCheck.planSlug === "gratuito"
                  ? "Sem assinatura ativa"
                  : "Assinatura ativa",
            }
          : undefined,
      });
    }

    const farmIds = Array.from(
      new Set(
        cases
          .map((caseItem) => caseItem.farm_id)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const caseIds = cases.map((caseItem) => caseItem.id);

    const [farms, humanReviews, reports, orders] = await Promise.all([
      farmIds.length > 0
        ? supabaseRequest<ListedFarm[]>(
            `/rest/v1/farms?id=${buildInFilter(farmIds)}&select=id,name,city,state,area_hectares,soil_type`,
            { method: "GET" },
            token,
            config,
          )
        : Promise.resolve([]),
      supabaseRequest<ListedHumanReview[]>(
        `/rest/v1/human_reviews?case_id=${buildInFilter(caseIds)}&select=id,case_id,status,review_text,technical_recommendation,final_observations,reviewed_at,created_at&order=created_at.desc`,
        { method: "GET" },
        token,
        config,
      ),
      supabaseRequest<ListedReport[]>(
        `/rest/v1/reports?case_id=${buildInFilter(caseIds)}&select=id,case_id,report_url,report_type,created_at&order=created_at.desc`,
        { method: "GET" },
        token,
        config,
      ),
      supabaseRequest<ListedOneTimeOrder[]>(
        `/rest/v1/one_time_orders?user_id=eq.${encodeURIComponent(user.id)}&case_id=${buildInFilter(caseIds)}&service_type=eq.human_case_review&select=id,case_id,service_type,price_cents,payment_status,stripe_checkout_session_id,created_at,updated_at&order=created_at.desc`,
        { method: "GET" },
        token,
        config,
      ).catch(() => []),
    ]);

    const imageRows = await supabaseRequest<Array<{ case_id: string }>>(
      `/rest/v1/case_images?case_id=${buildInFilter(caseIds)}&select=case_id`,
      { method: "GET" },
      token,
      config,
    ).catch(() => []);
    const imageCounts = imageRows.reduce(
      (acc, row) => acc.set(row.case_id, (acc.get(row.case_id) ?? 0) + 1),
      new Map<string, number>(),
    );
    const planCheck = await getPlanLimitCheck(user.id, "case_analysis").catch(
      () => null,
    );

    const farmsById = new Map(farms.map((farm) => [farm.id, farm]));
    const reviewsByCaseId = new Map<string, ListedHumanReview>();
    const reportsByCaseId = new Map<string, ListedReport>();
    const ordersByCaseId = new Map<string, ListedOneTimeOrder>();

    // Parecer do caso: o finalizado mais recente em casos concluídos (mesmo que
    // exista um registro mais novo, ex.: solicitação "pending"); nos demais, o
    // mais recente. Rascunho da especialista não é exibido ao produtor: o texto
    // só é liberado quando o parecer é finalizado (status "completed").
    const reviewRowsByCaseId = new Map<string, ListedHumanReview[]>();
    humanReviews.forEach((review) => {
      reviewRowsByCaseId.set(review.case_id, [
        ...(reviewRowsByCaseId.get(review.case_id) ?? []),
        review,
      ]);
    });
    cases.forEach((caseItem) => {
      const current = pickClientReviewRow(
        reviewRowsByCaseId.get(caseItem.id) ?? [],
        caseItem.human_review_status,
      );
      if (current) reviewsByCaseId.set(caseItem.id, redactUnfinishedReview(current));
    });

    reports.forEach((report) => {
      if (!reportsByCaseId.has(report.case_id)) {
        reportsByCaseId.set(report.case_id, report);
      }
    });

    orders.forEach((order) => {
      if (order.case_id && !ordersByCaseId.has(order.case_id)) {
        ordersByCaseId.set(order.case_id, order);
      }
    });

    return NextResponse.json({
      cases: cases.map((caseItem) => ({
        ...caseItem,
        farm: caseItem.farm_id
          ? (farmsById.get(caseItem.farm_id) ?? null)
          : null,
        latestHumanReview: reviewsByCaseId.get(caseItem.id) ?? null,
        latestReport: reportsByCaseId.get(caseItem.id) ?? null,
        latestOrder: ordersByCaseId.get(caseItem.id) ?? null,
        payment_status: ordersByCaseId.get(caseItem.id)?.payment_status ?? null,
        review_price_cents:
          ordersByCaseId.get(caseItem.id)?.price_cents ?? null,
        images_count: imageCounts.get(caseItem.id) ?? 0,
      })),
      pagination: { page, limit, hasMore: cases.length === limit },
      plan: planCheck
        ? {
            slug:
              planCheck.planSlug === "ia-revisao-humana"
                ? "premium"
                : planCheck.planSlug,
            label:
              planCheck.planSlug === "ia-revisao-humana"
                ? "Premium"
                : planCheck.planLabel.replace("Plano ", ""),
            remaining: planCheck.remaining,
            subscriptionStatus:
              planCheck.planSlug === "gratuito"
                ? "Sem assinatura ativa"
                : "Assinatura ativa",
          }
        : undefined,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível carregar seus casos agronômicos.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const config = getSupabaseConfig();
    const token = request.headers
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return NextResponse.json(
        {
          error: "Faça login para enviar um caso agronômico.",
          code: "AUTH_REQUIRED" satisfies ApiErrorCode,
        },
        { status: 401 },
      );
    }

    const formData = await request.formData();
    const crop = requiredText(formData, "crop");
    const state = requiredText(formData, "state");
    const symptoms = requiredText(formData, "symptoms");
    const fieldErrors: Record<string, string> = {};

    if (!crop) fieldErrors.crop = "Informe a cultura.";
    if (!state) fieldErrors.state = "Informe o estado.";
    if (!symptoms) fieldErrors.symptoms = "Descreva os sintomas observados.";

    if (Object.keys(fieldErrors).length > 0) {
      throw new FriendlyRequestError(
        "Preencha os campos obrigatórios antes de enviar o caso.",
        400,
        "VALIDATION_ERROR",
        fieldErrors,
      );
    }

    const farmName = optionalText(formData, "farmName");
    const city = optionalText(formData, "city");
    const areaHectares = optionalNumber(
      formData,
      "areaHectares",
      "Área em hectares",
    );
    const soilType = optionalText(formData, "soilType");
    const growthStage = optionalText(formData, "growthStage");
    const managementHistory = optionalText(formData, "managementHistory");
    const photoFiles = formData.getAll("photos").filter(isFile);
    const soilAnalysis = formData.get("soilAnalysis");

    await Promise.all(
      photoFiles.map((photo) =>
        validateUploadFile(
          photo,
          ACCEPTED_PHOTO_TYPES,
          ACCEPTED_PHOTO_EXTENSIONS,
          "A imagem",
        ),
      ),
    );

    if (isFile(soilAnalysis)) {
      await validateUploadFile(
        soilAnalysis,
        ACCEPTED_SOIL_ANALYSIS_TYPES,
        ACCEPTED_SOIL_ANALYSIS_EXTENSIONS,
        "A análise de solo",
      );
    }

    const user = await getAuthenticatedUser(token, config);

    if (!user?.id) {
      throw new FriendlyRequestError(
        "Sua sessão não retornou um usuário válido. Faça login novamente e tente enviar o caso.",
        401,
        "AUTH_REQUIRED",
      );
    }

    // /enviar-caso: o envio é uma solicitação de parecer agronômico humano.
    // Direito, limite e saldo são validados AQUI, antes de qualquer gravação
    // ou upload. Nenhum valor de plano/limite enviado pelo navegador é lido.
    const requestsHumanOpinion =
      optionalText(formData, "requestHumanOpinion") === "true";
    let humanOpinionAccess: Awaited<ReturnType<typeof resolveUserAccess>> | null =
      null;
    let idempotencyKey: string | null = null;

    if (requestsHumanOpinion) {
      idempotencyKey = normalizeIdempotencyKey(
        request.headers.get("idempotency-key") ??
          optionalText(formData, "idempotencyKey"),
      );

      if (!idempotencyKey) {
        throw new FriendlyRequestError(
          "Não foi possível validar este envio. Recarregue a página e tente novamente.",
          400,
          "VALIDATION_ERROR",
        );
      }

      humanOpinionAccess = await resolveUserAccess(user.id);

      // Reenvio da mesma tentativa (duplo clique, refresh, retry de rede):
      // devolve o resultado já registrado, sem criar caso nem consumir parecer.
      const previous = await findOpinionByIdempotencyKey(user.id, idempotencyKey);
      if (previous) {
        const status = await getHumanOpinionStatus(humanOpinionAccess);
        return NextResponse.json({
          caseId: previous.case_id,
          opinionId: previous.id,
          replayed: true,
          message: "Este caso já foi enviado para parecer agronômico humano.",
          humanOpinion: toPublicHumanOpinionStatus(status),
        });
      }

      const status = await getHumanOpinionStatus(humanOpinionAccess);
      if (!status.eligible) {
        return NextResponse.json(
          {
            error: status.message,
            code: "HUMAN_OPINION_UNAVAILABLE",
            reason: status.reason,
            humanOpinion: toPublicHumanOpinionStatus(status),
            cta: status.reason === "inactive_profile" ? null : { label: "Ver planos", href: "/planos" },
          },
          { status: statusCodeFor(status) },
        );
      }
    }

    if (photoFiles.length > 0) {
      await assertPlanFeature(user.id, "photo_upload");
    }

    if (isFile(soilAnalysis)) {
      await assertPlanFeature(user.id, "soil_analysis_upload");
    }

    const farmPayload = {
      user_id: user.id,
      name: farmName,
      city,
      state,
      area_hectares: areaHectares,
      soil_type: soilType,
    };
    const farmLookupFilter = [
      `user_id=eq.${encodeURIComponent(user.id)}`,
      buildNullableTextFilter("name", farmName),
      buildNullableTextFilter("city", city),
      `state=eq.${encodeURIComponent(state)}`,
      "select=id",
      "limit=1",
    ].join("&");

    const farms = await supabaseRequest<Array<{ id: string }>>(
      `/rest/v1/farms?${farmLookupFilter}`,
      { method: "GET" },
      token,
      config,
    );

    const farm = farms[0]
      ? (
          await supabaseRequest<Array<{ id: string }>>(
            `/rest/v1/farms?id=eq.${encodeURIComponent(farms[0].id)}&user_id=eq.${encodeURIComponent(user.id)}&select=id`,
            {
              method: "PATCH",
              headers: { Prefer: "return=representation" },
              body: JSON.stringify(farmPayload),
            },
            token,
            config,
          )
        )[0]
      : (
          await supabaseRequest<Array<{ id: string }>>(
            "/rest/v1/farms?select=id",
            {
              method: "POST",
              headers: { Prefer: "return=representation" },
              body: JSON.stringify(farmPayload),
            },
            token,
            config,
          )
        )[0];

    if (!farm?.id) {
      throw new FriendlyRequestError(
        "Não foi possível salvar os dados da propriedade. Verifique sua sessão e tente novamente.",
        502,
        "DATABASE_SAVE_FAILED",
      );
    }

    const createdCase = (
      await supabaseRequest<Array<{ id: string }>>(
        "/rest/v1/agronomic_cases?select=id",
        {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            user_id: user.id,
            farm_id: farm.id,
            crop,
            growth_stage: growthStage,
            symptoms,
            history: managementHistory,
            status: "submitted",
          }),
        },
        token,
        config,
      )
    )[0];

    if (!createdCase?.id) {
      throw new FriendlyRequestError(
        "Não foi possível criar o registro do caso. Verifique as permissões da conta e tente novamente.",
        502,
        "DATABASE_SAVE_FAILED",
      );
    }

    const uploadedImages = [];

    for (const [index, photo] of photoFiles.entries()) {
      const path = buildStoredFilePath(
        user.id,
        createdCase.id,
        photo.name,
        index,
      );
      const imageUrl = await uploadToStorage(photo, path, { userId: user.id, caseId: createdCase.id }, config);
      uploadedImages.push({
        case_id: createdCase.id,
        user_id: user.id,
        image_url: imageUrl,
        image_type: photo.type || "image",
      });
    }

    if (uploadedImages.length > 0) {
      await supabaseAttachmentRequest("/rest/v1/case_images", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(uploadedImages),
      });
    }

    if (isFile(soilAnalysis)) {
      const path = buildStoredFilePath(
        user.id,
        createdCase.id,
        soilAnalysis.name,
        photoFiles.length,
      );
      const soilAnalysisUrl = await uploadToStorage(
        soilAnalysis,
        path,
        { userId: user.id, caseId: createdCase.id },
        config,
      );

      await supabaseRequest(
        `/rest/v1/agronomic_cases?id=eq.${encodeURIComponent(createdCase.id)}&user_id=eq.${encodeURIComponent(user.id)}`,
        {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ soil_analysis_url: soilAnalysisUrl }),
        },
        token,
        config,
      );
    }

    if (requestsHumanOpinion && humanOpinionAccess) {
      return await finalizeHumanOpinionRequest({
        access: humanOpinionAccess,
        caseId: createdCase.id,
        userId: user.id,
        idempotencyKey,
        crop,
        symptoms,
      });
    }

    return NextResponse.json({
      caseId: createdCase.id,
      message: "Caso salvo e enviado com sucesso.",
    });
  } catch (error) {
    if (error instanceof PlanFeatureUnavailableError) {
      return NextResponse.json(
        {
          error: PLAN_LIMIT_REACHED_MESSAGE,
          code: "PLAN_LIMIT_REACHED" satisfies ApiErrorCode,
        },
        { status: error.status },
      );
    }

    logServerError("Erro ao criar caso agronômico", error);
    const { body, status } = toErrorResponse(error);
    return NextResponse.json(body, { status });
  }
}
