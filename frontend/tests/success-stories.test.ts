import assert from "node:assert/strict";
import test from "node:test";
import { SuccessStoryError, parseStoryInput } from "../lib/success-stories";
import {
  createStory,
  listApprovedStories,
  listStoriesForAdmin,
  moderateStory,
  withdrawStory,
  type StoryRequest,
} from "../lib/server/success-stories";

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
  await createStory(client, { ...valid, status: "approved", user_id: "outro", reviewed_at: "2026-01-01" }, t.request);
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
  await assert.rejects(createStory(admin, valid, fake().request), status(403));
  const full = fake(() => [{ id: "a" }, { id: "b" }, { id: "c" }]);
  await assert.rejects(createStory(client, valid, full.request), status(409));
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

