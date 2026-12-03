import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";
import { readStoredZip, serializeNoteFile } from "@mynote/core";
import { createApp } from "../src/app.ts";
import { NoteStore } from "../src/store.ts";

function app(options?: { token?: string }) {
  const store = NoteStore.open(":memory:", { seed: false });
  return { store, app: createApp(store, { token: options?.token ?? null }) };
}

async function call(application: ReturnType<typeof createApp>, method: string, url: string, body?: unknown, token?: string) {
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  if (token) headers.set("authorization", `Bearer ${token}`);
  const response = await application.request(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed = text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
  return { status: response.status, body: parsed, bytes: Uint8Array.from(Buffer.from(text)), raw: text };
}

test("notes, tags, wikilinks, kanban column, and export round-trip", async () => {
  const { app: application, store } = app();
  const second = await call(application, "POST", "/api/notes", { title: "第二張", body: "索引", paper: "sage" });
  assert.equal(second.status, 201);

  const created = await call(application, "POST", "/api/notes", {
    title: "歡迎",
    body: "連到 [[第二張]]\n\n- [ ] 寫完",
    tags: ["入門"],
    columnKey: "now",
    paper: "blush",
  });
  assert.equal(created.status, 201);
  const note = created.body;
  assert.equal(note.links.some((link: { kind: string; otherTitle: string }) => link.kind === "wikilink" && link.otherTitle === "第二張"), true);
  assert.deepEqual(note.tags, ["入門"]);

  const moved = await call(application, "PATCH", `/api/notes/${note.id}`, {
    columnKey: "done",
    expectedUpdatedAt: note.updatedAt,
  });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.columnKey, "done");

  const stale = await call(application, "PATCH", `/api/notes/${note.id}`, {
    title: "舊的",
    expectedUpdatedAt: note.updatedAt,
  });
  assert.equal(stale.status, 409);

  const board = await call(application, "GET", "/api/board");
  assert.equal(board.body.done.length, 1);
  assert.equal(board.body.inbox.length, 1);

  const found = await call(application, "GET", "/api/notes?q=" + encodeURIComponent("寫完"));
  assert.equal(found.body.length, 1);

  const exported = await call(application, "GET", "/api/export");
  const fresh = NoteStore.open(":memory:", { seed: false });
  const imported = fresh.importTexts(exported.body.files.map((file: { content: string }) => file.content));
  assert.equal(imported.ids.length, 2);
  assert.equal(fresh.get(note.id).title, "歡迎");
  fresh.close();

  const zip = await application.request("/api/export.zip");
  const files = readStoredZip(new Uint8Array(await zip.arrayBuffer()));
  assert.equal(files.length, 2);
  assert.match(files.map((file) => file.text).join("\n"), /歡迎/);
  store.close();
});

test("manual links and tag removal", async () => {
  const { app: application, store } = app();
  const a = (await call(application, "POST", "/api/notes", { title: "甲", body: "" })).body;
  const b = (await call(application, "POST", "/api/notes", { title: "乙", body: "" })).body;
  const linked = await call(application, "POST", `/api/notes/${a.id}/links`, { toId: b.id, kind: "references" });
  assert.equal(linked.body.links[0].kind, "references");
  const back = await call(application, "GET", `/api/notes/${b.id}`);
  assert.equal(back.body.backlinks[0].otherTitle, "甲");
  await call(application, "POST", `/api/notes/${a.id}/tags`, { name: "紅" });
  const untagged = await call(application, "DELETE", `/api/notes/${a.id}/tags/${encodeURIComponent("紅")}`);
  assert.deepEqual(untagged.body.tags, []);
  store.close();
});

test("token is required only when configured", async () => {
  const { app: application, store } = app({ token: "secret" });
  const denied = await call(application, "GET", "/api/health");
  assert.equal(denied.status, 401);
  const allowed = await call(application, "GET", "/api/health", undefined, "secret");
  assert.equal(allowed.body.ok, true);
  store.close();
});

test("agent command edits the exported markdown and writes it back", async () => {
  const { app: application, store } = app();
  const note = (await call(application, "POST", "/api/notes", { title: "代理", body: "原文" })).body;
  await call(application, "PUT", "/api/settings", {
    agentCommand: "node -e \"const fs=require('node:fs'); const p=process.env.MYNOTE_FILE; fs.writeFileSync(p, fs.readFileSync(p,'utf8').replace('原文','改過'))\"",
  });
  const edited = await call(application, "POST", "/api/agent/edit", { id: note.id });
  assert.equal(edited.status, 200);
  assert.match(edited.body.body, /改過/);
  const missing = await call(application, "POST", "/api/agent/edit", { id: "missing-id" });
  assert.equal(missing.status, 404);
  store.close();
});

test("manual links are kept when the target note is imported later in the same batch", () => {
  const store = NoteStore.open(":memory:", { seed: false });
  const source = "11111111-1111-4111-8111-111111111111";
  const target = "22222222-2222-4222-8222-222222222222";
  const imported = store.importTexts([
    serializeNoteFile({ id: source, title: "甲", body: "先到", tags: [], links: [{ to: target, kind: "related" }] }),
    serializeNoteFile({ id: target, title: "乙", body: "後到", tags: [], links: [] }),
  ]);
  assert.deepEqual(imported.warnings, []);
  assert.equal(store.get(source).links.some((link) => link.toId === target && link.kind === "related"), true);
  store.close();
});

test("desktop webview origins receive CORS headers and other origins do not", async () => {
  const { app: application, store } = app({ token: "secret" });
  const preflight = await application.request("/api/notes", {
    method: "OPTIONS",
    headers: {
      Origin: "http://tauri.localhost",
      "Access-Control-Request-Method": "PATCH",
      "Access-Control-Request-Headers": "content-type,authorization",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://tauri.localhost");
  assert.match(preflight.headers.get("access-control-allow-methods") ?? "", /PATCH/);
  assert.match(preflight.headers.get("access-control-allow-headers") ?? "", /Authorization/i);

  const scheme = await application.request("/api/health", {
    headers: { Origin: "tauri://localhost", Authorization: "Bearer secret" },
  });
  assert.equal(scheme.status, 200);
  assert.equal(scheme.headers.get("access-control-allow-origin"), "tauri://localhost");

  const blocked = await application.request("/api/health", {
    headers: { Origin: "https://evil.example", Authorization: "Bearer secret" },
  });
  assert.equal(blocked.status, 200);
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);

  const sameOrigin = await application.request("/api/health", {
    headers: { Authorization: "Bearer secret" },
  });
  assert.equal(sameOrigin.status, 200);
  assert.equal(sameOrigin.headers.get("access-control-allow-origin"), null);
  store.close();
});

test("agent leaves the exported file and keeps a newer edit", async () => {
  const { app: application, store } = app();
  const note = (await call(application, "POST", "/api/notes", { title: "代理", body: "使用者原文" })).body;
  await call(application, "PUT", "/api/settings", {
    agentCommand: "node -e \"setTimeout(() => process.exit(0), 1200)\"",
  });
  const pending = call(application, "POST", "/api/agent/edit", { id: note.id });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const patched = await call(application, "PATCH", `/api/notes/${note.id}`, {
    body: "使用者新寫的",
    expectedUpdatedAt: note.updatedAt,
  });
  assert.equal(patched.status, 200);
  const result = await pending;
  assert.equal(result.status, 409);
  assert.match(String(result.body.error), /沒有覆蓋/);
  const kept = await call(application, "GET", `/api/notes/${note.id}`);
  assert.match(kept.body.body, /使用者新寫的/);
  const file = String(result.body.error).split("代理結果留在 ")[1];
  assert.equal(existsSync(file), true);
  assert.match(readFileSync(file, "utf8"), /使用者原文/);
  rmSync(path.dirname(file), { recursive: true, force: true });
  store.close();
});

test("cli creates a note and exports markdown files", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "mynote-cli-"));
  const db = path.join(directory, "notes.sqlite");
  const out = path.join(directory, "export");
  const cli = path.resolve("apps/server/src/cli.ts");
  const created = await run([cli, "note", "create", "--title", "命令列", "--body", "來自 CLI"], db);
  assert.equal(created.status, 0);
  const id = JSON.parse(created.stdout).id as string;
  const exported = await run([cli, "export", "--out", out], db);
  assert.equal(exported.status, 0);
  const filenames = JSON.parse(exported.stdout).files as string[];
  const markdown = filenames.map((name) => readFileSync(path.join(out, name), "utf8")).join("\n");
  assert.match(markdown, new RegExp(id));
  assert.match(markdown, /來自 CLI/);
});

test("cli import reads a single markdown path", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "mynote-cli-"));
  const db = path.join(directory, "notes.sqlite");
  const file = path.join(directory, "one.md");
  const id = "44444444-4444-4444-8444-444444444444";
  writeFileSync(file, serializeNoteFile({
    id,
    title: "單檔",
    body: "從檔案來",
    tags: [],
    links: [],
  }));
  const cli = path.resolve("apps/server/src/cli.ts");
  const imported = await run([cli, "import", file], db);
  assert.equal(imported.status, 0, imported.stderr);
  const ids = JSON.parse(imported.stdout).ids as string[];
  assert.equal(ids.includes(id), true);
  const loaded = await run([cli, "note", "get", id], db);
  assert.equal(loaded.status, 0, loaded.stderr);
  assert.match(loaded.stdout, /從檔案來/);
});

function run(args: string[], db: string): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--experimental-strip-types", ...args], {
      env: { ...process.env, MYNOTE_DB: db },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status: status ?? 1, stdout, stderr }));
  });
}
