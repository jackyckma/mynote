import type { NoteKind, ReadStatus } from "@mynote/core";
import { NoteStore, type NoteDetail, type NotePatch, type NoteSummary } from "./store.ts";

export interface VaultListItem {
  id: string;
  title: string;
  updatedAt: string;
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
  list(): VaultListItem[];
  get(id: string): VaultNote;
  search(query: string, topK?: number): VaultListItem[];
  put(input: VaultPutInput): VaultNote;
  link(fromId: string, toId: string, rel: string): NoteDetail;
  remove(id: string): void;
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

  list(): VaultListItem[] {
    return this.store.list({ archived: true }).map(toListItem);
  }

  get(id: string): VaultNote {
    const detail = this.store.get(id);
    return {
      id: detail.id,
      title: detail.title,
      body: detail.body,
      frontmatter: detailToFrontmatter(detail),
    };
  }

  search(query: string, topK = 20): VaultListItem[] {
    const q = query.trim();
    if (!q) return [];
    return this.store.list({ q, archived: true })
      .slice(0, topK)
      .map(toListItem);
  }

  put(input: VaultPutInput): VaultNote {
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

  link(fromId: string, toId: string, rel: string): NoteDetail {
    return this.store.addLink(fromId, toId, rel);
  }

  remove(id: string): void {
    this.store.remove(id);
  }
}