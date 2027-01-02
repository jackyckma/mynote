import type { AssistantSuggestion, ColumnKey, LinkKind, NoteKind, PaperKey, ReadStatus } from "@mynote/core";

export interface NoteSummary {
  id: string;
  title: string;
  excerpt: string;
  columnKey: ColumnKey;
  paper: PaperKey;
  pinned: boolean;
  archived: boolean;
  posX: number | null;
  posY: number | null;
  width: number | null;
  height: number | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  snippet: string;
  kind: NoteKind;
  url: string | null;
  source: string | null;
  author: string | null;
  publishedOn: string | null;
  savedOn: string;
  readStatus: ReadStatus;
  dueOn: string | null;
  status: string | null;
  priority: string | null;
  topic: string | null;
  sourceUrl: string | null;
  confidence: string | null;
}

export interface NoteLink {
  id: string;
  fromId: string;
  toId: string;
  kind: LinkKind;
  otherTitle: string;
}

export interface NoteDetail extends NoteSummary {
  body: string;
  links: NoteLink[];
  backlinks: NoteLink[];
}

export interface NotePatch {
  title?: string;
  body?: string;
  columnKey?: ColumnKey;
  paper?: PaperKey;
  pinned?: boolean;
  archived?: boolean;
  posX?: number | null;
  posY?: number | null;
  width?: number | null;
  height?: number | null;
  expectedUpdatedAt?: string;
  tags?: string[];
  kind?: NoteKind;
  url?: string | null;
  source?: string | null;
  author?: string | null;
  publishedOn?: string | null;
  savedOn?: string | null;
  readStatus?: ReadStatus;
  dueOn?: string | null;
  status?: string | null;
  priority?: string | null;
  topic?: string | null;
  sourceUrl?: string | null;
  confidence?: string | null;
}

function apiBase(): string {
  const tauri = "__TAURI_INTERNALS__" in window;
  if (!tauri) return "";
  if (location.protocol === "http:" && (location.port === "5173" || location.port === "1420")) return "";
  return "http://127.0.0.1:8787";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set("content-type", "application/json");
  const response = await fetch(`${apiBase()}${path}`, { ...init, headers });
  if (response.status === 204) return undefined as T;
  const isJson = response.headers.get("content-type")?.includes("json");
  const payload = isJson ? await response.json() : await response.text();
  if (!response.ok) {
    const message = isJson && payload && typeof payload === "object" && "error" in payload
      ? String(payload.error)
      : response.statusText;
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return payload as T;
}

export type VaultId = "local" | "orbita";

export interface OrbitaBrowseItem {
  id: string;
  title: string;
  updatedAt: string;
}

export interface OrbitaBrowseNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
}

export interface OrbitaBrowseTicketItem {
  id: string;
  title: string;
  status: string;
}

export interface OrbitaBrowseTicket {
  id: string;
  title: string;
  status: string;
  body: string;
}

export interface OrbitaBrowseProjectItem {
  slug: string;
  name: string;
  tier: string | null;
  status: string | null;
}

export interface OrbitaBrowseProject {
  slug: string;
  name: string;
  tier: string | null;
  status: string | null;
  body: string;
}

export interface OrbitaBrowseMemoryItem {
  key: string;
  updatedAt: string;
}

export interface OrbitaBrowseMemory {
  key: string;
  body: string;
  updatedAt: string | null;
}

function orbitaMemoryPath(key: string): string {
  return `/api/orbita/memories/${key.split("/").map((segment) => encodeURIComponent(segment)).join("/")}`;
}

export interface VaultListResponse {
  vaults: { id: VaultId; label: string }[];
  active: VaultId;
}

export const api = {
  vaults: () => request<VaultListResponse>("/api/vaults"),
  setActiveVault: (id: VaultId) =>
    request<{ active: VaultId }>("/api/vaults/active", { method: "PUT", body: JSON.stringify({ id }) }),
  orbitaBrowseNotes: async (
    type: "report" | "instruction",
    cursor?: string,
  ): Promise<{ items: OrbitaBrowseItem[]; nextCursor?: string }> => {
    const params = new URLSearchParams({ type });
    if (cursor) params.set("cursor", cursor);
    const response = await fetch(`${apiBase()}/api/orbita/notes?${params}`);
    if (!response.ok) {
      const isJson = response.headers.get("content-type")?.includes("json");
      const payload = isJson ? await response.json() : await response.text();
      const message = isJson && payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : response.statusText;
      throw new Error(message);
    }
    const items = (await response.json()) as { items: OrbitaBrowseItem[] };
    const nextCursor = response.headers.get("X-Orbita-Next-Cursor") ?? undefined;
    return { items: items.items, nextCursor: nextCursor || undefined };
  },
  orbitaBrowseNote: (id: string) => request<OrbitaBrowseNote>(`/api/orbita/notes/${id}`),
  orbitaBrowseTickets: async (
    cursor?: string,
  ): Promise<{ items: OrbitaBrowseTicketItem[]; nextCursor?: string }> => {
    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    const qs = params.toString();
    const response = await fetch(`${apiBase()}/api/orbita/tickets${qs ? `?${qs}` : ""}`);
    if (!response.ok) {
      const isJson = response.headers.get("content-type")?.includes("json");
      const payload = isJson ? await response.json() : await response.text();
      const message = isJson && payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : response.statusText;
      throw new Error(message);
    }
    const items = (await response.json()) as { items: OrbitaBrowseTicketItem[] };
    const nextCursor = response.headers.get("X-Orbita-Next-Cursor") ?? undefined;
    return { items: items.items, nextCursor: nextCursor || undefined };
  },
  orbitaBrowseTicket: (id: string) => request<OrbitaBrowseTicket>(`/api/orbita/tickets/${id}`),
  orbitaBrowseProjects: () => request<{ items: OrbitaBrowseProjectItem[] }>("/api/orbita/projects"),
  orbitaBrowseProject: (slug: string) =>
    request<OrbitaBrowseProject>(`/api/orbita/projects/${encodeURIComponent(slug)}`),
  orbitaBrowseMemories: () => request<{ items: OrbitaBrowseMemoryItem[] }>("/api/orbita/memories"),
  orbitaBrowseMemory: (key: string) => request<OrbitaBrowseMemory>(orbitaMemoryPath(key)),
  notes: async (query: {
    q?: string;
    tag?: string;
    archived?: boolean;
    kind?: NoteKind;
    type?: string;
    cursor?: string;
  } = {}): Promise<{ notes: NoteSummary[]; nextCursor?: string }> => {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    if (query.tag) params.set("tag", query.tag);
    if (query.kind) params.set("kind", query.kind);
    if (query.type) params.set("type", query.type);
    if (query.cursor) params.set("cursor", query.cursor);
    if (query.archived) params.set("archived", "1");
    const suffix = params.toString() ? `?${params}` : "";
    const headers = new Headers();
    const response = await fetch(`${apiBase()}/api/notes${suffix}`, { headers });
    if (!response.ok) {
      const isJson = response.headers.get("content-type")?.includes("json");
      const payload = isJson ? await response.json() : await response.text();
      const message = isJson && payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : response.statusText;
      const error = new Error(message) as Error & { status?: number };
      error.status = response.status;
      throw error;
    }
    const notes = (await response.json()) as NoteSummary[];
    const nextCursor = response.headers.get("X-Orbita-Next-Cursor") ?? undefined;
    return { notes, nextCursor: nextCursor || undefined };
  },
  note: (id: string) => request<NoteDetail>(`/api/notes/${id}`),
  create: (body: NotePatch) => request<NoteDetail>("/api/notes", { method: "POST", body: JSON.stringify(body) }),
  /** Always creates in the local SQLite vault (used for「貼上成知識」while Orbita is selected). */
  createLocal: (body: NotePatch) =>
    request<NoteDetail>("/api/notes?vault=local", { method: "POST", body: JSON.stringify(body) }),
  patch: (id: string, body: NotePatch) => request<NoteDetail>(`/api/notes/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => request<void>(`/api/notes/${id}`, { method: "DELETE" }),
  sendToOrbita: (id: string) =>
    request<NoteDetail>(`/api/notes/${id}/send-to-orbita`, { method: "POST" }),
  addTag: (id: string, name: string) => request<NoteDetail>(`/api/notes/${id}/tags`, { method: "POST", body: JSON.stringify({ name }) }),
  removeTag: (id: string, name: string) => request<NoteDetail>(`/api/notes/${id}/tags/${encodeURIComponent(name)}`, { method: "DELETE" }),
  addLink: (id: string, toId: string, kind: "related" | "references") =>
    request<NoteDetail>(`/api/notes/${id}/links`, { method: "POST", body: JSON.stringify({ toId, kind }) }),
  removeLink: (linkId: string) => request<void>(`/api/links/${linkId}`, { method: "DELETE" }),
  board: () => request<Record<ColumnKey, NoteSummary[]>>("/api/board"),
  settings: () => request<{ agentCommand: string }>("/api/settings"),
  saveSettings: (agentCommand: string) => request<{ agentCommand: string }>("/api/settings", { method: "PUT", body: JSON.stringify({ agentCommand }) }),
  agentEdit: (id: string) => request<NoteDetail>("/api/agent/edit", { method: "POST", body: JSON.stringify({ id }) }),
  assistantSuggest: (id: string) =>
    request<AssistantSuggestion>("/api/assistant/suggest", { method: "POST", body: JSON.stringify({ id }) }),
};

export async function downloadExport(): Promise<void> {
  const response = await fetch(`${apiBase()}/api/export.zip`);
  if (!response.ok) throw new Error("匯出失敗");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "mynote-export.zip";
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function openSticky(id: string, title: string): Promise<void> {
  if ("__TAURI_INTERNALS__" in window) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_sticky", { id, title });
    return;
  }
  const features = "popup=yes,width=390,height=540";
  window.open(`${location.origin}${location.pathname}#/sticky/${id}`, `sticky-${id}`, features);
}

export function downloadNoteFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
