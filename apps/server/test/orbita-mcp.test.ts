import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type AddressInfo } from "node:net";
import test from "node:test";
import { OrbitaMcpClient } from "../src/orbita-mcp.ts";

const TEST_KEY = "test-key";

function withMockMcp(
  handler: (req: IncomingMessage, body: RpcRequest, res: ServerResponse) => void,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      try {
        assert.equal(req.method, "POST");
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

test("note_list tools/call sends Bearer ORBITA_API_KEY", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((req, body, res) => {
      assert.equal(req.headers.authorization, `Bearer ${TEST_KEY}`);
      assert.equal(body.method, "tools/call");
      assert.equal(body.params.name, "note_list");
      jsonRpcOk(res, body.id, [{ id: "a1", title: "一則", updated_at: "2026-01-01T00:00:00.000Z" }]);
    }, async (baseUrl) => {
      const client = new OrbitaMcpClient({ baseUrl, fetch });
      const items = await client.listNotes();
      assert.equal(items.length, 1);
      assert.equal(items[0]?.id, "a1");
    });
  } finally {
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
  }
});

test("note_put forwards frontmatter.kind as article", async () => {
  const previous = process.env.ORBITA_API_KEY;
  process.env.ORBITA_API_KEY = TEST_KEY;
  try {
    await withMockMcp((_req, body, res) => {
      assert.equal(body.method, "tools/call");
      assert.equal(body.params.name, "note_put");
      const args = body.params.arguments;
      assert.equal(args.body, "正文");
      assert.deepEqual(args.frontmatter, { kind: "article", title: "標題" });
      jsonRpcOk(res, body.id, { id: "n-1", title: "標題" });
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
    if (previous === undefined) delete process.env.ORBITA_API_KEY;
    else process.env.ORBITA_API_KEY = previous;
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