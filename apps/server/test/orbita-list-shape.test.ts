import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { OrbitaMcpClient } from "../src/orbita-mcp.ts";
import { NoteStore } from "../src/store.ts";
import { OrbitaVault } from "../src/vault.ts";
import {
  jsonRpcOk,
  realNoteGet,
  realNoteLink,
  realNoteList,
  realNotePut,
  realNoteSearch,
  requireOrbitaClientId,
  type MockOrbitaNote,
} from "./mock-orbita-mcp.ts";

const TEST_KEY = "test-key";
const NOTE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

interface RpcRequest {
  id: number;
  method: string;
  params: { name: string; arguments: Record<string, unknown> };
}

function withMockMcp(
  handler: (req: IncomingMessage, body: RpcRequest, res: ServerResponse) => void,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      try {
        if (!requireOrbitaClientId(req, res)) return;
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as RpcRequest;
        handler(req, body, res);
      } catch (error) {
        res.statusCode = 500;
        res.end(String(error));
      }
    });
    server.listen(0, async () => {
      const { port } = server.address() as AddressInfo;
      try {
        await run(`http://127.0.0.1:${port}/v1/mcp`);
        resolve();
      } catch (error) {
        reject(error);
      } finally {
        server.close();
      }
    });
  });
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

function sampleNote(overrides: Partial<MockOrbitaNote> = {}): MockOrbitaNote {
  return {
    id: NOTE_ID,
    title: "遠端筆記",
    body: "窗台上的標本",
    frontmatter: { kind: "knowledge" },
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

test("GET /api/notes reads note_list { notes } envelope", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.params.name, "note_list");
      assert.equal(body.params.arguments.limit, 50);
      jsonRpcOk(res, body.id, realNoteList([sampleNote()], "cursor-2"));
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      store.setActiveVault("orbita");
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/notes");
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0]?.id, NOTE_ID);
      assert.equal(list.body[0]?.title, "遠端筆記");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("GET /api/notes?q= reads note_search { notes, retrieval, embedding }", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.params.name, "note_search");
      jsonRpcOk(res, body.id, realNoteSearch([sampleNote()]));
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      store.setActiveVault("orbita");
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/notes?q=標本");
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0]?.title, "遠端筆記");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("note_get, note_put ack, and note_link use real Orbita shapes", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  const notes = new Map<string, MockOrbitaNote>([[NOTE_ID, sampleNote()]]);
  try {
    await withMockMcp((_req, body, res) => {
      const name = body.params.name;
      const args = body.params.arguments;
      if (name === "note_get") {
        const note = notes.get(String(args.id));
        if (!note) {
          jsonRpcOk(res, body.id, { error: "missing" });
          return;
        }
        jsonRpcOk(res, body.id, realNoteGet(note));
        return;
      }
      if (name === "note_put") {
        const id = typeof args.id === "string" ? args.id : OTHER_ID;
        const saved: MockOrbitaNote = {
          id,
          title: typeof args.title === "string" ? args.title : null,
          body: String(args.body ?? ""),
          frontmatter: (args.frontmatter as Record<string, unknown>) ?? {},
          created_at: "2026-06-01T00:00:00.000Z",
          updated_at: "2026-12-20T00:00:00.000Z",
        };
        notes.set(id, saved);
        jsonRpcOk(res, body.id, realNotePut(saved));
        return;
      }
      if (name === "note_link") {
        jsonRpcOk(res, body.id, realNoteLink(String(args.from_id), String(args.to_id), String(args.rel)));
        return;
      }
      jsonRpcOk(res, body.id, realNoteList([...notes.values()]));
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      store.setActiveVault("orbita");
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });

      const opened = await call(application, "GET", `/api/notes/${NOTE_ID}`);
      assert.equal(opened.status, 200);
      assert.equal(opened.body.body, "窗台上的標本");
      assert.equal(opened.body.kind, "knowledge");

      const patched = await call(application, "PATCH", `/api/notes/${NOTE_ID}`, {
        body: "改過的標本",
        expectedUpdatedAt: opened.body.updatedAt,
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.body, "改過的標本");

      const linked = await call(application, "POST", `/api/notes/${NOTE_ID}/links`, {
        toId: OTHER_ID,
        kind: "related",
      });
      assert.equal(linked.status, 200);
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("bare array note_list is rejected instead of treated as notes", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      jsonRpcOk(res, body.id, [{ id: NOTE_ID, title: "舊形狀", updated_at: "2026-06-01T00:00:00.000Z" }]);
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      await assert.rejects(() => client.listNotes(), /格式不正確/);
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("send-to-orbita keeps local copy when note_put ack is unexpected", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.params.name === "note_put") {
        jsonRpcOk(res, body.id, { ok: true });
        return;
      }
      jsonRpcOk(res, body.id, realNoteList([]));
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const created = store.create({ title: "留著", body: "不要消失" });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const sent = await call(application, "POST", `/api/notes/${created.id}/send-to-orbita`);
      assert.ok(sent.status >= 400);
      const still = await call(application, "GET", `/api/notes/${created.id}`);
      assert.equal(still.status, 200);
      assert.equal(still.body.body, "不要消失");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});
