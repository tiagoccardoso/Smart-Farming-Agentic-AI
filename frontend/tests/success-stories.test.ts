import assert from "node:assert/strict";
import test from "node:test";
import { SuccessStoryError, parseStoryInput } from "../lib/success-stories";
import {
  createStory,
  listApprovedStories,
  listOwnStories,
  listStoriesForAdmin,
  moderateStory,
  withdrawStory,
  type StoryRequest,
} from "../lib/server/success-stories";
import { sanitizeStoryAudio, stripJpegMetadata, type StoryMediaStorage } from "../lib/server/success-stories-media";

const ID = "11111111-1111-4111-8111-111111111111";
const client = { id: "cliente-1", role: "client" };
const admin = { id: "admin-1", role: "admin" };
const valid = {
  display_name: "Maria",
  city: "Rio Verde",
  state: "go",
  crop: "Soja",
  title: "Manchas controladas",
  body: "Enviei as fotos, acompanhei o caso e ajustei o manejo da lavoura.",
  consent: true,
};

function fake(result: (path: string, init: RequestInit) => unknown = () => []) {
  const calls: Array<{ path: string; method: string; body: any }> = [];
  const request = (async (path: string, init: RequestInit) => {
    calls.push({ path, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : null });
    return result(path, init);
  }) as StoryRequest;
  return { calls, request };
}

const status = (expected: number) => (error: unknown) => error instanceof SuccessStoryError && error.status === expected;

test("envio ignora status e autor forjados e entra como pendente", async () => {
  const t = fake();
  await createStory(client, { ...valid, status: "approved", user_id: "outro", reviewed_at: "2026-01-01" }, [], t.request);
  const body = t.calls.find((call) => call.method === "POST")!.body;
  assert.equal(body.status, "pending");
  assert.equal(body.user_id, client.id);
  assert.equal(body.state, "GO");
  assert.equal(body.reviewed_at, undefined);
  assert.ok(body.consent_at);
});

test("sem autorização de publicação ou com texto curto o relato é recusado", () => {
  assert.throws(() => parseStoryInput({ ...valid, consent: "true" }), status(400));
  assert.throws(() => parseStoryInput({ ...valid, body: "curto" }), status(400));
  assert.throws(() => parseStoryInput({ ...valid, state: "Goiás" }), status(400));
});

test("só cliente envia, e há limite de pendentes", async () => {
  await assert.rejects(createStory(admin, valid, [], fake().request), status(403));
  const full = fake(() => [{ id: "a" }, { id: "b" }, { id: "c" }]);
  await assert.rejects(createStory(client, valid, [], full.request), status(409));
  assert.ok(full.calls.every((call) => call.method === "GET"));
});

test("a listagem pública pede só aprovados e nenhum dado do autor", async () => {
  const t = fake();
  await listApprovedStories(t.request);
  assert.match(t.calls[0].path, /status=eq\.approved/);
  assert.doesNotMatch(t.calls[0].path, /user_id|reviewed_by|rejection_reason/);
});

test("especialista vê a fila e aprova", async () => {
  const specialist = { id: "especialista-1", role: "specialist" };
  await listStoriesForAdmin(specialist, fake().request);
  const t = fake(() => [{ id: ID }]);
  assert.equal(await moderateStory(specialist, { id: ID, action: "approve" }, t.request), "approved");
  assert.equal(t.calls[0].body.reviewed_by, specialist.id);
});

test("cliente não vê a fila nem modera", async () => {
  for (const actor of [client, { id: "v", role: "" }]) {
    const t = fake();
    await assert.rejects(listStoriesForAdmin(actor, t.request), status(403));
    await assert.rejects(moderateStory(actor, { id: ID, action: "approve" }, t.request), status(403));
    assert.equal(t.calls.length, 0);
  }
});

test("aprovação exige status pendente; decisão que chegou depois recebe conflito", async () => {
  const won = fake(() => [{ id: ID }]);
  assert.equal(await moderateStory(admin, { id: ID, action: "approve" }, won.request), "approved");
  assert.match(won.calls[0].path, /status=eq\.pending/);
  assert.equal(won.calls[0].body.reviewed_by, admin.id);
  await assert.rejects(moderateStory(admin, { id: ID, action: "reject" }, fake().request), status(409));
  await assert.rejects(moderateStory(admin, { id: ID, action: "toString" }, fake().request), status(400));
  await assert.rejects(moderateStory(admin, { id: "1) or (1", action: "approve" }, fake().request), status(400));
});

test("retirada é limitada ao próprio relato", async () => {
  const t = fake();
  await assert.rejects(withdrawStory(client, ID, t.request), status(404));
  assert.match(t.calls[0].path, new RegExp(`user_id=eq\\.${client.id}`));
});

test("caracteres de controle e de direção são recusados", () => {
  assert.throws(() => parseStoryInput({ ...valid, title: "Linha um\nLinha dois" }), status(400));
  assert.throws(() => parseStoryInput({ ...valid, display_name: "Ana\u202Eairam" }), status(400));
  assert.throws(() => parseStoryInput({ ...valid, body: `${valid.body}\u0000` }), status(400));
  assert.ok(parseStoryInput({ ...valid, body: `${valid.body}\nSegunda linha.` }));
});

test("o administrador vê a conta que enviou", async () => {
  const t = fake((path) => {
    if (path.includes("/profiles")) return [{ id: client.id, full_name: "Maria da Silva", created_at: "2026-01-01" }];
    return path.includes("status=eq.pending") ? [{ id: ID, user_id: client.id }] : [];
  });
  const [story] = await listStoriesForAdmin(admin, t.request);
  assert.equal(story.author?.full_name, "Maria da Silva");
});


const audioFile = { kind: "audio" as const, bytes: new Uint8Array(4), mimeType: "audio/webm", originalName: "audio", durationSeconds: 10 };
const stored = (kind: "image" | "audio", path: string) => ({ kind, path, mime_type: "x", size_bytes: 1, original_name: kind, duration_seconds: null });

function fakeStorage(removed = true) {
  const removals: string[][] = [];
  const storage: StoryMediaStorage = {
    upload: async (storyId, media) => media.map((item, index) => stored(item.kind, `relatos/${storyId}/${index}`)),
    sign: async (items) => items.map((item) => `assinada:${item.path}`),
    remove: async (paths) => {
      removals.push(paths);
      return removed;
    },
  };
  return { removals, storage };
}

test("com áudio o texto é opcional; sem áudio continua obrigatório", async () => {
  assert.equal(parseStoryInput({ ...valid, body: "" }, { hasAudio: true }).body, null);
  assert.throws(() => parseStoryInput({ ...valid, body: "curto" }, { hasAudio: true }), status(400));
  assert.throws(() => parseStoryInput({ ...valid, body: "" }), status(400));
  const t = fake();
  await createStory(client, { ...valid, body: "" }, [audioFile], t.request, fakeStorage().storage);
  const body = t.calls.find((call) => call.method === "POST")!.body;
  assert.equal(body.audio.path, `relatos/${body.id}/0`);
  assert.doesNotMatch(body.audio.path, new RegExp(client.id));
});

test("se o banco recusar o relato, os arquivos enviados são apagados", async () => {
  const s = fakeStorage();
  const t = fake((_path, init) => {
    if (init.method === "POST") throw new Error("falhou");
    return [];
  });
  await assert.rejects(createStory(client, valid, [audioFile], t.request, s.storage));
  assert.equal(s.removals.length, 1);
  assert.equal(s.removals[0].length, 1);
});

test("a listagem devolve URLs temporárias e nunca o caminho", async () => {
  const rows = [
    { id: ID, photos: [stored("image", "a"), stored("image", "b")], audio: stored("audio", "c") },
    { id: "2", photos: [], audio: stored("audio", "d") },
  ];
  const [first, second] = await listApprovedStories(fake(() => rows).request, fakeStorage().storage);
  assert.deepEqual(first.photo_urls, ["assinada:a", "assinada:b"]);
  assert.equal(first.audio_url, "assinada:c");
  assert.equal(second.audio_url, "assinada:d");
  assert.equal("photos" in first || "audio" in first, false);
});

test("retirar apaga os arquivos; se a remoção falhar, os caminhos ficam registrados", async () => {
  const rows = () => [{ id: ID, photos: [stored("image", "a")], audio: null }];
  const ok = fake(rows);
  const s = fakeStorage();
  await withdrawStory(client, ID, ok.request, s.storage);
  assert.deepEqual(s.removals, [["a"]]);
  assert.deepEqual(ok.calls[1].body, { photos: [], audio: null });
  const failed = fake(rows);
  await withdrawStory(client, ID, failed.request, fakeStorage(false).storage);
  assert.equal(failed.calls.length, 1);
});

test("a foto perde EXIF, comentário e o que vier depois do fim", () => {
  const segment = (marker: number, data: string) => [0xff, marker, 0, data.length + 2, ...Buffer.from(data)];
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    ...segment(0xe0, "JFIF"), ...segment(0xe1, "Exif-GPS-secreto"), ...segment(0xfe, "comentario-secreto"),
    ...segment(0xda, "scan"), 0x12, 0xff, 0x00, 0x34,
    0xff, 0xd9, ...Buffer.from("sobra-secreta"),
  ]);
  const clean = Buffer.from(stripJpegMetadata(jpeg)).toString("latin1");
  assert.doesNotMatch(clean, /secret/);
  assert.match(clean, /JFIF/);
  assert.ok(clean.endsWith("\u00ff\u00d9"));
  assert.throws(() => stripJpegMetadata(new Uint8Array([1, 2, 3])), status(400));
  assert.throws(() => stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), status(400));
});

test("recusar ou despublicar apaga a mídia; aprovar mantém", async () => {
  const rows = () => [{ id: ID, photos: [stored("image", "a")], audio: stored("audio", "b") }];
  for (const action of ["reject", "unpublish"]) {
    const s = fakeStorage();
    const t = fake(rows);
    await moderateStory(admin, { id: ID, action }, t.request, s.storage);
    assert.deepEqual(s.removals, [["a", "b"]]);
    assert.deepEqual(t.calls[1].body, { photos: [], audio: null });
  }
  const kept = fakeStorage();
  await moderateStory(admin, { id: ID, action: "approve" }, fake(rows).request, kept.storage);
  assert.equal(kept.removals.length, 0);
});

test("falha ao assinar mantém os textos; retirado com arquivo pendente continua na lista do dono", async () => {
  const broken = { ...fakeStorage().storage, sign: async () => { throw new Error("fora do ar"); } };
  const rows = () => [
    { id: "1", status: "withdrawn", photos: [], audio: stored("audio", "a") },
    { id: "2", status: "withdrawn", photos: [], audio: null },
    { id: "3", status: "approved", photos: [{}], audio: null },
  ];
  const list = await listOwnStories(client, fake(rows).request, broken);
  assert.deepEqual(list.map((story) => story.id), ["1", "3"]);
  assert.equal(list[0].audio_url, null);
});

const box = (type: string, ...content: Array<Buffer | string>) => {
  const body = Buffer.concat(content.map((item) => Buffer.from(item as string)));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length + 8);
  return Buffer.concat([size, Buffer.from(type), body]);
};
const handler = (kind: string) => box("hdlr", Buffer.alloc(8), kind, Buffer.alloc(12));

test("áudio com vídeo é recusado e os dados pessoais saem do arquivo", () => {
  const mp4 = (kind: string) => Buffer.concat([box("ftyp", "M4A "), box("moov", box("trak", box("mdia", handler(kind))), box("udta", "+12.3-45.6-secreto")), box("mdat", "som")]);
  const clean = Buffer.from(sanitizeStoryAudio(mp4("soun"), "audio/mp4"));
  assert.equal(clean.length, mp4("soun").length);
  assert.doesNotMatch(clean.toString("latin1"), /secreto|udta/);
  assert.match(clean.toString("latin1"), /som/);
  assert.throws(() => sanitizeStoryAudio(mp4("vide"), "audio/mp4"), status(400));
  assert.throws(() => sanitizeStoryAudio(Buffer.from("....V_VP9...."), "audio/webm"), status(400));
  const mp3 = Buffer.concat([Buffer.from("ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0007secreto", "latin1"), Buffer.from([0xff, 0xfb, 1, 2])]);
  assert.deepEqual([...sanitizeStoryAudio(mp3, "audio/mpeg")], [0xff, 0xfb, 1, 2]);
  const chunk = (type: string, data: string) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    return Buffer.concat([Buffer.from(type), size, Buffer.from(data)]);
  };
  const wav = Buffer.concat([Buffer.from("RIFF0000WAVE"), chunk("fmt ", "formato!"), chunk("LIST", "secreto!"), chunk("data", "som!")]);
  const cleanWav = Buffer.from(sanitizeStoryAudio(wav, "audio/wav")).toString("latin1");
  assert.doesNotMatch(cleanWav, /secreto/);
  assert.match(cleanWav, /formato![\s\S]*som!/);
});
