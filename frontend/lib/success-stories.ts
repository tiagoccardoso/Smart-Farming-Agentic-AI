/** Casos de sucesso: tipos e validação usados pela tela e pelo servidor. */

export type SuccessStoryStatus = "pending" | "approved" | "rejected" | "withdrawn";

/** Campos exibidos no site. Sem identificador do autor nem dados de moderação. */
export type PublicSuccessStory = {
  id: string;
  display_name: string;
  city: string | null;
  state: string | null;
  crop: string;
  title: string;
  /** Nulo quando o relato é só em áudio. */
  body: string | null;
  reviewed_at: string | null;
  /** URLs assinadas e temporárias. */
  photo_urls: string[];
  audio_url: string | null;
};

export type OwnSuccessStory = PublicSuccessStory & {
  status: SuccessStoryStatus;
  rejection_reason: string | null;
  created_at: string;
};

export type SuccessStoryInput = {
  display_name: string;
  city: string | null;
  state: string | null;
  crop: string;
  title: string;
  body: string | null;
};

export const STORY_MAX_AUDIO_SECONDS = 120;

export const STORY_LIMITS = {
  display_name: { min: 2, max: 80 },
  city: { min: 0, max: 80 },
  crop: { min: 2, max: 80 },
  title: { min: 5, max: 120 },
  body: { min: 40, max: 2000 },
} as const;

export const STORY_STATUS_LABELS: Record<SuccessStoryStatus, string> = {
  pending: "Aguardando aprovação",
  approved: "Publicado",
  rejected: "Não publicado",
  withdrawn: "Retirado por você",
};

/** Mudou o texto de autorização? Atualize a versão. */
export const STORY_CONSENT_VERSION = "2026-12-25";
export const STORY_CONSENT_TEXT =
  "Autorizo o PlantaSa a publicar no site este relato, incluindo as fotos e o áudio com a minha voz que eu enviar, com o nome, a cidade/UF e a cultura informados. Posso retirá-lo nesta página enquanto minha conta estiver ativa, ou pedir a retirada pelos canais de contato do site.";

export const STORY_DISCLAIMER =
  "Os relatos são experiências pessoais de clientes. Não garantem resultado e não substituem parecer técnico.";

const FIELD_NAMES = { display_name: "nome de exibição", city: "cidade", crop: "cultura", title: "título", body: "relato" } as const;

export class SuccessStoryError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "SuccessStoryError";
  }
}

/** Devolve só os campos permitidos; qualquer outro (status, user_id) é ignorado. */
export function parseStoryInput(payload: unknown, { hasAudio = false } = {}): SuccessStoryInput {
  const data = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const read = (key: keyof typeof STORY_LIMITS) => {
    const value = typeof data[key] === "string" ? (data[key] as string).replace(/\r\n/g, "\n").trim() : "";
    // Controles e marcas de direção quebram o banco ou invertem o texto exibido.
    const forbidden = key === "body" ? /[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/ : /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;
    if (forbidden.test(value)) {
      throw new SuccessStoryError(`O campo ${FIELD_NAMES[key]} tem caracteres não permitidos.`);
    }
    const { min, max } = STORY_LIMITS[key];
    // Mesma contagem do Postgres (caracteres, não unidades UTF-16).
    const length = Array.from(value).length;
    if (length < min || length > max) {
      throw new SuccessStoryError(`O campo ${FIELD_NAMES[key]} precisa ter de ${min} a ${max} caracteres.`);
    }
    return value;
  };

  if (data.consent !== true) {
    throw new SuccessStoryError("Autorize a publicação para enviar o relato.");
  }

  const state = typeof data.state === "string" ? data.state.trim().toUpperCase() : "";
  if (state && !/^[A-Z]{2}$/.test(state)) {
    throw new SuccessStoryError("Informe a UF com duas letras.");
  }

  return {
    display_name: read("display_name"),
    city: read("city") || null,
    state: state || null,
    crop: read("crop"),
    title: read("title"),
    body: hasAudio && (typeof data.body !== "string" || !data.body.trim()) ? null : read("body"),
  };
}
