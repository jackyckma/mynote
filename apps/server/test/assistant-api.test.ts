import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { NoteStore } from "../src/store.ts";

function app() {
  const store = NoteStore.open(":memory:", { seed: false });
  return { store, app: createApp(store, { token: null }) };
}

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

test("POST /api/assistant/suggest suggests links without mutating the note", async () => {
  const { app: application, store } = app();
  const target = await call(application, "POST", "/api/notes", { title: "目標筆記", body: "內容" });
  assert.equal(target.status, 201);

  const bodyBefore = "提到目標筆記的段落\n";
  const source = await call(application, "POST", "/api/notes", { title: "來源", body: bodyBefore });
  assert.equal(source.status, 201);
  const sourceId = source.body.id as string;

  const suggest = await call(application, "POST", "/api/assistant/suggest", { id: sourceId });
  assert.equal(suggest.status, 200);
  assert.ok((suggest.body.links as string[]).includes("目標筆記"));

  const after = await call(application, "GET", `/api/notes/${sourceId}`);
  assert.equal(after.body.body, bodyBefore);
  assert.equal(after.body.title, "來源");
  assert.deepEqual(after.body.tags, []);
  store.close();
});

test("POST /api/assistant/suggest returns clean without mutating stored body", async () => {
  const { app: application, store } = app();
  const bodyBefore = "前言\nAdvertisement\n後文\n";
  const created = await call(application, "POST", "/api/notes", { title: "網頁剪貼", body: bodyBefore });
  const id = created.body.id as string;

  const suggest = await call(application, "POST", "/api/assistant/suggest", { id });
  assert.equal(suggest.status, 200);
  assert.ok(typeof suggest.body.clean === "string");
  assert.ok(!(suggest.body.clean as string).includes("Advertisement"));

  const after = await call(application, "GET", `/api/notes/${id}`);
  assert.equal(after.body.body, bodyBefore);
  store.close();
});

test("POST /api/assistant/suggest requires id", async () => {
  const { app: application, store } = app();
  const missing = await call(application, "POST", "/api/assistant/suggest", {});
  assert.equal(missing.status, 400);
  store.close();
});