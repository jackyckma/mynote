import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";
import { readStoredZip } from "@mynote/core";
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
