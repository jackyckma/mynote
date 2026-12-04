import { StringDecoder } from "node:string_decoder";
import type { Readable, Writable } from "node:stream";
import { NoteStore, StoreError } from "./store.ts";

interface RpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string };
}

const TOOLS = [
  {
    name: "list_notes",
    description: "列出筆記摘要。可用 q 搜尋標題與內文。",
    inputSchema: {
      type: "object",
      properties: {
        q: { type: "string" },
        tag: { type: "string" },
        archived: { type: "boolean" },
      },
    },
  },
  {
    name: "get_note",
    description: "讀取一則筆記，含內文與連結。",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "create_note",
    description: "建立一則筆記。",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        body: { type: "string" },
        columnKey: { type: "string" },
        paper: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "update_note",
    description: "更新一則筆記的標題、內文、欄位或紙色。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        body: { type: "string" },
        columnKey: { type: "string" },
        paper: { type: "string" },
        pinned: { type: "boolean" },
        archived: { type: "boolean" },
      },
      required: ["id"],
    },
  },
];

export function serveMcp(store: NoteStore, input: Readable, output: Writable): Promise<void> {
  let buffer = "";
  const decoder = new StringDecoder("utf8");
  return new Promise((resolve, reject) => {
    const take = (text: string) => {
      buffer += text;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        handleLine(store, output, line);
      }
    };
    input.on("data", (chunk: Buffer | string) => {
      take(typeof chunk === "string" ? chunk : decoder.write(chunk));
    });
    input.on("end", () => {
      take(decoder.end());
      resolve();
    });
    input.on("error", reject);
  });
}

function handleLine(store: NoteStore, output: Writable, line: string): void {
  let message: RpcMessage;
  try {
    message = JSON.parse(line) as RpcMessage;
  } catch {
    write(output, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON 無法解析" } });
    return;
  }
  if (!message.method || message.method.startsWith("notifications/")) return;
  const id = message.id ?? null;
  try {
    if (message.method === "initialize") {
      write(output, {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: message.params?.protocolVersion || "2024-11-05",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "mynote", version: "0.1.0" },
        },
      });
      return;
    }
    if (message.method === "tools/list") {
      write(output, { jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (message.method === "tools/call") {
      const name = message.params?.name ?? "";
      const args = message.params?.arguments ?? {};
      write(output, { jsonrpc: "2.0", id, result: callTool(store, name, args) });
      return;
    }
    write(output, { jsonrpc: "2.0", id, error: { code: -32601, message: `沒有這個方法 ${message.method}` } });
  } catch (error) {
    const text = error instanceof Error ? error.message : "mcp failed";
    console.error(text);
    write(output, { jsonrpc: "2.0", id, error: { code: -32603, message: text } });
  }
}

function callTool(store: NoteStore, name: string, args: Record<string, unknown>) {
  try {
    const payload = runTool(store, name, args);
    return { content: [{ type: "text", text: JSON.stringify(payload) }], isError: false };
  } catch (error) {
    if (error instanceof StoreError) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
    throw error;
  }
}

function runTool(store: NoteStore, name: string, args: Record<string, unknown>) {
  if (name === "list_notes") {
    return store.list({
      q: stringArg(args.q),
      tag: stringArg(args.tag),
      archived: args.archived === true,
    });
  }
  if (name === "get_note") return store.get(required(args.id, "id"));
  if (name === "create_note") {
    return store.create({
      title: stringArg(args.title),
      body: stringArg(args.body) ?? "",
      columnKey: stringArg(args.columnKey) as never,
      paper: stringArg(args.paper) as never,
      tags: Array.isArray(args.tags) ? args.tags.map((item) => String(item)) : undefined,
    });
  }
  if (name === "update_note") {
    return store.update(required(args.id, "id"), {
      title: stringArg(args.title),
      body: stringArg(args.body),
      columnKey: stringArg(args.columnKey) as never,
      paper: stringArg(args.paper) as never,
      pinned: typeof args.pinned === "boolean" ? args.pinned : undefined,
      archived: typeof args.archived === "boolean" ? args.archived : undefined,
    });
  }
  throw new StoreError(400, `沒有這個工具 ${name}`);
}

function stringArg(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function required(value: unknown, name: string): string {
  if (typeof value !== "string" || !value) throw new StoreError(400, `缺少 ${name}`);
  return value;
}

function write(output: Writable, message: unknown): void {
  output.write(`${JSON.stringify(message)}\n`);
}
