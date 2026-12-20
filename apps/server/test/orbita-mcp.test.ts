import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { OrbitaMcpClient, ORBITA_CLIENT_ID_DEFAULT } from "../src/orbita-mcp.ts";
import {
  expectedOrbitaClientId,
  ORBITA_MISSING_CLIENT_ID_MESSAGE,
  requireOrbitaClientId,
} from "./mock-orbita-mcp.ts";

const TEST_KEY = "test-key";

function withMockMcp(
  handler: (req: IncomingMessage, body: RpcRequest, res: ServerResponse) => void,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      try {
        assert.equal(req.method, "POST");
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

function jsonRpcOk(res: ServerResponse, id: number, data: unknown): void {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text: JSON.stringify(data) }] },
  }));
}

function jsonRpcToolError(res: ServerResponse, id: number, message: string): void {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [{ type: "text", text: message }],
    },
  }));
}

function jsonRpcSseOk(res: ServerResponse, id: number, data: unknown): void {
  res.setHeader("content-type", "text/event-stream");
  const envelope = JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text: JSON.stringify(data) }] },
  });
  res.end(`event: message\ndata: ${envelope}\n\n`);
}

test("note_list tools/call sends Bearer ORBITA_API_KEY and x-orbita-client-id", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  const previousClient = process.env.ORBITA_CLIENT_ID;
  delete process.env.ORBITA_CLIENT_ID;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((req, body, res) => {
      assert.equal(req.headers.authorization, `Bearer ${TEST_KEY}`);
      assert.equal(req.headers["x-orbita-client-id"], ORBITA_CLIENT_ID_DEFAULT);
      assert.match(String(req.headers.accept ?? ""), /application\/json/);
      assert.match(String(req.headers.accept ?? ""), /text\/event-stream/);
      assert.equal(body.method, "tools/call");
      assert.equal(body.params.name, "note_list");
      jsonRpcOk(res, body.id, { notes: [{ id: "a1", title: "一則", updated_at: "2026-01-01T00:00:00.000Z" }] });
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      const page = await client.listNotes();
      assert.equal(page.notes.length, 1);
      assert.equal(page.notes[0]?.id, "a1");
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
    if (previousClient === undefined) delete process.env.ORBITA_CLIENT_ID;
    else process.env.ORBITA_CLIENT_ID = previousClient;
  }
});

test("x-orbita-client-id comes from ORBITA_CLIENT_ID when set", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  const previousClient = process.env.ORBITA_CLIENT_ID;
  process.env.ORBITA_API_KEY = TEST_KEY;
  process.env.ORBITA_CLIENT_ID = "custom-client";
  try {
    await withMockMcp((req, body, res) => {
      assert.equal(req.headers["x-orbita-client-id"], "custom-client");
      jsonRpcOk(res, body.id, { notes: [] });
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      await client.listNotes();
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
    if (previousClient === undefined) delete process.env.ORBITA_CLIENT_ID;
    else process.env.ORBITA_CLIENT_ID = previousClient;
  }
});

test("mock MCP rejects missing x-orbita-client-id with 401", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    const server = createServer(async (req, res) => {
      if (!requireOrbitaClientId(req, res)) return;
      res.end("ok");
    });
    await new Promise<void>((resolve, reject) => {
      server.listen(0, async () => {
        const { port } = server.address() as AddressInfo;
        try {
          const response = await fetch(`http://127.0.0.1:${port}/v1/mcp`, {
            method: "POST",
            headers: { authorization: `Bearer ${TEST_KEY}`, "content-type": "application/json" },
            body: "{}",
          });
          assert.equal(response.status, 401);
          assert.equal(await response.text(), ORBITA_MISSING_CLIENT_ID_MESSAGE);
          resolve();
        } catch (error) {
          reject(error);
        } finally {
          server.close();
        }
      });
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
  }
});

test("note_put forwards frontmatter.kind as article", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.method, "tools/call");
      assert.equal(body.params.name, "note_put");
      const args = body.params.arguments;
      assert.equal(args.body, "正文");
      assert.deepEqual(args.frontmatter, { kind: "article", title: "標題" });
      jsonRpcOk(res, body.id, { id: "n-1", title: "標題", updated_at: "2026-01-01T00:00:00.000Z" });
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      await client.putNote({
        id: "n-1",
        title: "標題",
        body: "正文",
        frontmatter: { kind: "article", title: "標題" },
      });
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
  }
});

test("parses SSE-framed JSON-RPC responses", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      jsonRpcSseOk(res, body.id, { notes: [{ id: "sse-1", title: "SSE", updated_at: "2026-01-01T00:00:00.000Z" }] });
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      const page = await client.listNotes();
      assert.equal(page.notes[0]?.id, "sse-1");
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
  }
});

test("tool result isError throws OrbitaMcpError with text", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      jsonRpcToolError(res, body.id, "工具拒絕");
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      await assert.rejects(() => client.listNotes(), (error: Error) => {
        assert.match(error.message, /工具拒絕/);
        return true;
      });
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
  }
});

test("HTTP 401 maps to Traditional Chinese without upstream English", async () => {
  const previousKey = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((req, body, res) => {
      assert.equal(req.headers["x-orbita-client-id"], expectedOrbitaClientId());
      res.statusCode = 401;
      res.end(ORBITA_MISSING_CLIENT_ID_MESSAGE);
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      await assert.rejects(() => client.listNotes(), (error: Error) => {
        assert.match(error.message, /驗證失敗/);
        assert.doesNotMatch(error.message, /Missing client_id/i);
        assert.doesNotMatch(error.message, /Bearer/i);
        return true;
      });
    });
  } finally {
    if (previousKey === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previousKey;
  }
});

interface RpcRequest {
  id: number;
  method: string;
  params: {
    name: string;
    arguments: Record<string, unknown>;
  };
}