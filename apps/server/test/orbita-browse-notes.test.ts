import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { OrbitaMcpClient, ORBITA_LIST_LIMIT } from "../src/orbita-mcp.ts";
import { NoteStore } from "../src/store.ts";
import { OrbitaVault } from "../src/vault.ts";
import { jsonRpcOk, requireOrbitaClientId } from "./mock-orbita-mcp.ts";

const TEST_KEY = "test-key";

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
  return { status: response.status, body: parsed };
}

test("GET /api/orbita/notes?type=report forwards type=report to note_list", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.params.name, "note_list");
      assert.equal(body.params.arguments.type, "report");
      assert.equal(body.params.arguments.include_frontmatter, true);
      assert.equal(body.params.arguments.limit, ORBITA_LIST_LIMIT);
      jsonRpcOk(res, body.id, {
        notes: [{ id: "rep-1", title: "週報", updated_at: "2026-06-01T00:00:00.000Z" }],
      });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/orbita/notes?type=report");
      assert.equal(list.status, 200);
      assert.equal(list.body.items.length, 1);
      assert.equal(list.body.items[0]?.id, "rep-1");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("GET /api/orbita/notes without ORBITA_API_KEY returns 503 without secret in body", async () => {
  const previous = process.env.ORBITA_API_KEY;
  delete process.env.ORBITA_API_KEY;
  try {
    const store = NoteStore.open(":memory:", { seed: false });
    const application = createApp(store);
    const list = await call(application, "GET", "/api/orbita/notes?type=report");
    assert.equal(list.status, 503);
    assert.match(String(list.body.error ?? ""), /缺少伺服器 Orbita 設定/);
    assert.doesNotMatch(JSON.stringify(list.body), /金鑰|ORBITA_API_KEY|Bearer|test-key/i);
    store.close();
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});