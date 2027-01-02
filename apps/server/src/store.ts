import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  deriveSource,
  exportFilename,
  extractWikilinks,
  isColumn,
  isKind,
  isManualLinkKind,
  isPaper,
  isReadStatus,
  parseNoteFile,
  serializeNoteFile,
  type ColumnKey,
  type LinkKind,
  type NoteFile,
  type NoteKind,
  type PaperKey,
  type ReadStatus,
} from "@mynote/core";

export class StoreError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface NoteLinkView {
  id: string;
  fromId: string;
  toId: string;
  kind: LinkKind;
  otherTitle: string;
}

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
  tags: string[];
  snippet: string;
}

export interface NoteDetail extends NoteSummary {
  body: string;
  links: NoteLinkView[];
  backlinks: NoteLinkView[];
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
  sortOrder?: number;
  expectedUpdatedAt?: string;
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
  tags?: string[];
}

export interface ExportedFile {
  filename: string;
  content: string;
}

interface NoteRow {
  id: string;
  title: string;
  body: string;
  column_key: string;
  paper: string;
  pinned: number;
  archived: number;
  pos_x: number | null;
  pos_y: number | null;
  width: number | null;
  height: number | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  kind: string;
  url: string | null;
  source: string | null;
  author: string | null;
  published_on: string | null;
  saved_on: string | null;
  read_status: string;
  due_on: string | null;
  status: string | null;
  priority: string | null;
  topic: string | null;
  source_url: string | null;
  confidence: string | null;
}

const SEED = [
  {
    id: "33333333-3333-4333-8333-333333333333",
    title: "第二張",
    column: "later" as const,
    paper: "sage" as const,
    tags: ["索引"],
    posX: 210,
    posY: 280,
    body: "這張紙被另一則筆記用 `[[第二張]]` 指過來。\n\n連結存在資料庫裡，不依賴資料夾。\n",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    title: "今天的紙",
    column: "now" as const,
    paper: "butter" as const,
    tags: ["今日"],
    posX: 390,
    posY: 48,
    body: "## 待辦\n\n- [ ] 在來源與預覽之間切換\n- [ ] 把這張拖到看板上\n- [x] 打開 MyNote\n",
  },
  {
    id: "11111111-1111-4111-8111-111111111111",
    title: "歡迎寫在自己的紙上",
    column: "inbox" as const,
    paper: "blush" as const,
    tags: ["入門"],
    posX: 36,
    posY: 28,
    pinned: true,
    body: "筆記住在內部資料庫。想帶走時，再匯出成 Markdown。\n\n用 `[[第二張]]` 連到另一張紙。看板看的是這些筆記坐在哪一欄，預覽則會畫出 Mermaid。\n\n```mermaid\nflowchart LR\n  書寫[書寫] --> 看板[看板]\n  書寫 --> 桌面[桌面便條]\n  書寫 --> 代理[CLI / API]\n```\n",
  },
];

export function resolveDbPath(): string {
  if (process.env.MYNOTE_DB) return process.env.MYNOTE_DB;
  if (process.platform === "win32") return path.join(process.env.APPDATA || homedir(), "MyNote", "mynote.sqlite");
  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", "MyNote", "mynote.sqlite");
  }
  const base = process.env.XDG_DATA_HOME || path.join(homedir(), ".local", "share");
  return path.join(base, "mynote", "mynote.sqlite");
}

function excerpt(body: string): string {
  const withoutFences = body.replace(/```[\s\S]*?```/g, " ");
  const flat = withoutFences.replace(/^#{1,6}\s+/gm, "").replace(/\s+/g, " ").trim();
  return flat.length > 140 ? `${flat.slice(0, 140)}…` : flat;
}

function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function plainSnippet(title: string, body: string, query: string): string {
  const haystack = `${title}\n${body}`;
  const index = haystack.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return "";
  const start = Math.max(0, index - 24);
  const end = Math.min(haystack.length, index + query.length + 24);
  return haystack.slice(start, end).replace(/\s+/g, " ").trim();
}

export class NoteStore {
  private transactionDepth = 0;
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  static open(file = resolveDbPath(), options: { seed?: boolean } = {}): NoteStore {
    if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        column_key TEXT NOT NULL,
        paper TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        pos_x REAL,
        pos_y REAL,
        width REAL,
        height REAL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS note_tags (
        note_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        PRIMARY KEY (note_id, tag_id),
        FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
        FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS note_links (
        id TEXT PRIMARY KEY,
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (from_id, to_id, kind),
        FOREIGN KEY (from_id) REFERENCES notes(id) ON DELETE CASCADE,
        FOREIGN KEY (to_id) REFERENCES notes(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        note_id UNINDEXED,
        title,
        body,
        tokenize = 'trigram'
      );
      CREATE TRIGGER IF NOT EXISTS notes_fts_insert AFTER INSERT ON notes BEGIN
        INSERT INTO notes_fts(note_id, title, body) VALUES (new.id, new.title, new.body);
      END;
      CREATE TRIGGER IF NOT EXISTS notes_fts_delete AFTER DELETE ON notes BEGIN
        DELETE FROM notes_fts WHERE note_id = old.id;
      END;
      CREATE TRIGGER IF NOT EXISTS notes_fts_update AFTER UPDATE ON notes BEGIN
        DELETE FROM notes_fts WHERE note_id = old.id;
        INSERT INTO notes_fts(note_id, title, body) VALUES (new.id, new.title, new.body);
      END;
      INSERT INTO notes_fts(note_id, title, body)
      SELECT id, title, body FROM notes
      WHERE id NOT IN (SELECT note_id FROM notes_fts);
    `);
    migrateNoteMetadataColumns(db);
    const store = new NoteStore(db);
    if (options.seed !== false && store.count() === 0) store.seed();
    return store;
  }

  close(): void {
    this.db.close();
  }

  count(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM notes").get() as { n: number };
    return Number(row.n);
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  setSetting(key: string, value: string): void {
    this.db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
  }

  getActiveVault(): string {
    return this.getSetting("activeVault") ?? "local";
  }

  setActiveVault(id: string): void {
    this.setSetting("activeVault", id);
  }

  list(query: { q?: string; tag?: string; archived?: boolean; kind?: NoteKind } = {}): NoteSummary[] {
    const q = query.q?.trim() ?? "";
    const tag = query.tag?.trim() ?? "";
    const kind = query.kind ?? "";
    const snippets = q ? this.ftsSnippets(q) : new Map<string, string>();
    const useFts = snippets.size > 0;
    const rows = useFts
      ? this.db.prepare(`
          SELECT DISTINCT n.*
          FROM notes n
          LEFT JOIN note_tags nt ON nt.note_id = n.id
          LEFT JOIN tags t ON t.id = nt.tag_id
          WHERE (? = 1 OR n.archived = 0)
            AND n.id IN (${[...snippets.keys()].map(() => "?").join(", ")})
            AND (? = '' OR t.name = ?)
            AND (? = '' OR n.kind = ?)
          ORDER BY n.pinned DESC, n.updated_at DESC
        `).all(query.archived ? 1 : 0, ...snippets.keys(), tag, tag, kind, kind) as unknown as NoteRow[]
      : this.db.prepare(`
          SELECT DISTINCT n.*
          FROM notes n
          LEFT JOIN note_tags nt ON nt.note_id = n.id
          LEFT JOIN tags t ON t.id = nt.tag_id
          WHERE (? = 1 OR n.archived = 0)
            AND (? = '' OR n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\')
            AND (? = '' OR t.name = ?)
            AND (? = '' OR n.kind = ?)
          ORDER BY n.pinned DESC, n.updated_at DESC
        `).all(query.archived ? 1 : 0, q, likePattern(q), likePattern(q), tag, tag, kind, kind) as unknown as NoteRow[];
    return rows.map((row) => this.summarize(row, snippets.get(row.id) || (q ? plainSnippet(row.title, row.body, q) : "")));
  }

  board(): Record<ColumnKey, NoteSummary[]> {
    const grouped: Record<ColumnKey, NoteSummary[]> = { inbox: [], now: [], later: [], done: [] };
    const rows = this.db.prepare(`
      SELECT * FROM notes WHERE archived = 0
      ORDER BY sort_order ASC, updated_at DESC
    `).all() as unknown as NoteRow[];
    for (const row of rows) {
      const summary = this.summarize(row);
      grouped[summary.columnKey].push(summary);
    }
    return grouped;
  }

  get(id: string): NoteDetail {
    const row = this.row(id);
    return { ...this.summarize(row), body: row.body, links: this.linksFrom(id), backlinks: this.linksTo(id) };
  }

  create(input: {
    id?: string;
    title?: string;
    body?: string;
    columnKey?: ColumnKey;
    paper?: PaperKey;
    tags?: string[];
    pinned?: boolean;
    posX?: number | null;
    posY?: number | null;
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
  }): NoteDetail {
    const now = new Date().toISOString();
    const id = cleanId(input.id) ?? randomUUID();
    if (this.db.prepare("SELECT id FROM notes WHERE id = ?").get(id)) {
      throw new StoreError(409, "這個識別碼已經有筆記");
    }
    const title = (input.title ?? "").trim() || "未命名";
    const body = input.body ?? "";
    const columnKey = input.columnKey ?? "inbox";
    const paper = input.paper ?? "cream";
    if (!isColumn(columnKey) || !isPaper(paper)) throw new StoreError(400, "欄位或紙色不正確");
    const kind = input.kind ?? "note";
    if (!isKind(kind)) throw new StoreError(400, "筆記類型不正確");
    const readStatus = input.readStatus ?? "unread";
    if (!isReadStatus(readStatus)) throw new StoreError(400, "閱讀狀態不正確");
    const savedOn = resolveSavedOnForCreate(input.savedOn, now);
    const url = nullableStoredText(input.url);
    const author = nullableStoredText(input.author);
    const publishedOn = resolveOptionalDate(input.publishedOn, "發佈日期");
    const dueOn = resolveOptionalDate(input.dueOn, "到期日");
    const source = resolveSourceForCreate(input, url);
    const status = nullableStoredText(input.status);
    const priority = nullableStoredText(input.priority);
    const topic = nullableStoredText(input.topic);
    const sourceUrl = nullableStoredText(input.sourceUrl);
    const confidence = nullableStoredText(input.confidence);
    const sort = this.nextSort(columnKey);
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO notes (
          id, title, body, column_key, paper, pinned, archived,
          pos_x, pos_y, width, height, sort_order, created_at, updated_at,
          kind, url, source, author, published_on, saved_on, read_status,
          due_on, status, priority, topic, source_url, confidence
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        title,
        body,
        columnKey,
        paper,
        input.pinned ? 1 : 0,
        input.posX ?? null,
        input.posY ?? null,
        sort,
        now,
        now,
        kind,
        url,
        source,
        author,
        publishedOn,
        savedOn,
        readStatus,
        dueOn,
        status,
        priority,
        topic,
        sourceUrl,
        confidence,
      );
      this.replaceTags(id, input.tags ?? []);
      this.syncWikilinks(id, body, now);
    });
    return this.get(id);
  }

  update(id: string, patch: NotePatch): NoteDetail {
    const current = this.row(id);
    if (patch.expectedUpdatedAt && patch.expectedUpdatedAt !== current.updated_at) {
      throw new StoreError(409, "這則筆記剛剛被改過。請重新載入。");
    }
    const now = new Date().toISOString();
    const title = patch.title === undefined ? current.title : patch.title.trim() || "未命名";
    const body = patch.body === undefined ? current.body : patch.body;
    const columnKey = patch.columnKey ?? (current.column_key as ColumnKey);
    const paper = patch.paper ?? (current.paper as PaperKey);
    if (!isColumn(columnKey) || !isPaper(paper)) throw new StoreError(400, "欄位或紙色不正確");
    const sortOrder = patch.sortOrder ?? (patch.columnKey && patch.columnKey !== current.column_key
      ? this.nextSort(columnKey)
      : current.sort_order);
    const kind = patch.kind === undefined ? (current.kind as NoteKind) : patch.kind;
    if (!isKind(kind)) throw new StoreError(400, "筆記類型不正確");
    const readStatus = patch.readStatus === undefined ? (current.read_status as ReadStatus) : patch.readStatus;
    if (!isReadStatus(readStatus)) throw new StoreError(400, "閱讀狀態不正確");
    const url = patch.url === undefined ? current.url : nullableStoredText(patch.url);
    const author = patch.author === undefined ? current.author : nullableStoredText(patch.author);
    const publishedOn = patch.publishedOn === undefined
      ? current.published_on
      : resolveOptionalDate(patch.publishedOn, "發佈日期");
    const savedOn = resolveSavedOnForUpdate(patch.savedOn, current, savedOnFromCreatedAt(current.created_at));
    const source = resolveSourceForUpdate(patch, current, url);
    const dueOn = patch.dueOn === undefined ? current.due_on : resolveOptionalDate(patch.dueOn, "到期日");
    const status = patch.status === undefined ? current.status : nullableStoredText(patch.status);
    const priority = patch.priority === undefined ? current.priority : nullableStoredText(patch.priority);
    const topic = patch.topic === undefined ? current.topic : nullableStoredText(patch.topic);
    const sourceUrl = patch.sourceUrl === undefined ? current.source_url : nullableStoredText(patch.sourceUrl);
    const confidence = patch.confidence === undefined ? current.confidence : nullableStoredText(patch.confidence);
    this.transaction(() => {
      this.db.prepare(`
        UPDATE notes SET
          title = ?, body = ?, column_key = ?, paper = ?, pinned = ?, archived = ?,
          pos_x = ?, pos_y = ?, width = ?, height = ?, sort_order = ?, updated_at = ?,
          kind = ?, url = ?, source = ?, author = ?, published_on = ?, saved_on = ?, read_status = ?,
          due_on = ?, status = ?, priority = ?, topic = ?, source_url = ?, confidence = ?
        WHERE id = ?
      `).run(
        title,
        body,
        columnKey,
        paper,
        patch.pinned === undefined ? current.pinned : patch.pinned ? 1 : 0,
        patch.archived === undefined ? current.archived : patch.archived ? 1 : 0,
        patch.posX === undefined ? current.pos_x : patch.posX,
        patch.posY === undefined ? current.pos_y : patch.posY,
        patch.width === undefined ? current.width : patch.width,
        patch.height === undefined ? current.height : patch.height,
        sortOrder,
        now,
        kind,
        url,
        source,
        author,
        publishedOn,
        savedOn,
        readStatus,
        dueOn,
        status,
        priority,
        topic,
        sourceUrl,
        confidence,
        id,
      );
      if (patch.body !== undefined) this.syncWikilinks(id, body, now);
      if (patch.tags !== undefined) this.replaceTags(id, patch.tags);
    });
    return this.get(id);
  }

  remove(id: string): void {
    this.row(id);
    this.db.prepare("DELETE FROM notes WHERE id = ?").run(id);
    this.db.prepare(`
      DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM note_tags)
    `).run();
  }

  addTag(id: string, name: string): NoteDetail {
    this.row(id);
    const tag = name.trim();
    if (!tag) throw new StoreError(400, "標籤是空的");
    this.transaction(() => this.attachTag(id, tag));
    return this.get(id);
  }

  removeTag(id: string, name: string): NoteDetail {
    this.row(id);
    this.db.prepare(`
      DELETE FROM note_tags WHERE note_id = ? AND tag_id IN (SELECT id FROM tags WHERE name = ?)
    `).run(id, name);
    this.db.prepare("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM note_tags)").run();
    return this.get(id);
  }

  addLink(fromId: string, toId: string, kind: string): NoteDetail {
    if (!isManualLinkKind(kind)) throw new StoreError(400, "連結類型只能是 related 或 references");
    if (fromId === toId) throw new StoreError(400, "筆記不能連結自己");
    this.row(fromId);
    this.row(toId);
    this.db.prepare(`
      INSERT OR IGNORE INTO note_links (id, from_id, to_id, kind, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(randomUUID(), fromId, toId, kind, new Date().toISOString());
    return this.get(fromId);
  }

  removeLink(linkId: string): void {
    const result = this.db.prepare("DELETE FROM note_links WHERE id = ?").run(linkId);
    if (Number(result.changes) === 0) throw new StoreError(404, "找不到這條連結");
  }

  exportAll(): ExportedFile[] {
    return this.list({ archived: true }).map((summary) => {
      const note = this.get(summary.id);
      return {
        filename: exportFilename(note.title, note.id),
        content: serializeNoteFile(this.toFile(note)),
      };
    });
  }

  importTexts(texts: string[], options?: { expectedById?: Record<string, string> }): { ids: string[]; warnings: string[] } {
    const warnings: string[] = [];
    const ids: string[] = [];
    const parsed: ReturnType<typeof parseNoteFile>[] = [];
    this.transaction(() => {
      for (const text of texts) {
        const file = parseNoteFile(text);
        parsed.push(file);
        ids.push(this.upsertFile(file, expectedStamp(file.id, options?.expectedById)));
      }
      for (const file of parsed) {
        const fromId = cleanId(file.id);
        if (!fromId) continue;
        for (const link of file.links) {
          const target = this.db.prepare("SELECT id FROM notes WHERE id = ?").get(link.to);
          if (!target) {
            warnings.push(`略過尚未存在的連結 ${link.to}`);
            continue;
          }
          this.db.prepare(`
            INSERT OR IGNORE INTO note_links (id, from_id, to_id, kind, created_at)
            VALUES (?, ?, ?, ?, ?)
          `).run(randomUUID(), fromId, link.to, link.kind, new Date().toISOString());
        }
      }
      for (const id of ids) {
        const row = this.row(id);
        this.syncWikilinks(id, row.body, new Date().toISOString());
      }
    });
    return { ids, warnings };
  }

  private upsertFile(file: NoteFile, expectedUpdatedAt?: string): string {
    const existingId = cleanId(file.id);
    const found = existingId
      ? this.db.prepare("SELECT id FROM notes WHERE id = ?").get(existingId) as { id: string } | undefined
      : undefined;
    if (found) {
      this.update(found.id, {
        title: file.title,
        body: file.body,
        columnKey: file.columnKey,
        paper: file.paper,
        pinned: file.pinned,
        expectedUpdatedAt,
        ...metadataPatchFromFile(file),
      });
      this.replaceTags(found.id, file.tags);
      return found.id;
    }
    const created = this.create({
      id: existingId,
      title: file.title,
      body: file.body,
      columnKey: file.columnKey,
      paper: file.paper,
      tags: file.tags,
      pinned: file.pinned,
      ...metadataPatchFromFile(file),
    });
    return created.id;
  }

  private toFile(note: NoteDetail): NoteFile {
    const file: NoteFile = {
      id: note.id,
      title: note.title,
      body: note.body,
      columnKey: note.columnKey,
      paper: note.paper,
      tags: note.tags,
      pinned: note.pinned,
      kind: note.kind,
      links: note.links.flatMap((link) => (
        link.kind === "wikilink" ? [] : [{ to: link.toId, kind: link.kind }]
      )),
    };
    if (note.url) file.url = note.url;
    if (note.source) file.source = note.source;
    if (note.author) file.author = note.author;
    if (note.publishedOn) file.publishedOn = note.publishedOn;
    if (note.savedOn) file.savedOn = note.savedOn;
    if (note.readStatus) file.readStatus = note.readStatus;
    if (note.dueOn) file.dueOn = note.dueOn;
    if (note.status) file.status = note.status;
    if (note.priority) file.priority = note.priority;
    if (note.topic) file.topic = note.topic;
    if (note.sourceUrl) file.sourceUrl = note.sourceUrl;
    if (note.confidence) file.confidence = note.confidence;
    return file;
  }

  private seed(): void {
    for (const note of SEED) {
      this.create({
        id: note.id,
        title: note.title,
        body: note.body,
        columnKey: note.column,
        paper: note.paper,
        tags: note.tags,
        pinned: "pinned" in note ? note.pinned : false,
        posX: note.posX,
        posY: note.posY,
      });
    }
  }

  private ftsSnippets(query: string): Map<string, string> {
    const phrase = `"${query.replaceAll('"', '""')}"`;
    try {
      const rows = this.db.prepare(`
        SELECT note_id,
          snippet(notes_fts, 2, '«', '»', '…', 18) AS body_snippet,
          snippet(notes_fts, 1, '«', '»', '…', 12) AS title_snippet
        FROM notes_fts
        WHERE notes_fts MATCH ?
      `).all(phrase) as { note_id: string; body_snippet: string; title_snippet: string }[];
      const needle = query.toLowerCase();
      const snippets = new Map<string, string>();
      for (const row of rows) {
        const chosen = [row.body_snippet, row.title_snippet].find((item) => item.toLowerCase().includes(needle))
          ?? row.body_snippet
          ?? "";
        snippets.set(row.note_id, chosen);
      }
      return snippets;
    } catch (error) {
      console.error(error);
      return new Map();
    }
  }

  private summarize(row: NoteRow, snippet = ""): NoteSummary {
    return {
      id: row.id,
      title: row.title,
      excerpt: excerpt(row.body),
      snippet,
      columnKey: isColumn(row.column_key) ? row.column_key : "inbox",
      paper: isPaper(row.paper) ? row.paper : "cream",
      pinned: Boolean(row.pinned),
      archived: Boolean(row.archived),
      posX: row.pos_x,
      posY: row.pos_y,
      width: row.width,
      height: row.height,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      kind: isKind(row.kind) ? row.kind : "note",
      url: row.url,
      source: row.source,
      author: row.author,
      publishedOn: row.published_on,
      savedOn: row.saved_on ?? savedOnFromCreatedAt(row.created_at),
      readStatus: isReadStatus(row.read_status) ? row.read_status : "unread",
      dueOn: row.due_on ?? null,
      status: row.status ?? null,
      priority: row.priority ?? null,
      topic: row.topic ?? null,
      sourceUrl: row.source_url ?? null,
      confidence: row.confidence ?? null,
      tags: this.tagsOf(row.id),
    };
  }

  private row(id: string): NoteRow {
    const row = this.db.prepare("SELECT * FROM notes WHERE id = ?").get(id) as NoteRow | undefined;
    if (!row) throw new StoreError(404, "找不到這則筆記");
    return row;
  }

  private tagsOf(id: string): string[] {
    const rows = this.db.prepare(`
      SELECT t.name AS name FROM tags t
      JOIN note_tags nt ON nt.tag_id = t.id
      WHERE nt.note_id = ?
      ORDER BY t.name
    `).all(id) as { name: string }[];
    return rows.map((row) => row.name);
  }

  private linksFrom(id: string): NoteLinkView[] {
    const rows = this.db.prepare(`
      SELECT l.id, l.from_id, l.to_id, l.kind, n.title AS title
      FROM note_links l JOIN notes n ON n.id = l.to_id
      WHERE l.from_id = ?
      ORDER BY l.kind, n.title
    `).all(id) as { id: string; from_id: string; to_id: string; kind: LinkKind; title: string }[];
    return rows.map((row) => ({
      id: row.id,
      fromId: row.from_id,
      toId: row.to_id,
      kind: row.kind,
      otherTitle: row.title,
    }));
  }

  private linksTo(id: string): NoteLinkView[] {
    const rows = this.db.prepare(`
      SELECT l.id, l.from_id, l.to_id, l.kind, n.title AS title
      FROM note_links l JOIN notes n ON n.id = l.from_id
      WHERE l.to_id = ?
      ORDER BY l.kind, n.title
    `).all(id) as { id: string; from_id: string; to_id: string; kind: LinkKind; title: string }[];
    return rows.map((row) => ({
      id: row.id,
      fromId: row.from_id,
      toId: row.to_id,
      kind: row.kind,
      otherTitle: row.title,
    }));
  }

  private replaceTags(noteId: string, names: string[]): void {
    this.db.prepare("DELETE FROM note_tags WHERE note_id = ?").run(noteId);
    for (const name of names) {
      const trimmed = name.trim();
      if (trimmed) this.attachTag(noteId, trimmed);
    }
    this.db.prepare("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM note_tags)").run();
  }

  private attachTag(noteId: string, name: string): void {
    const found = this.db.prepare("SELECT id FROM tags WHERE name = ?").get(name) as { id: string } | undefined;
    const tagId = found?.id ?? randomUUID();
    if (!found) this.db.prepare("INSERT INTO tags (id, name) VALUES (?, ?)").run(tagId, name);
    this.db.prepare("INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)").run(noteId, tagId);
  }

  private syncWikilinks(noteId: string, body: string, now: string): void {
    this.db.prepare("DELETE FROM note_links WHERE from_id = ? AND kind = 'wikilink'").run(noteId);
    for (const title of extractWikilinks(body)) {
      const target = this.db.prepare(`
        SELECT id FROM notes WHERE title = ? AND id != ? ORDER BY updated_at DESC LIMIT 1
      `).get(title, noteId) as { id: string } | undefined;
      if (!target) continue;
      this.db.prepare(`
        INSERT OR IGNORE INTO note_links (id, from_id, to_id, kind, created_at) VALUES (?, ?, ?, 'wikilink', ?)
      `).run(randomUUID(), noteId, target.id, now);
    }
  }

  private nextSort(column: ColumnKey): number {
    const row = this.db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS n FROM notes WHERE column_key = ?").get(column) as { n: number };
    return Number(row.n) + 1;
  }

  private transaction(work: () => void): void {
    const outer = this.transactionDepth === 0;
    this.transactionDepth += 1;
    if (outer) this.db.exec("BEGIN");
    try {
      work();
      if (outer) this.db.exec("COMMIT");
    } catch (error) {
      if (outer) this.db.exec("ROLLBACK");
      throw error;
    } finally {
      this.transactionDepth -= 1;
    }
  }
}

function metadataPatchFromFile(file: NoteFile): NotePatch {
  const patch: NotePatch = {};
  if (file.kind !== undefined) patch.kind = file.kind;
  if (file.url !== undefined) patch.url = file.url;
  if (file.source !== undefined) patch.source = file.source;
  if (file.author !== undefined) patch.author = file.author;
  if (file.publishedOn !== undefined) patch.publishedOn = file.publishedOn;
  if (file.savedOn !== undefined) patch.savedOn = file.savedOn;
  if (file.readStatus !== undefined) patch.readStatus = file.readStatus;
  if (file.dueOn !== undefined) patch.dueOn = file.dueOn;
  if (file.status !== undefined) patch.status = file.status;
  if (file.priority !== undefined) patch.priority = file.priority;
  if (file.topic !== undefined) patch.topic = file.topic;
  if (file.sourceUrl !== undefined) patch.sourceUrl = file.sourceUrl;
  if (file.confidence !== undefined) patch.confidence = file.confidence;
  return patch;
}

function expectedStamp(id: string | undefined, stamps: Record<string, string> | undefined): string | undefined {
  if (!id || !stamps) return undefined;
  return stamps[id] ?? stamps[cleanId(id) ?? ""];
}

function cleanId(id: string | undefined): string | undefined {
  if (!id) return undefined;
  return /^[A-Za-z0-9-]{8,80}$/.test(id) ? id : undefined;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function savedOnFromCreatedAt(createdAt: string): string {
  return createdAt.slice(0, 10);
}

function nullableStoredText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function resolveOptionalDate(value: string | null | undefined, label: string): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (!DATE_ONLY.test(trimmed)) throw new StoreError(400, `${label}格式需為 YYYY-MM-DD`);
  return trimmed;
}

function resolveSavedOnForCreate(savedOn: string | null | undefined, createdAtIso: string): string {
  if (savedOn === undefined || savedOn === null) return savedOnFromCreatedAt(createdAtIso);
  const trimmed = savedOn.trim();
  if (trimmed === "") return savedOnFromCreatedAt(createdAtIso);
  if (!DATE_ONLY.test(trimmed)) throw new StoreError(400, "收藏日期格式需為 YYYY-MM-DD");
  return trimmed;
}

function resolveSavedOnForUpdate(
  savedOn: string | null | undefined,
  current: NoteRow,
  createdSavedOn: string,
): string {
  if (savedOn === undefined) return current.saved_on ?? createdSavedOn;
  if (savedOn === null) return createdSavedOn;
  const trimmed = savedOn.trim();
  if (trimmed === "") return createdSavedOn;
  if (!DATE_ONLY.test(trimmed)) throw new StoreError(400, "收藏日期格式需為 YYYY-MM-DD");
  return trimmed;
}

function resolveSourceForCreate(
  input: { source?: string | null; url?: string | null },
  url: string | null,
): string | null {
  if (input.source !== undefined) return nullableStoredText(input.source);
  if (!url) return null;
  const derived = deriveSource(url);
  return derived === "" ? null : derived;
}

function resolveSourceForUpdate(
  patch: NotePatch,
  current: NoteRow,
  url: string | null,
): string | null {
  if (patch.source !== undefined) return nullableStoredText(patch.source);
  if (!url || current.source) return current.source;
  const derived = deriveSource(url);
  return derived === "" ? null : derived;
}

function tryAlterColumn(db: DatabaseSync, sql: string): void {
  try {
    db.exec(sql);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/duplicate column/i.test(message)) throw error;
  }
}

function migrateNoteMetadataColumns(db: DatabaseSync): void {
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN kind TEXT NOT NULL DEFAULT 'note'");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN url TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN source TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN author TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN published_on TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN saved_on TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN read_status TEXT NOT NULL DEFAULT 'unread'");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN due_on TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN status TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN priority TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN topic TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN source_url TEXT");
  tryAlterColumn(db, "ALTER TABLE notes ADD COLUMN confidence TEXT");
  db.exec(`
    UPDATE notes SET kind = 'note' WHERE kind IS NULL OR trim(kind) = '';
    UPDATE notes SET read_status = 'unread' WHERE read_status IS NULL OR trim(read_status) = '';
    UPDATE notes SET saved_on = substr(created_at, 1, 10)
    WHERE saved_on IS NULL OR trim(saved_on) = '';
  `);
}
