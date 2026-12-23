import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { OrbitaMcpClient } from "../src/orbita-mcp.ts";
import { NoteStore } from "../src/store.ts";
import { OrbitaVault } from "../src/vault.ts";
import { jsonRpcOk, requireOrbitaClientId } from "./mock-orbita-mcp.ts";

const TEST_KEY = "test-key";

interface RpcRequest {
  id: number;
  method: string;
  params?: { name: string; arguments: Record<string, unknown> };
}

const SESSION_TOOLS = [
  { name: "project_list", description: "list projects" },
  { name: "project_get", description: "get project" },
  { name: "memory_list", description: "list memories" },
  { name: "memory_get", description: "get memory" },
];

function jsonRpcToolsList(res: ServerResponse, id: number, tools: Array<{ name: string; description?: string }>): void {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: { tools },
  }));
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

test("GET /api/orbita/projects and /memories list from project_list and memory_list", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.method === "tools/list") {
        jsonRpcToolsList(res, body.id, SESSION_TOOLS);
        return;
      }
      assert.equal(body.method, "tools/call");
      if (body.params?.name === "project_list") {
        jsonRpcOk(res, body.id, {
          projects: [{ slug: "demo", name: "示範專案", tier: "core", status: "active" }],
        });
        return;
      }
      if (body.params?.name === "memory_list") {
        jsonRpcOk(res, body.id, {
          memories: [{ key: "prefs/theme", updated_at: "2026-01-01T00:00:00Z" }],
        });
        return;
      }
      res.statusCode = 500;
      res.end("unexpected tools/call");
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const projects = await call(application, "GET", "/api/orbita/projects");
      assert.equal(projects.status, 200);
      assert.equal(projects.body.items.length, 1);
      assert.equal(projects.body.items[0]?.slug, "demo");

      const memories = await call(application, "GET", "/api/orbita/memories");
      assert.equal(memories.status, 200);
      assert.equal(memories.body.items.length, 1);
      assert.equal(memories.body.items[0]?.key, "prefs/theme");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("GET /api/orbita/projects without ORBITA_API_KEY returns 503 without secret in body", async () => {
  const previous = process.env.ORBITA_API_KEY;
  delete process.env.ORBITA_API_KEY;
  try {
    const store = NoteStore.open(":memory:", { seed: false });
    const application = createApp(store);
    const list = await call(application, "GET", "/api/orbita/projects");
    assert.equal(list.status, 503);
    assert.match(String(list.body.error ?? ""), /缺少伺服器 Orbita 設定/);
    assert.doesNotMatch(JSON.stringify(list.body), /金鑰|ORBITA_API_KEY|Bearer|test-key/i);
    store.close();
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});