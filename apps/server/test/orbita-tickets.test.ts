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

const TICKET_TOOLS = [
  { name: "ticket_list", description: "list tickets" },
  { name: "ticket_get", description: "get ticket" },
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

test("GET /api/orbita/tickets lists one ticket from ticket_list", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.method === "tools/list") {
        jsonRpcToolsList(res, body.id, TICKET_TOOLS);
        return;
      }
      assert.equal(body.method, "tools/call");
      assert.equal(body.params?.name, "ticket_list");
      jsonRpcOk(res, body.id, {
        tickets: [{ id: "t-1", title: "修復搜尋", status: "open" }],
        next_cursor: null,
      });
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/orbita/tickets");
      assert.equal(list.status, 200);
      assert.equal(list.body.items.length, 1);
      assert.equal(list.body.items[0]?.id, "t-1");
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("GET /api/orbita/tickets returns 501 when ticket_list is not advertised", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      if (body.method === "tools/list") {
        jsonRpcToolsList(res, body.id, [{ name: "note_list", description: "notes" }]);
        return;
      }
      res.statusCode = 500;
      res.end("unexpected tools/call");
    }, async (baseUrl) => {
      const store = NoteStore.open(":memory:", { seed: false });
      const application = createApp(store, {
        orbitaVault: new OrbitaVault(new OrbitaMcpClient({ baseUrl, fetch })),
      });
      const list = await call(application, "GET", "/api/orbita/tickets");
      assert.equal(list.status, 501);
      assert.match(String(list.body.error ?? ""), /ticket_list/);
      store.close();
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});