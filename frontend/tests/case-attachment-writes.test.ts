import { test } from "node:test";
import assert from "node:assert/strict";
import { storagePathBelongsToCase } from "../lib/agronomic/case-attachments";
import { assertOwnedCasePath, supabaseAttachmentRequest } from "../lib/server/case-attachment-writes";

test("anexo só dentro da pasta do usuário e do caso", () => {
  assertOwnedCasePath("u1/c1/photos/a.jpg", "u1", "c1");
  for (const path of ["u2/c1/a.jpg", "u1/c2/a.jpg", "u1/c1", "u1/c1/../../u2/a.jpg", "u1/c1/%2e%2e/a.jpg", "u1/c1//a.jpg", "u1/c1\\a.jpg", "u1/c1/a.jpg?x=1"]) {
    assert.throws(() => assertOwnedCasePath(path, "u1", "c1"), Error, path);
  }
});

test("sem a service role a gravação falha em vez de usar o token do usuário", async () => {
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    await assert.rejects(() => supabaseAttachmentRequest("/rest/v1/case_images", { method: "POST" }), /SERVICE_ROLE_KEY/);
  } finally {
    if (previous !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
});

test("conferência de pasta recusa caminho que sai do caso", () => {
  assert.equal(storagePathBelongsToCase("u1/c1/a.jpg", "u1", "c1"), true);
  assert.equal(storagePathBelongsToCase("u1/c1/../c2/a.jpg", "u1", "c1"), false);
  assert.equal(storagePathBelongsToCase("u2/c1/a.jpg", "u1", "c1"), false);
});
