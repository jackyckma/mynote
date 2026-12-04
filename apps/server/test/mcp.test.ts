import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

test("mcp lists the four note tools and rejects an unknown method", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "mynote-mcp-"));
  const cli = path.resolve("apps/server/src/cli.ts");
  const child = spawn(process.execPath, ["--experimental-strip-types", cli, "mcp"], {
    env: { ...process.env, MYNOTE_DB: path.join(directory, "notes.sqlite") },
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
  child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
  const send = (message: unknown) => child.stdin.write(`${JSON.stringify(message)}\n`);
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "nope" });
  const messages = await waitForLines(() => stdout, 3);
  child.stdin.end();
  await new Promise((resolve) => child.on("close", resolve));
  assert.equal(messages[0].id, 1);
  assert.equal(messages[0].result.serverInfo.name, "mynote");
  const names = messages[1].result.tools.map((tool: { name: string }) => tool.name).sort();
  assert.deepEqual(names, ["create_note", "get_note", "list_notes", "update_note"]);
  assert.equal(messages[2].error.code, -32601);
  assert.equal(stdout.trim().split(/\n/).length, 3);
  assert.doesNotMatch(stderr, /\{/);
});

test("mcp keeps a multibyte character split across stdin chunks", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "mynote-mcp-"));
  const db = path.join(directory, "notes.sqlite");
  const cli = path.resolve("apps/server/src/cli.ts");
  const child = spawn(process.execPath, ["--experimental-strip-types", cli, "mcp"], {
    env: { ...process.env, MYNOTE_DB: db },
  });
  const chunks: Buffer[] = [];
  child.stdout.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  const payload = Buffer.from(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "create_note", arguments: { title: "中文標題", body: "中文內文" } },
  })}\n`);
  const splitAt = payload.indexOf(Buffer.from("中")) + 1;
  child.stdin.write(payload.subarray(0, splitAt));
  child.stdin.write(payload.subarray(splitAt));
  const message = await waitForLines(() => Buffer.concat(chunks).toString("utf8"), 1);
  child.stdin.end();
  await new Promise((resolve) => child.on("close", resolve));
  const saved = JSON.parse(message[0].result.content[0].text) as { title: string; body: string };
  assert.equal(saved.title, "中文標題");
  assert.equal(saved.body, "中文內文");
});

function waitForLines(read: () => string, count: number): Promise<Rpc[]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`只收到 ${read()}`)), 4000);
    const poll = () => {
      const lines = read().trim().split(/\n/).filter(Boolean);
      if (lines.length >= count) {
        clearTimeout(timer);
        resolve(lines.slice(0, count).map((line) => JSON.parse(line) as Rpc));
        return;
      }
      setTimeout(poll, 20);
    };
    poll();
  });
}

interface Rpc {
  id: number;
  result: {
    serverInfo: { name: string };
    tools: { name: string }[];
    content: { text: string }[];
  };
  error: { code: number };
}
