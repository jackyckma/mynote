import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { OrbitaMcpClient } from "../src/orbita-mcp.ts";
import { NoteStore } from "../src/store.ts";
import { OrbitaVault } from "../src/vault.ts";
import { jsonRpcOk, realNoteList, requireOrbitaClientId, type MockOrbitaNote } from "./mock-orbita-mcp.ts";

const TEST_KEY = "test-key";
const NOTE_ID = "11111111-1111-4111-8111-111111111111";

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

async function call(application: ReturnType<typeof createApp>, method: string, url: string) {
  const response = await application.request(url, { method });
  const text = await response.text();
  const parsed = text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
  return { status: response.status, body: parsed, headers: response.headers };
}

function sampleNote(overrides: Partial<MockOrbitaNote> = {}): MockOrbitaNote {
  return {
    id: NOTE_ID,
    title: "知識筆記",
    body: "內文",
    frontmatter: { kind: "knowledge", type: "report" },
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

test("GET /api/notes?kind=knowledge forwards note_list filters and include_frontmatter", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.params.name, "note_list");
      assert.equal(body.params.arguments.kind, "knowledge");
      assert.equal(body.params.arguments.include_frontmatter, true);
      jsonRpcOk(res, body.id, realNoteList([sampleNote()]));
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      store.setActiveVault("orbita");
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/notes?kind=knowledge");
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0]?.kind, "knowledge");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("GET /api/notes?cursor= forwards opaque cursor to note_list", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.params.name, "note_list");
      assert.equal(body.params.arguments.cursor, "opaque-page-2");
      assert.equal(body.params.arguments.include_frontmatter, true);
      jsonRpcOk(res, body.id, realNoteList([sampleNote()], "opaque-page-3"));
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      store.setActiveVault("orbita");
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/notes?cursor=opaque-page-2");
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
      assert.equal(list.headers.get("X-Orbita-Next-Cursor"), "opaque-page-3");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});