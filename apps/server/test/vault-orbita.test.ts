import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../src/app.ts";
import { OrbitaMcpClient } from "../src/orbita-mcp.ts";
import { NoteStore } from "../src/store.ts";
import { OrbitaVault } from "../src/vault.ts";
import { requireOrbitaClientId } from "./mock-orbita-mcp.ts";

const TEST_KEY = "test-key";

interface RpcRequest {
  id: number;
  method: string;
  params: {
    name: string;
    arguments: Record<string, unknown>;
  };
}

function jsonRpcOk(res: ServerResponse, id: number, data: unknown): void {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text: JSON.stringify(data) }] },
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
      const baseUrl = `http://127.0.0.1:${port}/v1/mcp`;
      try {
        await run(baseUrl);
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

test("orbita vault lists notes from note_list mock", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.params.name, "note_list");
      jsonRpcOk(res, body.id, {
        notes: [{ id: "orbita-1", title: "遠端筆記", updated_at: "2026-06-01T00:00:00.000Z" }],
      });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      const application = createApp(store, { orbitaVault: new OrbitaVault(client) });
      store.setActiveVault("orbita");

      const list = await call(application, "GET", "/api/notes");
      assert.equal(list.status, 200);
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0]?.id, "orbita-1");
      assert.equal(list.body[0]?.title, "遠端筆記");

      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("orbita vault POST forwards note_put to mock MCP", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  let putArgs: Record<string, unknown> | null = null;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.params.name === "note_put") {
        putArgs = body.params.arguments;
        jsonRpcOk(res, body.id, {
          id: "new-orbita",
          title: "新建",
          updated_at: "2026-12-20T00:00:00.000Z",
        });
        return;
      }
      if (body.params.name === "note_get") {
        jsonRpcOk(res, body.id, {
          id: "new-orbita",
          client_id: "personal-jacky",
          title: "新建",
          body: "內容",
          frontmatter: { kind: "note" },
          created_at: "2026-12-20T00:00:00.000Z",
          updated_at: "2026-12-20T00:00:00.000Z",
        });
        return;
      }
      jsonRpcOk(res, body.id, { notes: [] });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      const application = createApp(store, { orbitaVault: new OrbitaVault(client) });
      store.setActiveVault("orbita");

      const created = await call(application, "POST", "/api/notes", { title: "新建", body: "內容" });
      assert.equal(created.status, 201);
      assert.ok(putArgs);
      assert.equal(putArgs!.body, "內容");
      assert.equal(putArgs!.title, "新建");
      assert.equal(created.body.id, "new-orbita");

      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("orbita vault without ORBITA_API_KEY returns 503 without secret in body", async () => {
  const previous = process.env.ORBITA_API_KEY;
  delete process.env.ORBITA_API_KEY;
  try {
    const store = NoteStore.open(":memory:", { seed: false });
    const application = createApp(store);
    store.setActiveVault("orbita");

    const list = await call(application, "GET", "/api/notes");
    assert.equal(list.status, 503);
    assert.match(String(list.body.error ?? ""), /缺少伺服器 Orbita 設定/);
    assert.doesNotMatch(JSON.stringify(list.body), /金鑰|ORBITA_API_KEY|Bearer|test-key/i);

    store.close();
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});