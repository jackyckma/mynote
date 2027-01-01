import { buildStoredZip, isKind, type NoteKind } from "@mynote/core";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { OrbitaMcpClient, OrbitaMcpError, ORBITA_LIST_LIMIT } from "./orbita-mcp.ts";
import { NoteStore, StoreError, type NotePatch } from "./store.ts";
import {
  isVaultId,
  LocalVault,
  OrbitaVault,
  VAULT_DEFINITIONS,
  mapOrbitaMcpError,
  vaultListItemToSummary,
  vaultNoteToNoteDetail,
  type VaultPutInput,
} from "./vault.ts";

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
  options: {
    token?: string | null;
    vault?: LocalVault;
    orbitaVault?: OrbitaVault;
  } = {},
): Hono {
  const app = new Hono();
  const localVault: LocalVault = options.vault ?? new LocalVault(store);
  const orbitaVault: OrbitaVault = options.orbitaVault
    ?? new OrbitaVault(new OrbitaMcpClient());
  const token = options.token === undefined ? process.env.MYNOTE_TOKEN : options.token || undefined;

  const isOrbitaActive = () => store.getActiveVault() === "orbita";

  const runOrbita = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof OrbitaMcpError) throw mapOrbitaMcpError(error);
      throw error;
    }
  };

  app.use("/api/*", cors({
    origin: (origin) => (DESKTOP_ORIGINS.has(origin) ? origin : null),
    allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    exposeHeaders: ["X-Orbita-Next-Cursor"],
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
      return c.json({ error: error.message }, error.status as 400 | 401 | 404 | 409 | 422 | 500 | 501 | 502 | 503 | 504);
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

  const orbitaBrowseTypes = new Set(["report", "instruction"]);

  app.get("/api/orbita/notes", async (c) => {
    const type = c.req.query("type")?.trim() ?? "";
    if (!orbitaBrowseTypes.has(type)) {
      throw new StoreError(400, "type 必須是 report 或 instruction");
    }
    const cursor = c.req.query("cursor")?.trim() ?? "";
    const listQuery: { type: string; include_frontmatter: boolean; limit: number; cursor?: string } = {
      type,
      include_frontmatter: true,
      limit: ORBITA_LIST_LIMIT,
    };
    if (cursor) listQuery.cursor = cursor;
    const page = await runOrbita(() => orbitaVault.list(listQuery));
    if (page.nextCursor) c.header("X-Orbita-Next-Cursor", page.nextCursor);
    return c.json({
      items: page.items.map((item) => ({
        id: item.id,
        title: item.title,
        updatedAt: item.updatedAt,
      })),
    });
  });

  app.get("/api/orbita/notes/:id", async (c) => {
    const note = await runOrbita(() => orbitaVault.get(c.req.param("id")));
    const detail = vaultNoteToNoteDetail(note);
    return c.json({
      id: detail.id,
      title: detail.title,
      body: detail.body,
      updatedAt: detail.updatedAt,
    });
  });

  app.get("/api/orbita/tickets", async (c) => {
    const cursor = c.req.query("cursor")?.trim() ?? "";
    const project = c.req.query("project")?.trim() ?? "";
    const status = c.req.query("status")?.trim() ?? "";
    const listQuery: { cursor?: string; project?: string; status?: string; limit: number } = {
      limit: ORBITA_LIST_LIMIT,
    };
    if (cursor) listQuery.cursor = cursor;
    if (project) listQuery.project = project;
    if (status) listQuery.status = status;
    const page = await runOrbita(() => orbitaVault.listTickets(listQuery));
    if (page.next_cursor) c.header("X-Orbita-Next-Cursor", page.next_cursor);
    return c.json({
      items: page.tickets.map((ticket) => ({
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
      })),
    });
  });

  app.get("/api/orbita/tickets/:id", async (c) => {
    const ticket = await runOrbita(() => orbitaVault.getTicket(c.req.param("id")));
    return c.json({
      id: ticket.id,
      title: ticket.title,
      status: ticket.status,
      body: ticket.body,
    });
  });

  app.get("/api/orbita/projects", async (c) => {
    const page = await runOrbita(() => orbitaVault.listProjects());
    return c.json({
      items: page.projects.map((project) => ({
        slug: project.slug,
        name: project.name,
        tier: project.tier ?? null,
        status: project.status ?? null,
      })),
    });
  });

  app.get("/api/orbita/projects/:slug", async (c) => {
    const project = await runOrbita(() => orbitaVault.getProject(c.req.param("slug")));
    return c.json({
      slug: project.slug,
      name: project.name,
      tier: project.tier ?? null,
      status: project.status ?? null,
      body: project.body,
    });
  });

  app.get("/api/orbita/memories", async (c) => {
    const page = await runOrbita(() => orbitaVault.listMemories());
    return c.json({
      items: page.memories.map((memory) => ({
        key: memory.key,
        updatedAt: memory.updated_at,
      })),
    });
  });

  app.get("/api/orbita/memories/*", async (c) => {
    const rawKey = c.req.path.replace(/^\/api\/orbita\/memories\/?/, "");
    if (!rawKey) throw new StoreError(404, "記憶鍵不存在");
    const key = decodeURIComponent(rawKey);
    const memory = await runOrbita(() => orbitaVault.getMemory(key));
    return c.json({
      key: memory.key,
      body: memory.body,
      updatedAt: memory.updated_at ?? null,
    });
  });

  app.get("/api/notes", async (c) => {
    if (isOrbitaActive()) {
      const q = c.req.query("q")?.trim() ?? "";
      if (q) {
        const items = await runOrbita(() => orbitaVault.search(q));
        return c.json(items.map((item) => vaultListItemToSummary(item)));
      }
      const kindRaw = c.req.query("kind")?.trim() ?? "";
      const typeRaw = c.req.query("type")?.trim() ?? "";
      const cursor = c.req.query("cursor")?.trim() ?? "";
      if (kindRaw && !isKind(kindRaw)) throw new StoreError(400, "筆記類型不正確");
      const listQuery: { kind?: string; type?: string; cursor?: string } = {};
      if (kindRaw) listQuery.kind = kindRaw;
      if (typeRaw) listQuery.type = typeRaw;
      if (cursor) listQuery.cursor = cursor;
      const page = await runOrbita(() => orbitaVault.list(listQuery));
      if (page.nextCursor) c.header("X-Orbita-Next-Cursor", page.nextCursor);
      return c.json(page.items.map((item) => vaultListItemToSummary(item)));
    }
    const archived = c.req.query("archived") === "1";
    const kindRaw = c.req.query("kind")?.trim() ?? "";
    if (kindRaw && !isKind(kindRaw)) throw new StoreError(400, "筆記類型不正確");
    return c.json(localVault.listNotes({
      q: c.req.query("q"),
      tag: c.req.query("tag"),
      archived,
      kind: kindRaw ? (kindRaw as NoteKind) : undefined,
    }));
  });

  app.post("/api/notes", async (c) => {
    const body = await jsonBody<NotePatch & { tags?: string[] }>(c);
    if (c.req.query("vault") === "local") {
      return c.json(localVault.createNote(body), 201);
    }
    if (isOrbitaActive()) {
      const saved = await runOrbita(() => orbitaVault.put({
        title: body.title,
        body: body.body ?? "",
        frontmatter: patchToFrontmatter(body),
      }));
      return c.json(vaultNoteToNoteDetail(saved), 201);
    }
    return c.json(localVault.createNote(body), 201);
  });

  app.get("/api/board", (c) => c.json(store.board()));

  app.get("/api/notes/:id", async (c) => {
    const id = c.req.param("id");
    if (isOrbitaActive()) {
      const note = await runOrbita(() => orbitaVault.get(id));
      return c.json(vaultNoteToNoteDetail(note));
    }
    return c.json(localVault.getDetail(id));
  });

  app.patch("/api/notes/:id", async (c) => {
    const id = c.req.param("id");
    const body = await jsonBody<NotePatch>(c);
    if (isOrbitaActive()) {
      const existing = await runOrbita(() => orbitaVault.get(id));
      const merged = mergeOrbitaPatch(existing, body);
      const saved = await runOrbita(() => orbitaVault.put({ id, ...merged }));
      return c.json(vaultNoteToNoteDetail(saved));
    }
    return c.json(localVault.updateNote(id, body));
  });

  app.delete("/api/notes/:id", async (c) => {
    const id = c.req.param("id");
    if (isOrbitaActive()) {
      await runOrbita(() => orbitaVault.remove(id));
      return c.body(null, 204);
    }
    await localVault.remove(id);
    return c.body(null, 204);
  });

  app.post("/api/notes/:id/send-to-orbita", async (c) => {
    if (isOrbitaActive()) {
      throw new StoreError(400, "只能在「本機」vault 使用「送到 Orbita」");
    }
    const id = c.req.param("id");
    const saved = await runOrbita(() => localVault.sendToOrbita(id, orbitaVault));
    return c.json(vaultNoteToNoteDetail(saved));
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
    const rel = body.kind ?? "related";
    if (isOrbitaActive()) {
      const detail = await runOrbita(() => orbitaVault.link(c.req.param("id"), body.toId!, rel));
      return c.json(detail);
    }
    return c.json(store.addLink(c.req.param("id"), body.toId, rel));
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

  app.post("/api/assistant/suggest", async (c) => {
    const body = await jsonBody<{ id?: string }>(c);
    if (!body.id) throw new StoreError(400, "缺少 id");
    const { suggestForNote } = await import("./assistant.ts");
    return c.json(await suggestForNote(store, body.id));
  });

  return app;
}

function patchToFrontmatter(patch: NotePatch): Record<string, string> | undefined {
  const fm: Record<string, string> = {};
  const pairs: Array<[keyof NotePatch, string]> = [
    ["kind", "kind"],
    ["url", "url"],
    ["source", "source"],
    ["author", "author"],
    ["publishedOn", "published_on"],
    ["savedOn", "saved_on"],
    ["readStatus", "read_status"],
    ["dueOn", "due_on"],
    ["status", "status"],
    ["priority", "priority"],
    ["topic", "topic"],
    ["sourceUrl", "source_url"],
    ["confidence", "confidence"],
  ];
  for (const [field, fmKey] of pairs) {
    if (!(field in patch)) continue;
    const value = patch[field];
    if (value === null || value === undefined || value === "") continue;
    fm[fmKey] = String(value);
  }
  return Object.keys(fm).length > 0 ? fm : undefined;
}

function mergeOrbitaPatch(
  existing: { title: string; body: string; frontmatter: Record<string, string> },
  patch: NotePatch,
): VaultPutInput {
  const fm = { ...existing.frontmatter, ...patchToFrontmatter(patch) };
  return {
    title: patch.title !== undefined ? patch.title : existing.title,
    body: patch.body !== undefined ? patch.body : existing.body,
    frontmatter: fm,
  };
}

async function jsonBody<T>(c: { req: { json: () => Promise<T> } }): Promise<T> {
  try {
    return await c.req.json();
  } catch {
    throw new StoreError(400, "需要 JSON");
  }
}