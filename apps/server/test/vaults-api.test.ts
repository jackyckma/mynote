import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { NoteStore } from "../src/store.ts";

async function call(application: ReturnType<typeof createApp>, method: string, url: string, body?: unknown) {
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  const response = await application.request(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed = text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
  return { status: response.status, body: parsed };
}

test("vault list, active selection, and local notes survive orbita switch", async () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const application = createApp(store);

  const initial = await call(application, "GET", "/api/vaults");
  assert.equal(initial.status, 200);
  assert.equal(initial.body.active, "local");
  assert.equal(initial.body.vaults.length, 2);
  assert.ok(initial.body.vaults.some((v: { id: string }) => v.id === "local"));
  assert.ok(initial.body.vaults.some((v: { id: string }) => v.id === "orbita"));

  const created = await call(application, "POST", "/api/notes", { title: "留存測試", body: "內文" });
  assert.equal(created.status, 201);
  const noteId = created.body.id as string;

  const toOrbita = await call(application, "PUT", "/api/vaults/active", { id: "orbita" });
  assert.equal(toOrbita.status, 200);
  assert.equal(toOrbita.body.active, "orbita");

  const whileOrbita = await call(application, "GET", "/api/vaults");
  assert.equal(whileOrbita.body.active, "orbita");

  const blocked = await call(application, "GET", "/api/notes");
  assert.equal(blocked.status, 503);
  assert.match(String(blocked.body.error ?? ""), /Orbita/);
  assert.doesNotMatch(JSON.stringify(blocked.body), /金鑰|ORBITA_API_KEY|Bearer/i);

  const backLocal = await call(application, "PUT", "/api/vaults/active", { id: "local" });
  assert.equal(backLocal.status, 200);

  const list = await call(application, "GET", "/api/notes");
  assert.equal(list.status, 200);
  assert.ok(list.body.some((n: { id: string }) => n.id === noteId));

  const bad = await call(application, "PUT", "/api/vaults/active", { id: "cloud" });
  assert.equal(bad.status, 400);

  store.close();
});