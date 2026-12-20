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
 * Client id header x-orbita-client-id: process.env.ORBITA_CLIENT_ID (default personal-jacky).
 */

export const ORBITA_MCP_DEFAULT_URL = "https://api.get-orbita.com/v1/mcp";
export const ORBITA_CLIENT_ID_DEFAULT = "personal-jacky";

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
      throw new OrbitaMcpError("缺少伺服器 Orbita 設定，目前無法讀寫遠端筆記。");
    }
    return key;
  }

  private clientId(): string {
    return process.env.ORBITA_CLIENT_ID ?? ORBITA_CLIENT_ID_DEFAULT;
  }

  private requestHeaders(): Record<string, string> {
    return {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${this.apiKey()}`,
      "x-orbita-client-id": this.clientId(),
    };
  }

  private async postJsonRpc(body: Record<string, unknown>): Promise<{ response: Response; payload: RpcResponse }> {
    const response = await this.fetchFn(this.baseUrl, {
      method: "POST",
      headers: this.requestHeaders(),
      body: JSON.stringify(body),
    });

    const text = await response.text();

    if (response.status === 401) {
      throw new OrbitaMcpError(messageForOrbitaAuthFailure(401), 401);
    }
    if (response.status === 403) {
      throw new OrbitaMcpError(messageForOrbitaAuthFailure(403), 403);
    }

    let payload: RpcResponse;
    try {
      payload = parseMcpResponseBody(text, response.headers.get("content-type"));
    } catch (error) {
      if (error instanceof OrbitaMcpError) throw error;
      throw new OrbitaMcpError(`Orbita MCP 回應不是有效 JSON（HTTP ${response.status}）`, response.status);
    }

    return { response, payload };
  }

  private async toolsCall(name: string, arguments_: Record<string, unknown>): Promise<unknown> {
    const id = this.nextId++;
    const body = {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: arguments_ },
    };
    const { response, payload } = await this.postJsonRpc(body);

    if (payload.error) {
      const status = response.status >= 400 ? response.status : 502;
      throw new OrbitaMcpError(sanitizeRpcErrorMessage(status, payload.error.message), status);
    }

    if (!response.ok) {
      throw new OrbitaMcpError(`Orbita MCP 請求失敗（HTTP ${response.status}）`, response.status);
    }

    return parseToolResult(payload.result);
  }
}

function messageForOrbitaAuthFailure(status: 401 | 403): string {
  if (status === 401) {
    return "無法連線 Orbita：驗證失敗，請確認伺服器 API 金鑰與 client ID 設定是否正確。";
  }
  return "Orbita API 金鑰權限不足（需要 notes:read 與 notes:write）";
}

function sanitizeRpcErrorMessage(status: number, message?: string): string {
  if (status === 401 || status === 403) return messageForOrbitaAuthFailure(status as 401 | 403);
  return message ?? "Orbita MCP 錯誤";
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

function parseMcpResponseBody(text: string, contentType: string | null): RpcResponse {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new OrbitaMcpError("Orbita MCP 回應為空");
  }

  const looksLikeSse =
    (contentType?.includes("text/event-stream") ?? false)
    || trimmed.startsWith("event:")
    || trimmed.includes("\ndata:");

  if (looksLikeSse) {
    return parseSseJsonRpc(trimmed);
  }

  return JSON.parse(trimmed) as RpcResponse;
}

function parseSseJsonRpc(text: string): RpcResponse {
  const dataChunks: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("data:")) {
      dataChunks.push(line.slice(5).trimStart());
    }
  }
  if (dataChunks.length === 0) {
    throw new OrbitaMcpError("Orbita MCP SSE 回應缺少 data 欄位");
  }
  const jsonText = dataChunks[dataChunks.length - 1]!;
  return JSON.parse(jsonText) as RpcResponse;
}

function toolResultText(result: RpcToolResult): string | undefined {
  return result.content?.find((part) => part.type === "text" || part.text)?.text;
}

function parseToolResult(result: RpcToolResult | undefined): unknown {
  if (!result) return null;
  if (result.isError) {
    const text = toolResultText(result) ?? "Orbita 工具執行失敗";
    throw new OrbitaMcpError(text);
  }
  if (result.structuredContent !== undefined) return result.structuredContent;
  const text = toolResultText(result);
  if (text === undefined) return result;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}