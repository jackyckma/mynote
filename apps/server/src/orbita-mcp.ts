/**
 * Orbita MCP response shapes (jackyckma/orbita lane-mcp / lane-memory).
 * See docs/ux-audit-2026-12.md §「Orbita 現況與仍缺的契約」.
 *
 * - note_list → { notes: [{ id, title, updated_at, frontmatter? }], next_cursor? }
 *   Optional filters: type, kind, project, read_status, status, updated_since;
 *   limit (default 50, max 200), cursor, include_frontmatter. Sorted updated_at then id.
 *   No-arg legacy calls still return at most 50 notes without next_cursor.
 * - note_get → { id, client_id, title, body, frontmatter, created_at, updated_at }
 * - note_search → { notes: [{ id, title, body, updated_at }], retrieval, embedding }
 *   query + top_k (max 20) only; not a paginated list API yet.
 * - note_put → { id, title, updated_at } (success ack does not echo body or frontmatter)
 * - note_link → { from_id, to_id, rel, created_at }
 * - ticket_list → { tickets: [{ id, title, status }], next_cursor? }
 * - ticket_get → ticket fields including title, status; may include body or description
 * - project_list → { projects: [{ slug, name, tier?, status? }] }
 * - project_get → slug, name, body or summary fields
 * - memory_list → { memories: [{ key, updated_at }] }
 * - memory_get → key, body (markdown text)
 *
 * OrbitaMcpClient calls the note, ticket, project, and memory tools above when the
 * matching scopes are enabled (ORBITA_NOTE_TOOLS, ORBITA_TICKET_TOOLS,
 * ORBITA_PROJECT_TOOLS, ORBITA_MEMORY_TOOLS). Hub tools not wired here yet:
 * note_links, note_neighbors, assist_complete.
 *
 * Upstream behavior (not missing tool names): note_put rejects empty body and replaces
 * the whole frontmatter blob unless a future merge flag exists; note_search top_k max 20.
 *
 * Contract names MyNote still needs upstream before dropping get-after-put / 501 stubs:
 * - note_delete — hard-delete by id
 * - note_put — success ack including body and frontmatter (today only id/title/updated_at)
 * - note_search — same filters and pagination as note_list (type, kind, cursor, …)
 * - note_facets — facet counts for kind/type/project/status without listing every title
 * - note_graph — bounded neighborhood graph (nodes/edges, cursor), not whole-corpus export
 *
 * Do not call HTTP GET /notes. Do not treat a bare array as a successful list.
 *
 * Production endpoint: https://api.get-orbita.com/v1/mcp
 * Optional override: process.env.ORBITA_MCP_URL (local mock only).
 * API key: process.env.ORBITA_API_KEY only (notes:read + notes:write).
 * Client id header x-orbita-client-id: process.env.ORBITA_CLIENT_ID (default personal-jacky).
 */

export const ORBITA_MCP_DEFAULT_URL = "https://api.get-orbita.com/v1/mcp";
export const ORBITA_CLIENT_ID_DEFAULT = "personal-jacky";
export const ORBITA_LIST_LIMIT = 50;

const ORBITA_NOTE_TOOLS = [
  "note_list",
  "note_get",
  "note_search",
  "note_put",
  "note_link",
] as const;

const ORBITA_TICKET_TOOLS = ["ticket_list", "ticket_get"] as const;

const ORBITA_PROJECT_TOOLS = ["project_list", "project_get"] as const;
const ORBITA_MEMORY_TOOLS = ["memory_list", "memory_get"] as const;

type OrbitaNoteTool = (typeof ORBITA_NOTE_TOOLS)[number];
type OrbitaTicketTool = (typeof ORBITA_TICKET_TOOLS)[number];
type OrbitaProjectTool = (typeof ORBITA_PROJECT_TOOLS)[number];
type OrbitaMemoryTool = (typeof ORBITA_MEMORY_TOOLS)[number];
type OrbitaSessionTool = OrbitaProjectTool | OrbitaMemoryTool;
type OrbitaAuthScope = "notes" | "tickets" | "sessions";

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
  title: string | null;
  updated_at: string;
  frontmatter?: Record<string, unknown>;
}

export interface OrbitaListQuery {
  kind?: string;
  type?: string;
  project?: string;
  status?: string;
  updated_since?: string;
  include_frontmatter?: boolean;
  limit?: number;
  cursor?: string;
}

export interface OrbitaListPage {
  notes: OrbitaListItem[];
  next_cursor?: string;
}

export interface OrbitaSearchPage {
  notes: Array<OrbitaListItem & { body?: string }>;
  retrieval?: string;
  embedding?: unknown;
  next_cursor?: string;
}

export interface OrbitaNoteRecord {
  id: string;
  client_id?: string;
  title: string | null;
  body: string;
  frontmatter: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface OrbitaPutAck {
  id: string;
  title: string | null;
  updated_at: string;
}

export interface OrbitaLinkRecord {
  from_id: string;
  to_id: string;
  rel: string;
  created_at: string;
}

export interface OrbitaTicketListItem {
  id: string;
  title: string;
  status: string;
}

export interface OrbitaTicketListQuery {
  project?: string;
  status?: string;
  limit?: number;
  cursor?: string;
}

export interface OrbitaTicketListPage {
  tickets: OrbitaTicketListItem[];
  next_cursor?: string;
}

export interface OrbitaTicketRecord {
  id: string;
  title: string;
  status: string;
  body: string;
}

export interface OrbitaProjectListItem {
  slug: string;
  name: string;
  tier?: string;
  status?: string;
}

export interface OrbitaProjectListPage {
  projects: OrbitaProjectListItem[];
}

export interface OrbitaProjectRecord {
  slug: string;
  name: string;
  tier?: string;
  status?: string;
  body: string;
}

export interface OrbitaMemoryListItem {
  key: string;
  updated_at: string;
}

export interface OrbitaMemoryListPage {
  memories: OrbitaMemoryListItem[];
}

export interface OrbitaMemoryRecord {
  key: string;
  updated_at?: string;
  body: string;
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
    this.baseUrl = options.baseUrl ?? process.env.ORBITA_MCP_URL ?? ORBITA_MCP_DEFAULT_URL;
    this.fetchFn = options.fetch ?? fetch;
  }

  async listNotes(query: OrbitaListQuery = {}): Promise<OrbitaListPage> {
    const args: Record<string, unknown> = {
      limit: query.limit ?? ORBITA_LIST_LIMIT,
      include_frontmatter: query.include_frontmatter ?? true,
    };
    if (query.kind) args.kind = query.kind;
    if (query.type) args.type = query.type;
    if (query.project) args.project = query.project;
    if (query.status) args.status = query.status;
    if (query.updated_since) args.updated_since = query.updated_since;
    if (query.cursor) args.cursor = query.cursor;
    const payload = await this.callNoteTool("note_list", args);
    return parseListPage(payload, "note_list");
  }

  async getNote(id: string): Promise<OrbitaNoteRecord> {
    const payload = await this.callNoteTool("note_get", { id });
    return parseNoteRecord(payload, id);
  }

  async searchNotes(query: string, topK?: number): Promise<OrbitaSearchPage> {
    const args: { query: string; top_k?: number } = { query };
    if (topK !== undefined) args.top_k = topK;
    const payload = await this.callNoteTool("note_search", args);
    return parseSearchPage(payload);
  }

  async putNote(input: OrbitaNotePutInput): Promise<OrbitaPutAck> {
    const args: Record<string, unknown> = {
      body: input.body,
    };
    if (input.id !== undefined) args.id = input.id;
    if (input.title !== undefined) args.title = input.title;
    if (input.frontmatter !== undefined) args.frontmatter = input.frontmatter;
    const payload = await this.callNoteTool("note_put", args);
    return parsePutAck(payload, input.id);
  }

  async linkNotes(fromId: string, toId: string, rel: string): Promise<OrbitaLinkRecord> {
    const payload = await this.callNoteTool("note_link", { from_id: fromId, to_id: toId, rel });
    return parseLinkRecord(payload);
  }

  async listTickets(query: OrbitaTicketListQuery = {}): Promise<OrbitaTicketListPage> {
    await this.ensureTicketListAvailable();
    const args: Record<string, unknown> = {};
    if (query.project) args.project = query.project;
    if (query.status) args.status = query.status;
    if (query.limit !== undefined) args.limit = query.limit;
    if (query.cursor) args.cursor = query.cursor;
    const payload = await this.callTicketTool("ticket_list", args);
    return parseTicketListPage(payload);
  }

  async getTicket(id: string): Promise<OrbitaTicketRecord> {
    await this.ensureTicketListAvailable();
    const payload = await this.callTicketTool("ticket_get", { ticket_id: id });
    return parseTicketRecord(payload, id);
  }

  async listProjects(): Promise<OrbitaProjectListPage> {
    await this.ensureProjectListAvailable();
    const payload = await this.callSessionTool("project_list", {});
    return parseProjectListPage(payload);
  }

  async getProject(slug: string): Promise<OrbitaProjectRecord> {
    await this.ensureProjectListAvailable();
    const payload = await this.callSessionTool("project_get", { slug });
    return parseProjectRecord(payload, slug);
  }

  async listMemories(): Promise<OrbitaMemoryListPage> {
    await this.ensureMemoryListAvailable();
    const payload = await this.callSessionTool("memory_list", {});
    return parseMemoryListPage(payload);
  }

  async getMemory(key: string): Promise<OrbitaMemoryRecord> {
    await this.ensureMemoryListAvailable();
    const payload = await this.callSessionTool("memory_get", { key });
    return parseMemoryRecord(payload, key);
  }

  private async ensureProjectListAvailable(): Promise<void> {
    const names = await this.listMcpToolNames("sessions");
    if (!names.has("project_list")) {
      throw new OrbitaMcpError("Orbita MCP 未提供 project_list 工具", 501);
    }
  }

  private async ensureMemoryListAvailable(): Promise<void> {
    const names = await this.listMcpToolNames("sessions");
    if (!names.has("memory_list")) {
      throw new OrbitaMcpError("Orbita MCP 未提供 memory_list 工具", 501);
    }
  }

  private async ensureTicketListAvailable(): Promise<void> {
    const names = await this.listMcpToolNames("tickets");
    if (!names.has("ticket_list")) {
      throw new OrbitaMcpError("Orbita MCP 未提供 ticket_list 工具", 501);
    }
  }

  private async listMcpToolNames(scope: OrbitaAuthScope): Promise<Set<string>> {
    const id = this.nextId++;
    const body = { jsonrpc: "2.0", id, method: "tools/list" };
    const { response, payload } = await this.postJsonRpc(body, scope);
    if (payload.error) {
      const status = response.status >= 400 ? response.status : 502;
      throw new OrbitaMcpError(sanitizeRpcErrorMessage(status, payload.error.message, scope), status);
    }
    if (!response.ok) {
      throw new OrbitaMcpError(`Orbita MCP 請求失敗（HTTP ${response.status}）`, response.status);
    }
    const names = new Set<string>();
    const raw = payload.result;
    let tools: Array<{ name?: string }> | undefined;
    if (raw && typeof raw === "object" && !Array.isArray(raw) && Array.isArray((raw as { tools?: unknown }).tools)) {
      tools = (raw as { tools: Array<{ name?: string }> }).tools;
    } else {
      const parsed = parseToolResult(raw as RpcToolResult | undefined);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as { tools?: unknown }).tools)) {
        tools = (parsed as { tools: Array<{ name?: string }> }).tools;
      }
    }
    for (const tool of tools ?? []) {
      if (typeof tool.name === "string" && tool.name) names.add(tool.name);
    }
    return names;
  }

  private callTicketTool(name: OrbitaTicketTool, arguments_: Record<string, unknown>): Promise<unknown> {
    if (!ORBITA_TICKET_TOOLS.includes(name)) {
      throw new OrbitaMcpError(`未知的 Orbita 工具：${name}`);
    }
    return this.toolsCall(name, arguments_, "tickets");
  }

  private callSessionTool(name: OrbitaSessionTool, arguments_: Record<string, unknown>): Promise<unknown> {
    const projectTools: readonly string[] = ORBITA_PROJECT_TOOLS;
    const memoryTools: readonly string[] = ORBITA_MEMORY_TOOLS;
    if (!projectTools.includes(name) && !memoryTools.includes(name)) {
      throw new OrbitaMcpError(`未知的 Orbita 工具：${name}`);
    }
    return this.toolsCall(name, arguments_, "sessions");
  }

  private callNoteTool(name: OrbitaNoteTool, arguments_: Record<string, unknown>): Promise<unknown> {
    if (!ORBITA_NOTE_TOOLS.includes(name)) {
      throw new OrbitaMcpError(`未知的 Orbita 工具：${name}`);
    }
    return this.toolsCall(name, arguments_, "notes");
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

  private async postJsonRpc(
    body: Record<string, unknown>,
    scope: OrbitaAuthScope = "notes",
  ): Promise<{ response: Response; payload: RpcResponse }> {
    const response = await this.fetchFn(this.baseUrl, {
      method: "POST",
      headers: this.requestHeaders(),
      body: JSON.stringify(body),
    });

    const text = await response.text();

    if (response.status === 401) {
      throw new OrbitaMcpError(messageForOrbitaAuthFailure(401, scope), 401);
    }
    if (response.status === 403) {
      throw new OrbitaMcpError(messageForOrbitaAuthFailure(403, scope), 403);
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

  private async toolsCall(
    name: string,
    arguments_: Record<string, unknown>,
    scope: OrbitaAuthScope = "notes",
  ): Promise<unknown> {
    const id = this.nextId++;
    const body = {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: arguments_ },
    };
    const { response, payload } = await this.postJsonRpc(body, scope);

    if (payload.error) {
      const status = response.status >= 400 ? response.status : 502;
      throw new OrbitaMcpError(sanitizeRpcErrorMessage(status, payload.error.message, scope), status);
    }

    if (!response.ok) {
      throw new OrbitaMcpError(`Orbita MCP 請求失敗（HTTP ${response.status}）`, response.status);
    }

    return parseToolResult(payload.result);
  }
}

function messageForOrbitaAuthFailure(status: 401 | 403, scope: OrbitaAuthScope = "notes"): string {
  if (status === 401) {
    return "無法連線 Orbita：驗證失敗，請確認伺服器 API 金鑰與 client ID 設定是否正確。";
  }
  if (scope === "tickets") {
    return "Orbita API 金鑰權限不足（需要 tickets:read）";
  }
  if (scope === "sessions") {
    return "Orbita API 金鑰權限不足（需要 sessions:use）";
  }
  return "Orbita API 金鑰權限不足（需要 notes:read 與 notes:write）";
}

function sanitizeRpcErrorMessage(status: number, message?: string, scope: OrbitaAuthScope = "notes"): string {
  if (status === 401 || status === 403) return messageForOrbitaAuthFailure(status as 401 | 403, scope);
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

function asRecord(payload: unknown, label: string): Record<string, unknown> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new OrbitaMcpError(`Orbita ${label} 回傳格式不正確`);
  }
  return payload as Record<string, unknown>;
}

function parseListItem(entry: unknown): OrbitaListItem | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const row = entry as Record<string, unknown>;
  if (typeof row.id !== "string" || !row.id) return null;
  const title = typeof row.title === "string" ? row.title : null;
  const updated_at = typeof row.updated_at === "string" ? row.updated_at : "";
  const item: OrbitaListItem = { id: row.id, title, updated_at };
  if (row.frontmatter && typeof row.frontmatter === "object" && !Array.isArray(row.frontmatter)) {
    item.frontmatter = row.frontmatter as Record<string, unknown>;
  }
  return item;
}

function parseListPage(payload: unknown, label: string): OrbitaListPage {
  const row = asRecord(payload, label);
  if (!Array.isArray(row.notes)) {
    throw new OrbitaMcpError(`Orbita ${label} 回傳缺少 notes`);
  }
  const notes = row.notes.map(parseListItem).filter((item): item is OrbitaListItem => item !== null);
  const page: OrbitaListPage = { notes };
  if (typeof row.next_cursor === "string" && row.next_cursor) page.next_cursor = row.next_cursor;
  return page;
}

function parseSearchPage(payload: unknown): OrbitaSearchPage {
  const page = parseListPage(payload, "note_search");
  const row = payload as Record<string, unknown>;
  const notes = page.notes.map((item, index) => {
    const raw = Array.isArray(row.notes) ? row.notes[index] : undefined;
    const body = raw && typeof raw === "object" && typeof (raw as { body?: unknown }).body === "string"
      ? (raw as { body: string }).body
      : undefined;
    return body === undefined ? item : { ...item, body };
  });
  return {
    notes,
    retrieval: typeof row.retrieval === "string" ? row.retrieval : undefined,
    embedding: row.embedding,
    next_cursor: page.next_cursor,
  };
}

function parseNoteRecord(payload: unknown, fallbackId: string): OrbitaNoteRecord {
  const row = asRecord(payload, "note_get");
  const id = typeof row.id === "string" && row.id ? row.id : fallbackId;
  if (typeof row.body !== "string") {
    throw new OrbitaMcpError("Orbita note_get 回傳缺少 body");
  }
  const frontmatter =
    row.frontmatter && typeof row.frontmatter === "object" && !Array.isArray(row.frontmatter)
      ? (row.frontmatter as Record<string, unknown>)
      : {};
  return {
    id,
    client_id: typeof row.client_id === "string" ? row.client_id : undefined,
    title: typeof row.title === "string" ? row.title : null,
    body: row.body,
    frontmatter,
    created_at: typeof row.created_at === "string" ? row.created_at : undefined,
    updated_at: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

function parsePutAck(payload: unknown, fallbackId?: string): OrbitaPutAck {
  const row = asRecord(payload, "note_put");
  const id = typeof row.id === "string" && row.id ? row.id : fallbackId;
  if (!id) throw new OrbitaMcpError("Orbita note_put 回傳缺少 id");
  if (typeof row.updated_at !== "string" || !row.updated_at) {
    throw new OrbitaMcpError("Orbita note_put 回傳缺少 updated_at");
  }
  return {
    id,
    title: typeof row.title === "string" ? row.title : null,
    updated_at: row.updated_at,
  };
}

function parseLinkRecord(payload: unknown): OrbitaLinkRecord {
  const row = asRecord(payload, "note_link");
  if (typeof row.from_id !== "string" || typeof row.to_id !== "string" || typeof row.rel !== "string") {
    throw new OrbitaMcpError("Orbita note_link 回傳格式不正確");
  }
  return {
    from_id: row.from_id,
    to_id: row.to_id,
    rel: row.rel,
    created_at: typeof row.created_at === "string" ? row.created_at : "",
  };
}

function parseTicketListItem(entry: unknown): OrbitaTicketListItem | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const row = entry as Record<string, unknown>;
  if (typeof row.id !== "string" || !row.id) return null;
  const title = typeof row.title === "string" ? row.title : "";
  const status = typeof row.status === "string" ? row.status : "";
  return { id: row.id, title, status };
}

function parseTicketListPage(payload: unknown): OrbitaTicketListPage {
  const row = asRecord(payload, "ticket_list");
  if (!Array.isArray(row.tickets)) {
    throw new OrbitaMcpError("Orbita ticket_list 回傳缺少 tickets");
  }
  const tickets = row.tickets.map(parseTicketListItem).filter((item): item is OrbitaTicketListItem => item !== null);
  const page: OrbitaTicketListPage = { tickets };
  if (typeof row.next_cursor === "string" && row.next_cursor) page.next_cursor = row.next_cursor;
  return page;
}

function parseTicketRecord(payload: unknown, fallbackId: string): OrbitaTicketRecord {
  const row = asRecord(payload, "ticket_get");
  const id = typeof row.id === "string" && row.id ? row.id : fallbackId;
  const title = typeof row.title === "string" ? row.title : "";
  const status = typeof row.status === "string" ? row.status : "";
  let body = "";
  if (typeof row.body === "string") body = row.body;
  else if (typeof row.description === "string") body = row.description;
  return { id, title, status, body };
}

function parseProjectListItem(entry: unknown): OrbitaProjectListItem | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const row = entry as Record<string, unknown>;
  const slug = typeof row.slug === "string" && row.slug ? row.slug : null;
  if (!slug) return null;
  const name = typeof row.name === "string" ? row.name : slug;
  const item: OrbitaProjectListItem = { slug, name };
  if (typeof row.tier === "string" && row.tier) item.tier = row.tier;
  if (typeof row.status === "string" && row.status) item.status = row.status;
  return item;
}

function parseProjectListPage(payload: unknown): OrbitaProjectListPage {
  const row = asRecord(payload, "project_list");
  if (!Array.isArray(row.projects)) {
    throw new OrbitaMcpError("Orbita project_list 回傳缺少 projects");
  }
  const projects = row.projects.map(parseProjectListItem).filter((item): item is OrbitaProjectListItem => item !== null);
  return { projects };
}

function parseProjectRecord(payload: unknown, fallbackSlug: string): OrbitaProjectRecord {
  const row = asRecord(payload, "project_get");
  const slug = typeof row.slug === "string" && row.slug ? row.slug : fallbackSlug;
  const name = typeof row.name === "string" ? row.name : slug;
  let body = "";
  if (typeof row.body === "string") body = row.body;
  else if (typeof row.summary === "string") body = row.summary;
  else if (typeof row.markdown === "string") body = row.markdown;
  const record: OrbitaProjectRecord = { slug, name, body };
  if (typeof row.tier === "string" && row.tier) record.tier = row.tier;
  if (typeof row.status === "string" && row.status) record.status = row.status;
  return record;
}

function parseMemoryListItem(entry: unknown): OrbitaMemoryListItem | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const row = entry as Record<string, unknown>;
  const key = typeof row.key === "string" && row.key ? row.key : null;
  if (!key) return null;
  const updated_at = typeof row.updated_at === "string" ? row.updated_at : "";
  return { key, updated_at };
}

function parseMemoryListPage(payload: unknown): OrbitaMemoryListPage {
  const row = asRecord(payload, "memory_list");
  if (!Array.isArray(row.memories)) {
    throw new OrbitaMcpError("Orbita memory_list 回傳缺少 memories");
  }
  const memories = row.memories.map(parseMemoryListItem).filter((item): item is OrbitaMemoryListItem => item !== null);
  return { memories };
}

function parseMemoryRecord(payload: unknown, fallbackKey: string): OrbitaMemoryRecord {
  const row = asRecord(payload, "memory_get");
  const key = typeof row.key === "string" && row.key ? row.key : fallbackKey;
  let body = "";
  if (typeof row.body === "string") body = row.body;
  else if (typeof row.content === "string") body = row.content;
  else if (typeof row.text === "string") body = row.text;
  const record: OrbitaMemoryRecord = { key, body };
  if (typeof row.updated_at === "string" && row.updated_at) record.updated_at = row.updated_at;
  return record;
}