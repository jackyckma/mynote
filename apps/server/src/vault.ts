import { isKind, type NoteKind, type ReadStatus } from "@mynote/core";
import { NoteStore, StoreError, type NoteDetail, type NotePatch, type NoteSummary } from "./store.ts";
import {
  OrbitaMcpClient,
  OrbitaMcpError,
  type OrbitaListItem,
  type OrbitaListQuery,
  type OrbitaTicketListQuery,
  type OrbitaTicketListPage,
  type OrbitaTicketRecord,
} from "./orbita-mcp.ts";

export type { OrbitaListQuery };

export interface VaultListItem {
  id: string;
  title: string;
  updatedAt: string;
  kind?: NoteKind;
  orbitaType?: string;
}

export interface VaultListResult {
  items: VaultListItem[];
  nextCursor?: string;
}

export interface VaultNote {
  id: string;
  title: string;
  body: string;
  frontmatter: Record<string, string>;
}

export interface VaultPutInput {
  id?: string;
  title?: string;
  body?: string;
  frontmatter?: Record<string, string>;
}

export const VAULT_DEFINITIONS = [
  { id: "local", label: "本機" },
  { id: "orbita", label: "Orbita" },
] as const;

export type VaultId = (typeof VAULT_DEFINITIONS)[number]["id"];

export function isVaultId(id: string): id is VaultId {
  return id === "local" || id === "orbita";
}

export interface VaultStore {
  list(query?: OrbitaListQuery): Promise<VaultListResult>;
  get(id: string): Promise<VaultNote>;
  search(query: string, topK?: number): Promise<VaultListItem[]>;
  put(input: VaultPutInput): Promise<VaultNote>;
  link(fromId: string, toId: string, rel: string): Promise<NoteDetail>;
  remove(id: string): Promise<void>;
}

const FRONTMATTER_STORE_KEYS: Array<{ fm: string; store: keyof NotePatch | "kind" }> = [
  { fm: "kind", store: "kind" },
  { fm: "url", store: "url" },
  { fm: "source", store: "source" },
  { fm: "author", store: "author" },
  { fm: "published_on", store: "publishedOn" },
  { fm: "saved_on", store: "savedOn" },
  { fm: "read_status", store: "readStatus" },
  { fm: "due_on", store: "dueOn" },
  { fm: "status", store: "status" },
  { fm: "priority", store: "priority" },
  { fm: "topic", store: "topic" },
  { fm: "source_url", store: "sourceUrl" },
  { fm: "confidence", store: "confidence" },
];

function frontmatterToPatch(frontmatter: Record<string, string> = {}): NotePatch & { kind?: NoteKind } {
  const patch: NotePatch & { kind?: NoteKind } = {};
  for (const { fm, store } of FRONTMATTER_STORE_KEYS) {
    if (!(fm in frontmatter)) continue;
    const raw = frontmatter[fm];
    const value = raw === "" ? null : raw;
    if (store === "kind") patch.kind = value as NoteKind | undefined;
    else if (store === "readStatus") {
      if (value !== null) patch.readStatus = value as ReadStatus | undefined;
    } else (patch as Record<string, unknown>)[store] = value;
  }
  return patch;
}

function detailToFrontmatter(detail: NoteDetail): Record<string, string> {
  const fm: Record<string, string> = {};
  const values: Record<string, string | null> = {
    kind: detail.kind,
    url: detail.url,
    source: detail.source,
    author: detail.author,
    published_on: detail.publishedOn,
    saved_on: detail.savedOn,
    read_status: detail.readStatus,
    due_on: detail.dueOn,
    status: detail.status,
    priority: detail.priority,
    topic: detail.topic,
    source_url: detail.sourceUrl,
    confidence: detail.confidence,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== "") fm[key] = value;
  }
  return fm;
}

function toListItem(summary: NoteSummary): VaultListItem {
  return { id: summary.id, title: summary.title, updatedAt: summary.updatedAt };
}

export class LocalVault implements VaultStore {
  private readonly store: NoteStore;

  constructor(store: NoteStore) {
    this.store = store;
  }

  listNotes(query: Parameters<NoteStore["list"]>[0] = {}): NoteSummary[] {
    return this.store.list(query);
  }

  getDetail(id: string): NoteDetail {
    return this.store.get(id);
  }

  createNote(input: NotePatch & { tags?: string[]; id?: string }): NoteDetail {
    return this.store.create(input);
  }

  updateNote(id: string, patch: NotePatch): NoteDetail {
    return this.store.update(id, patch);
  }

  async list(_query?: OrbitaListQuery): Promise<VaultListResult> {
    return { items: this.store.list({ archived: true }).map(toListItem) };
  }

  async get(id: string): Promise<VaultNote> {
    const detail = this.store.get(id);
    return {
      id: detail.id,
      title: detail.title,
      body: detail.body,
      frontmatter: detailToFrontmatter(detail),
    };
  }

  async search(query: string, topK = 20): Promise<VaultListItem[]> {
    const q = query.trim();
    if (!q) return [];
    return this.store.list({ q, archived: true })
      .slice(0, topK)
      .map(toListItem);
  }

  async put(input: VaultPutInput): Promise<VaultNote> {
    const metaPatch = frontmatterToPatch(input.frontmatter);
    const title = input.title;
    const body = input.body;

    if (input.id) {
      this.store.get(input.id);
      const patch: NotePatch = {
        ...metaPatch,
        ...(title !== undefined ? { title } : {}),
        ...(body !== undefined ? { body } : {}),
      };
      const updated = this.store.update(input.id, patch);
      return {
        id: updated.id,
        title: updated.title,
        body: updated.body,
        frontmatter: detailToFrontmatter(updated),
      };
    }

    const created = this.store.create({
      ...metaPatch,
      title,
      body,
    });
    return {
      id: created.id,
      title: created.title,
      body: created.body,
      frontmatter: detailToFrontmatter(created),
    };
  }

  async link(fromId: string, toId: string, rel: string): Promise<NoteDetail> {
    return this.store.addLink(fromId, toId, rel);
  }

  async remove(id: string): Promise<void> {
    this.store.remove(id);
  }

  /** Read a local note, push to Orbita via note_put, then delete locally on success. */
  async sendToOrbita(id: string, orbita: OrbitaVault): Promise<VaultNote> {
    const note = await this.get(id);
    if (!note.body.trim()) {
      throw new StoreError(400, "Orbita 不接受空正文，請先寫入內文再送出。");
    }
    const saved = await orbita.put({
      id: note.id,
      title: note.title,
      body: note.body,
      frontmatter: note.frontmatter,
    });
    // note_put only returns id, title, updated_at — note_get must confirm body before local delete.
    const confirmed = await orbita.get(saved.id);
    if (!confirmed.id || confirmed.body !== note.body) {
      throw new StoreError(502, "Orbita 寫入結果無法確認，本機這張還在。");
    }
    await this.remove(id);
    return confirmed;
  }
}

const ORBITA_SEARCH_MAX = 20;

function orbitaItemToListItem(item: OrbitaListItem): VaultListItem {
  const fm = item.frontmatter;
  const kindRaw = fm && typeof fm.kind === "string" ? fm.kind : undefined;
  const kind = kindRaw && isKind(kindRaw) ? kindRaw : "note";
  const orbitaType = fm && typeof fm.type === "string" ? fm.type : undefined;
  return { id: item.id, title: item.title ?? "", updatedAt: item.updated_at, kind, orbitaType };
}

function flattenFrontmatter(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const fm: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (raw === null || raw === undefined) continue;
    fm[key] = String(raw);
  }
  return fm;
}

function parseOrbitaNotePayload(payload: unknown, fallbackId?: string): VaultNote {
  if (!payload || typeof payload !== "object") {
    throw new OrbitaMcpError("Orbita 回傳的筆記格式不正確");
  }
  const row = payload as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : fallbackId;
  if (!id) throw new OrbitaMcpError("Orbita 回傳的筆記缺少 id");
  const title = typeof row.title === "string" ? row.title : "";
  if (typeof row.body !== "string") {
    throw new OrbitaMcpError("Orbita 回傳的筆記缺少 body");
  }
  const frontmatter = flattenFrontmatter(row.frontmatter);
  return { id, title, body: row.body, frontmatter };
}

function parseOrbitaListPayload(payload: unknown): VaultListItem[] {
  const rows = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { notes?: unknown }).notes)
      ? (payload as { notes: unknown[] }).notes
      : null;
  if (!rows) {
    throw new OrbitaMcpError("Orbita 回傳的清單格式不正確");
  }
  const items: VaultListItem[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id : "";
    if (!id) continue;
    const title = typeof row.title === "string" ? row.title : "";
    const updatedAt = typeof row.updated_at === "string"
      ? row.updated_at
      : typeof row.updatedAt === "string"
        ? row.updatedAt
        : new Date().toISOString();
    items.push({ id, title, updatedAt });
  }
  return items;
}

export function vaultNoteToNoteDetail(note: VaultNote): NoteDetail {
  const updatedAt = note.frontmatter.saved_on ?? new Date().toISOString();
  const metaPatch = frontmatterToPatch(note.frontmatter);
  const kind = (metaPatch.kind ?? "note") as NoteKind;
  return {
    id: note.id,
    title: note.title,
    body: note.body,
    excerpt: note.body.slice(0, 120),
    columnKey: "inbox",
    paper: "cream",
    pinned: false,
    archived: false,
    posX: null,
    posY: null,
    width: null,
    height: null,
    sortOrder: 0,
    createdAt: updatedAt,
    updatedAt,
    kind,
    url: metaPatch.url ?? null,
    source: metaPatch.source ?? null,
    author: metaPatch.author ?? null,
    publishedOn: metaPatch.publishedOn ?? null,
    savedOn: metaPatch.savedOn ?? updatedAt,
    readStatus: metaPatch.readStatus ?? "unread",
    dueOn: metaPatch.dueOn ?? null,
    status: metaPatch.status ?? null,
    priority: metaPatch.priority ?? null,
    topic: metaPatch.topic ?? null,
    sourceUrl: metaPatch.sourceUrl ?? null,
    confidence: metaPatch.confidence ?? null,
    tags: [],
    snippet: "",
    links: [],
    backlinks: [],
  };
}

export function vaultListItemToSummary(item: VaultListItem, snippet = ""): NoteSummary {
  return {
    id: item.id,
    title: item.title,
    excerpt: "",
    columnKey: "inbox",
    paper: "cream",
    pinned: false,
    archived: false,
    posX: null,
    posY: null,
    width: null,
    height: null,
    sortOrder: 0,
    createdAt: item.updatedAt,
    updatedAt: item.updatedAt,
    kind: item.kind ?? "note",
    url: null,
    source: null,
    author: null,
    publishedOn: null,
    savedOn: item.updatedAt,
    readStatus: "unread",
    dueOn: null,
    status: null,
    priority: null,
    topic: null,
    sourceUrl: null,
    confidence: null,
    tags: [],
    snippet,
  };
}

export class OrbitaVault implements VaultStore {
  private readonly client: OrbitaMcpClient;

  constructor(client: OrbitaMcpClient = new OrbitaMcpClient()) {
    this.client = client;
  }

  async list(query: OrbitaListQuery = {}): Promise<VaultListResult> {
    const page = await this.client.listNotes({ ...query, include_frontmatter: true });
    const result: VaultListResult = { items: page.notes.map(orbitaItemToListItem) };
    if (page.next_cursor) result.nextCursor = page.next_cursor;
    return result;
  }

  async get(id: string): Promise<VaultNote> {
    const raw = await this.client.getNote(id);
    return parseOrbitaNotePayload(raw, id);
  }

  async search(query: string, topK = ORBITA_SEARCH_MAX): Promise<VaultListItem[]> {
    const q = query.trim();
    if (!q) return [];
    const capped = Math.min(topK, ORBITA_SEARCH_MAX);
    const page = await this.client.searchNotes(q, capped);
    return parseOrbitaListPayload(page);
  }

  listTickets(query: OrbitaTicketListQuery = {}): Promise<OrbitaTicketListPage> {
    return this.client.listTickets(query);
  }

  getTicket(id: string): Promise<OrbitaTicketRecord> {
    return this.client.getTicket(id);
  }

  listProjects() {
    return this.client.listProjects();
  }

  getProject(slug: string) {
    return this.client.getProject(slug);
  }

  listMemories() {
    return this.client.listMemories();
  }

  getMemory(key: string) {
    return this.client.getMemory(key);
  }

  async put(input: VaultPutInput): Promise<VaultNote> {
    const body = input.body ?? "";
    if (!body.trim()) {
      throw new StoreError(422, "Orbita 不接受空的筆記內文");
    }
    const ack = await this.client.putNote({
      id: input.id,
      title: input.title,
      body,
      frontmatter: input.frontmatter,
    });
    return this.get(ack.id);
  }

  async link(fromId: string, toId: string, rel: string): Promise<NoteDetail> {
    await this.client.linkNotes(fromId, toId, rel);
    const note = await this.get(fromId);
    return vaultNoteToNoteDetail(note);
  }

  async remove(_id: string): Promise<void> {
    throw new StoreError(501, "Orbita MCP 沒有刪除筆記的工具，無法刪除。");
  }
}

export function mapOrbitaMcpError(error: OrbitaMcpError): StoreError {
  const message = error.message;
  const lacksKey = message.includes("缺少伺服器 Orbita 設定");
  const status = lacksKey ? 503 : (error.status && error.status >= 400 && error.status < 600 ? error.status : 502);
  return new StoreError(status, message);
}