import { buildStoredZip, isKind, type NoteKind } from "@mynote/core";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { NoteStore, StoreError, type NotePatch } from "./store.ts";
import { isVaultId, LocalVault, VAULT_DEFINITIONS, type VaultStore } from "./vault.ts";

const DESKTOP_ORIGINS = new Set([
  "http://tauri.localhost",
  "https://tauri.localhost",
  "tauri://localhost",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:1420",
  "http://127.0.0.1:1420",
]);

export function createApp(
  store: NoteStore,
  options: { token?: string | null; vault?: VaultStore } = {},
): Hono {
  const app = new Hono();
  const vault: LocalVault = (options.vault ?? new LocalVault(store)) as LocalVault;
  const token = options.token === undefined ? process.env.MYNOTE_TOKEN : options.token || undefined;

  app.use("/api/*", cors({
    origin: (origin) => (DESKTOP_ORIGINS.has(origin) ? origin : null),
    allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }));

  app.use("/api/*", async (c, next) => {
    if (c.req.method === "OPTIONS") return next();
    if (token && c.req.header("authorization") !== `Bearer ${token}`) {
      return c.json({ error: "unauthorized" }, 401);
    }
    await next();
  });

  app.onError((error, c) => {
    if (error instanceof StoreError) {
      return c.json({ error: error.message }, error.status as 400 | 401 | 404 | 409 | 422 | 500 | 504);
    }
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    console.error(error);
    return c.json({ error: "internal error" }, 500);
  });

  app.get("/api/health", (c) => c.json({ ok: true, notes: store.count() }));

  app.get("/api/vaults", (c) => {
    const active = store.getActiveVault();
    return c.json({
      vaults: VAULT_DEFINITIONS.map((entry) => ({ id: entry.id, label: entry.label })),
      active,
    });
  });

  app.put("/api/vaults/active", async (c) => {
    const body = await jsonBody<{ id?: string }>(c);
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!isVaultId(id)) throw new StoreError(400, "vault id 不正確");
    store.setActiveVault(id);
    return c.json({ active: id });
  });

  const requireLocalVault = () => {
    if (store.getActiveVault() === "orbita") {
      throw new StoreError(503, "Orbita 尚未接上，目前無法透過 API 讀寫筆記。");
    }
  };

  app.get("/api/notes", (c) => {
    requireLocalVault();
    const archived = c.req.query("archived") === "1";
    const kindRaw = c.req.query("kind")?.trim() ?? "";
    if (kindRaw && !isKind(kindRaw)) throw new StoreError(400, "筆記類型不正確");
    return c.json(vault.listNotes({
      q: c.req.query("q"),
      tag: c.req.query("tag"),
      archived,
      kind: kindRaw ? (kindRaw as NoteKind) : undefined,
    }));
  });

  app.post("/api/notes", async (c) => {
    requireLocalVault();
    const body = await jsonBody<NotePatch & { tags?: string[] }>(c);
    return c.json(vault.createNote(body), 201);
  });

  app.get("/api/board", (c) => c.json(store.board()));

  app.get("/api/notes/:id", (c) => {
    requireLocalVault();
    return c.json(vault.getDetail(c.req.param("id")));
  });

  app.patch("/api/notes/:id", async (c) => {
    requireLocalVault();
    const body = await jsonBody<NotePatch>(c);
    return c.json(vault.updateNote(c.req.param("id"), body));
  });

  app.delete("/api/notes/:id", (c) => {
    requireLocalVault();
    vault.remove(c.req.param("id"));
    return c.body(null, 204);
  });

  app.post("/api/notes/:id/tags", async (c) => {
    const body = await jsonBody<{ name?: string }>(c);
    return c.json(store.addTag(c.req.param("id"), body.name ?? ""));
  });

  app.delete("/api/notes/:id/tags/:name", (c) => {
    return c.json(store.removeTag(c.req.param("id"), decodeURIComponent(c.req.param("name"))));
  });

  app.post("/api/notes/:id/links", async (c) => {
    const body = await jsonBody<{ toId?: string; kind?: string }>(c);
    if (!body.toId) throw new StoreError(400, "缺少 toId");
    return c.json(store.addLink(c.req.param("id"), body.toId, body.kind ?? "related"));
  });

  app.delete("/api/links/:id", (c) => {
    store.removeLink(c.req.param("id"));
    return c.body(null, 204);
  });

  app.get("/api/export", (c) => c.json({ files: store.exportAll() }));

  app.get("/api/export.zip", (c) => {
    const files = store.exportAll();
    const zip = buildStoredZip(files.map((file) => ({ name: file.filename, text: file.content })));
    return c.body(Buffer.from(zip), 200, {
      "content-type": "application/zip",
      "content-disposition": "attachment; filename=\"mynote-export.zip\"",
    });
  });

  app.post("/api/import", async (c) => {
    const body = await jsonBody<{ content?: string; files?: { content: string }[] }>(c);
    const texts = body.files?.map((file) => file.content) ?? (body.content ? [body.content] : []);
    if (texts.length === 0) throw new StoreError(400, "沒有可匯入的內容");
    return c.json(store.importTexts(texts));
  });

  app.get("/api/settings", (c) => {
    return c.json({ agentCommand: store.getSetting("agentCommand") ?? "" });
  });

  app.put("/api/settings", async (c) => {
    const body = await jsonBody<{ agentCommand?: string }>(c);
    store.setSetting("agentCommand", body.agentCommand ?? "");
    return c.json({ agentCommand: store.getSetting("agentCommand") ?? "" });
  });

  app.post("/api/agent/edit", async (c) => {
    const body = await jsonBody<{ id?: string }>(c);
    if (!body.id) throw new StoreError(400, "缺少 id");
    const { editWithAgent } = await import("./agent.ts");
    return c.json(await editWithAgent(store, body.id));
  });

  return app;
}

async function jsonBody<T>(c: { req: { json: () => Promise<T> } }): Promise<T> {
  try {
    return await c.req.json();
  } catch {
    throw new StoreError(400, "需要 JSON");
  }
}
