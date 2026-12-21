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

function jsonRpcError(res: ServerResponse, id: number, message: string): void {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    jsonrpc: "2.0",
    id,
    error: { code: -32000, message },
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

test("paste-knowledge createLocal succeeds with empty body while orbita vault is active", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.params.name === "note_put") {
        assert.fail("paste-knowledge create must not call note_put on Orbita");
        return;
      }
      jsonRpcOk(res, body.id, { notes: [] });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      store.setActiveVault("orbita");
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });

      const broken = await call(application, "POST", "/api/notes", {
        title: "未命名",
        body: "",
        kind: "knowledge",
      });
      assert.equal(broken.status, 422, "plain POST while orbita active rejects empty body");

      const created = await call(application, "POST", "/api/notes?vault=local", {
        title: "未命名",
        body: "",
        kind: "knowledge",
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.kind, "knowledge");
      assert.equal(store.getActiveVault(), "orbita");

      store.setActiveVault("local");
      const got = await call(application, "GET", `/api/notes/${created.body.id}`);
      assert.equal(got.status, 200);
      assert.equal(got.body.body, "");

      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("knowledge send-to-orbita keeps local note when note_put fails", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.params.name === "note_put") {
        jsonRpcError(res, body.id, "upstream failed");
        return;
      }
      jsonRpcOk(res, body.id, { notes: [] });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const created = store.create({
        title: "未命名",
        body: "# 貼上的知識\n\n內文",
        kind: "knowledge",
      });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });

      const sent = await call(application, "POST", `/api/notes/${created.id}/send-to-orbita`);
      assert.ok(sent.status >= 400);

      const still = await call(application, "GET", `/api/notes/${created.id}`);
      assert.equal(still.status, 200);
      assert.equal(still.body.kind, "knowledge");
      assert.match(still.body.body, /貼上的知識/);

      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("knowledge send-to-orbita removes local after note_put and note_get succeed", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  let putArgs: Record<string, unknown> | null = null;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.params.name === "note_put") {
        putArgs = body.params.arguments;
        jsonRpcOk(res, body.id, {
          id: putArgs!.id,
          title: putArgs!.title,
          updated_at: "2026-12-20T00:00:00.000Z",
        });
        return;
      }
      if (body.params.name === "note_get") {
        jsonRpcOk(res, body.id, {
          id: putArgs!.id,
          client_id: "personal-jacky",
          title: putArgs!.title,
          body: putArgs!.body,
          frontmatter: putArgs!.frontmatter ?? {},
          created_at: "2026-12-20T00:00:00.000Z",
          updated_at: "2026-12-20T00:00:00.000Z",
        });
        return;
      }
      jsonRpcOk(res, body.id, { notes: [] });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const created = store.create({
        title: "知識標題",
        body: "整理後的知識正文",
        kind: "knowledge",
      });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });

      const sent = await call(application, "POST", `/api/notes/${created.id}/send-to-orbita`);
      assert.equal(sent.status, 200);
      assert.ok(putArgs);
      const fm = putArgs!.frontmatter as Record<string, string>;
      assert.equal(fm.kind, "knowledge");

      const missing = await call(application, "GET", `/api/notes/${created.id}`);
      assert.equal(missing.status, 404);

      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});