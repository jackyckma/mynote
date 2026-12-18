/**
 * Orbita-side gaps
 *
 * - note_list has no parameters; the server returns at most 50 items with only
 *   id, title, and updated_at — no filtering by frontmatter kind and no cursor.
 * - note_search only accepts query and top_k (max 20).
 * - note_put rejects an empty body and replaces the entire frontmatter blob.
 * - These five tools have no delete counterpart.
 *
 * Do not call HTTP GET /notes, do not invent cursor pagination, and do not
 * fake filters or pages by calling note_get for every note_list entry.
 *
 * Production endpoint: https://api.get-orbita.com/v1/mcp
 * API key: process.env.ORBITA_API_KEY only (notes:read + notes:write).
 */

export const ORBITA_MCP_DEFAULT_URL = "https://api.get-orbita.com/v1/mcp";

const ORBITA_NOTE_TOOLS = [
  "note_list",
  "note_get",
  "note_search",
  "note_put",
  "note_link",
] as const;

type OrbitaNoteTool = (typeof ORBITA_NOTE_TOOLS)[number];

export class OrbitaMcpError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "OrbitaMcpError";
    this.status = status;
  }
}

export interface OrbitaMcpClientOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
}

export interface OrbitaListItem {
  id: string;
  title: string;
  updated_at: string;
}

export interface OrbitaNotePutInput {
  id?: string;
  title?: string;
  body: string;
  frontmatter?: Record<string, string>;
}

export class OrbitaMcpClient {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private nextId = 1;

  constructor(options: OrbitaMcpClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? ORBITA_MCP_DEFAULT_URL;
    this.fetchFn = options.fetch ?? fetch;
  }

  listNotes(): Promise<OrbitaListItem[]> {
    return this.callNoteTool("note_list", {}) as Promise<OrbitaListItem[]>;
  }

  getNote(id: string): Promise<unknown> {
    return this.callNoteTool("note_get", { id });
  }

  searchNotes(query: string, topK?: number): Promise<unknown> {
    const args: { query: string; top_k?: number } = { query };
    if (topK !== undefined) args.top_k = topK;
    return this.callNoteTool("note_search", args);
  }

  putNote(input: OrbitaNotePutInput): Promise<unknown> {
    const args: Record<string, unknown> = {
      body: input.body,
    };
    if (input.id !== undefined) args.id = input.id;
    if (input.title !== undefined) args.title = input.title;
    if (input.frontmatter !== undefined) args.frontmatter = input.frontmatter;
    return this.callNoteTool("note_put", args);
  }

  linkNotes(fromId: string, toId: string, rel: string): Promise<unknown> {
    return this.callNoteTool("note_link", { from_id: fromId, to_id: toId, rel });
  }

  private callNoteTool(name: OrbitaNoteTool, arguments_: Record<string, unknown>): Promise<unknown> {
    if (!ORBITA_NOTE_TOOLS.includes(name)) {
      throw new OrbitaMcpError(`未知的 Orbita 工具：${name}`);
    }
    return this.toolsCall(name, arguments_);
  }

  private apiKey(): string {
    const key = process.env.ORBITA_API_KEY;
    if (!key) {
      throw new OrbitaMcpError("缺少伺服器 Orbita 設定（ORBITA_API_KEY 未設定）");
    }
    return key;
  }

  private async toolsCall(name: string, arguments_: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    const body = {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: arguments_ },
    };
    const response = await this.fetchFn(this.baseUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey()}`,
      },
      body: JSON.stringify(body),
    });

    if (response.status === 403) {
      throw new OrbitaMcpError("Orbita API 金鑰權限不足（需要 notes:read 與 notes:write）", 403);
    }

    const text = await response.text();
    let payload: RpcResponse;
    try {
      payload = JSON.parse(text) as RpcResponse;
    } catch {
      throw new OrbitaMcpError(`Orbita MCP 回應不是有效 JSON（HTTP ${response.status}）`, response.status);
    }

    if (payload.error) {
      const message = payload.error.message ?? "Orbita MCP 錯誤";
      throw new OrbitaMcpError(message, response.status);
    }

    if (!response.ok) {
      throw new OrbitaMcpError(`Orbita MCP 請求失敗（HTTP ${response.status}）`, response.status);
    }

    return parseToolResult(payload.result);
  }
}

interface RpcResponse {
  result?: RpcToolResult;
  error?: { code?: number; message?: string };
}

interface RpcToolResult {
  content?: Array<{ type?: string; text?: string }>;
  structuredContent?: unknown;
  isError?: boolean;
}

function parseToolResult(result: RpcToolResult | undefined): unknown {
  if (!result) return null;
  if (result.structuredContent !== undefined) return result.structuredContent;
  const text = result.content?.find((part) => part.type === "text" || part.text)?.text;
  if (text === undefined) return result;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}