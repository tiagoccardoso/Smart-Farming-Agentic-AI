/**
 * Fotos e áudio dos casos de sucesso. Bucket privado: só o servidor grava,
 * assina e apaga. O caminho não leva o identificador do autor, porque aparece
 * na URL assinada.
 */

import { SuccessStoryError, STORY_MAX_AUDIO_SECONDS } from "../success-stories";
import type { StoredAttachment } from "../public-requests/config";
import {
  deleteStoredAttachments,
  signAttachments,
  uploadAttachments,
  validateAttachments,
  type ValidatedAttachment,
} from "./public-requests/attachments";

export const STORY_MEDIA_BUCKET = "success-story-media";
/** Uma hora: a página pode ficar aberta antes de alguém apertar o play. */
const SIGNED_URL_SECONDS = 3600;

export type StoryMediaStorage = {
  upload(storyId: string, media: ValidatedAttachment[]): Promise<StoredAttachment[]>;
  /** URLs na mesma ordem dos itens recebidos. */
  sign(items: StoredAttachment[]): Promise<Array<string | null>>;
  remove(paths: string[]): Promise<boolean>;
};

export const storyMediaStorage: StoryMediaStorage = {
  upload: (storyId, media) => uploadAttachments("relatos", storyId, media, STORY_MEDIA_BUCKET),
  sign: async (items) => (await signAttachments(items, SIGNED_URL_SECONDS, STORY_MEDIA_BUCKET)).map((item) => item.url),
  remove: (paths) => deleteStoredAttachments(paths, STORY_MEDIA_BUCKET),
};

/**
 * Remove EXIF (inclui GPS), XMP, IPTC, comentários e qualquer conteúdo depois
 * do fim da imagem. O navegador já recodifica a foto; o servidor não confia.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  const invalid = () => new SuccessStoryError("Uma das fotos está corrompida. Escolha outra imagem.");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw invalid();

  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let position = 2;
  let sawScan = false;

  while (position + 1 < bytes.length) {
    if (bytes[position] !== 0xff) throw invalid();
    const marker = bytes[position + 1];
    if (marker === 0xff) {
      position += 1;
      continue;
    }
    if (marker === 0xd9) {
      if (!sawScan) throw invalid();
      parts.push(bytes.subarray(position, position + 2));
      return new Uint8Array(Buffer.concat(parts));
    }

    const length = (bytes[position + 2] << 8) | bytes[position + 3];
    let end = position + 2 + length;
    if (!(length >= 2) || end > bytes.length) throw invalid();

    const isIccProfile = marker === 0xe2 && Buffer.from(bytes.subarray(position + 4, position + 15)).toString("latin1") === "ICC_PROFILE";
    // APP0 (JFIF) e APP14 (cor Adobe) ficam; os demais APPn e comentários saem.
    const isMetadata = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !isIccProfile);

    if (marker === 0xda) {
      sawScan = true;
      // Dados comprimidos vão até o próximo marcador que não seja FF00 ou RST.
      while (end + 1 < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0x00 && !(bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7))) {
        end += 1;
      }
    }
    if (!isMetadata) parts.push(bytes.subarray(position, end));
    position = end;
  }

  throw invalid();
}

const hasVideo = () => new SuccessStoryError("O arquivo de áudio contém vídeo. Envie apenas áudio.");
const badAudio = () => new SuccessStoryError("O áudio está corrompido ou em um formato não aceito.");

/** Caixas MP4 que podem guardar localização, aparelho e outros dados pessoais. */
const PRIVATE_BOXES = ["udta", "meta", "uuid"];
const CONTAINER_BOXES = ["moov", "trak", "mdia", "moof", "traf", "mvex"];

/** Troca as caixas privadas por "free" do mesmo tamanho, sem mexer nas posições do áudio. */
function cleanMp4Boxes(data: Buffer, start: number, end: number, found: Set<string>, depth = 0) {
  let position = start;
  while (position + 8 <= end) {
    let size = data.readUInt32BE(position);
    let header = 8;
    const type = data.toString("latin1", position + 4, position + 8);
    if (size === 1 && position + 16 <= end) {
      size = Number(data.readBigUInt64BE(position + 8));
      header = 16;
    } else if (size === 0) {
      size = end - position;
    }
    if (size < header || position + size > end) throw badAudio();
    found.add(type);

    if (PRIVATE_BOXES.includes(type)) {
      data.write("free", position + 4, "latin1");
      data.fill(0, position + header, position + size);
    } else if (type === "hdlr" && data.toString("latin1", position + header + 8, position + header + 12) === "vide") {
      throw hasVideo();
    } else if (CONTAINER_BOXES.includes(type) && depth < 6) {
      cleanMp4Boxes(data, position + header, position + size, found, depth + 1);
    }
    position += size;
  }
}

/** Mantém só o formato e o som do WAV; o resto são anotações sobre a gravação. */
function cleanWav(data: Buffer): Uint8Array {
  const chunks: Buffer[] = [];
  let position = 12;
  while (position + 8 <= data.length) {
    const type = data.toString("latin1", position, position + 4);
    const size = data.readUInt32LE(position + 4);
    const end = position + 8 + size + (size % 2);
    if (type === "fmt " || type === "data") chunks.push(data.subarray(position, end));
    position = end;
  }
  if (chunks.length < 2) throw badAudio();
  const body = Buffer.concat(chunks);
  const header = Buffer.from("RIFF\0\0\0\0WAVE", "latin1");
  header.writeUInt32LE(body.length + 4, 4);
  return new Uint8Array(Buffer.concat([header, body]));
}

/**
 * Recusa contêiner com vídeo e apaga os dados pessoais de MP4, MP3 e WAV. Os
 * metadados de arquivos WebM e OGG anexados não são removidos.
 */
export function sanitizeStoryAudio(bytes: Uint8Array, mimeType: string): Uint8Array {
  const data = Buffer.from(bytes);

  if (mimeType === "audio/mp4") {
    const found = new Set<string>();
    cleanMp4Boxes(data, 0, data.length, found);
    if (!found.has("moov")) throw badAudio();
  } else if (mimeType === "audio/wav") {
    return cleanWav(data);
  } else if (mimeType === "audio/webm") {
    if (["V_VP8", "V_VP9", "V_AV1", "V_MPEG"].some((codec) => data.includes(codec))) throw hasVideo();
  } else if (mimeType === "audio/ogg") {
    if (data.includes("theora") || data.includes("OVP80")) throw hasVideo();
  } else if (mimeType === "audio/mpeg") {
    let start = 0;
    while (data.length >= start + 10 && data.toString("latin1", start, start + 3) === "ID3") {
      const size = [6, 7, 8, 9].reduce((total, offset) => total * 128 + (data[start + offset] & 0x7f), 0);
      start += 10 + size + (data[start + 5] & 0x10 ? 10 : 0);
    }
    const hasTrailer = data.length >= 128 && data.toString("latin1", data.length - 128, data.length - 125) === "TAG";
    const end = hasTrailer ? data.length - 128 : data.length;
    if (start >= end) throw badAudio();
    return new Uint8Array(data.subarray(start, end));
  }
  return new Uint8Array(data);
}

export async function validateStoryMedia(input: { images: File[]; audios: File[]; audioDurationSeconds?: string | null }) {
  if (Number(input.audioDurationSeconds) > STORY_MAX_AUDIO_SECONDS + 5) {
    throw new SuccessStoryError(`O áudio deve ter no máximo ${STORY_MAX_AUDIO_SECONDS / 60} minutos.`);
  }
  const validated = await validateAttachments(input);
  return validated.map((item, index) => {
    if (item.kind !== "image") return { ...item, bytes: sanitizeStoryAudio(item.bytes, item.mimeType), originalName: "audio" };
    if (item.mimeType !== "image/jpeg") throw new SuccessStoryError("Envie as fotos pelo formulário, que as converte para JPG.");
    return { ...item, bytes: stripJpegMetadata(item.bytes), originalName: `foto-${index + 1}` };
  });
}
