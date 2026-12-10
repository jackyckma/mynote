import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { NoteStore } from "../src/store.ts";

function setup() {
  const store = NoteStore.open(":memory:", { seed: false });
  return { store, app: createApp(store, { token: null }) };
}

async function call(
  application: ReturnType<typeof createApp>,
  method: string,
  url: string,
  body?: unknown,
) {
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

test("GET /api/notes filters by kind; invalid kind returns 400", async () => {
  const { app: application, store } = setup();
  const article = (await call(application, "POST", "/api/notes", {
    title: "一篇文章",
    body: "",
    kind: "article",
  })).body;
  assert.equal(article.kind, "article");

  const task = (await call(application, "POST", "/api/notes", {
    title: "一項待辦",
    body: "",
    kind: "task",
    dueOn: "2026-12-31",
    status: "open",
    priority: "high",
  })).body;
  assert.equal(task.kind, "task");

  const tasksOnly = await call(application, "GET", "/api/notes?kind=task");
  assert.equal(tasksOnly.status, 200);
  assert.equal(tasksOnly.body.length, 1);
  assert.equal(tasksOnly.body[0].id, task.id);

  const patched = await call(application, "PATCH", `/api/notes/${task.id}`, {
    kind: "knowledge",
    topic: "筆記類型",
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.kind, "knowledge");

  const tasksAfter = await call(application, "GET", "/api/notes?kind=task");
  assert.equal(tasksAfter.body.length, 0);

  const badKind = await call(application, "GET", "/api/notes?kind=blog");
  assert.equal(badKind.status, 400);

  store.close();
});