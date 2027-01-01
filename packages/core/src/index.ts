export type ColumnKey = "inbox" | "now" | "later" | "done";
export type PaperKey = "cream" | "blush" | "sage" | "mist" | "butter";
export type LinkKind = "related" | "references" | "wikilink";

export const COLUMNS: { key: ColumnKey; label: string }[] = [
  { key: "inbox", label: "收件" },
  { key: "now", label: "現在" },
  { key: "later", label: "之後" },
  { key: "done", label: "完成" },
];

export const PAPERS: { key: PaperKey; label: string }[] = [
  { key: "cream", label: "米紙" },
  { key: "blush", label: "胭脂" },
  { key: "sage", label: "苔綠" },
  { key: "mist", label: "霧藍" },
  { key: "butter", label: "奶油" },
];

export function isColumn(value: string): value is ColumnKey {
  return COLUMNS.some((column) => column.key === value);
}

export function isPaper(value: string): value is PaperKey {
  return PAPERS.some((paper) => paper.key === value);
}

import type { NoteKind } from "@mynote/core/note-types";
export { isKind, NOTE_TYPES, type NoteKind } from "@mynote/core/note-types";

export type ReadStatus = "unread" | "reading" | "done";

export function isReadStatus(value: string): value is ReadStatus {
  return value === "unread" || value === "reading" || value === "done";
}

/** Hostname from a URL, without a leading `www.` segment; empty if missing or invalid. */
export function deriveSource(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    return new URL(trimmed).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export interface NoteDraft {
  id: string;
  title: string;
  body: string;
  columnKey: ColumnKey;
  paper: PaperKey;
  pinned: boolean;
  archived: boolean;
  posX: number | null;
  posY: number | null;
  width: number | null;
  height: number | null;
  updatedAt: string;
}

/** Keep a newer local draft when a save response belongs to another note or arrived late. */
export function reconcileNote<T extends NoteDraft>(local: T, saved: T, dirty: boolean): T | null {
  if (local.id !== saved.id) return null;
  if (!dirty) return saved;
  return {
    ...saved,
    title: local.title,
    body: local.body,
    columnKey: local.columnKey,
    paper: local.paper,
    pinned: local.pinned,
    archived: local.archived,
    posX: local.posX,
    posY: local.posY,
    width: local.width,
    height: local.height,
  };
}

const SLASH_LINES = new Map<string, string>([
  ["/mermaid", "```mermaid\nflowchart LR\n  開始[開始] --> 下一步[下一步]\n```"],
  ["/task", "- [ ] "],
  ["/quote", "> "],
]);

export function expandSlashLine(line: string): string | null {
  return SLASH_LINES.get(line.trim()) ?? null;
}

export function filterCommands<T extends { title: string }>(commands: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return commands;
  return commands.filter((command) => command.title.toLowerCase().includes(needle));
}

/** Title matches first when searching; stable within each group. */
export function rankNoteSearch<T extends { title: string }>(notes: T[], query: string): T[] {
  const needle = query.trim();
  if (!needle) return notes;
  const lowerNeedle = needle.toLowerCase();
  const titleFirst: T[] = [];
  const rest: T[] = [];
  for (const note of notes) {
    if (note.title.toLowerCase().includes(lowerNeedle)) titleFirst.push(note);
    else rest.push(note);
  }
  return [...titleFirst, ...rest];
}

/** Visible slice of a list for windowed rendering; start < 0 counts as 0; past end returns []. */
export function windowSlice<T>(items: T[], start: number, size: number): T[] {
  const from = Math.max(0, start);
  if (from >= items.length) return [];
  return items.slice(from, from + size);
}

/** Debounce ms before re-rendering Markdown preview from body length. */
export function previewDelay(bodyLength: number): number {
  return bodyLength <= 20000 ? 80 : 400;
}

export function isManualLinkKind(value: string): value is Exclude<LinkKind, "wikilink"> {
  return value === "related" || value === "references";
}

const TASK_LINE = /^(\s*[-*+]\s+)\[([ xX])\]\s?(.*)$/;

export interface TaskLine {
  line: number;
  done: boolean;
  text: string;
}

export function parseTaskLine(line: string): { done: boolean; text: string } | null {
  const match = TASK_LINE.exec(line);
  if (!match) return null;
  return { done: match[2].toLowerCase() === "x", text: match[3] };
}

export function extractTasks(markdown: string): TaskLine[] {
  return markdown.split("\n").flatMap((line, index) => {
    const task = parseTaskLine(line);
    return task ? [{ line: index, done: task.done, text: task.text }] : [];
  });
}

export function setTaskDone(markdown: string, line: number, done: boolean): string {
  const lines = markdown.split("\n");
  const current = lines[line];
  if (current === undefined) return markdown;
  const match = TASK_LINE.exec(current);
  if (!match) return markdown;
  lines[line] = `${match[1]}[${done ? "x" : " "}] ${match[3]}`;
  return lines.join("\n");
}

const WIKILINK_PATTERN = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g;

export function extractWikilinks(markdown: string): string[] {
  const found: string[] = [];
  for (const match of markdown.matchAll(WIKILINK_PATTERN)) {
    const title = match[1].trim();
    if (title && !found.includes(title)) found.push(title);
  }
  return found;
}

export type WikilinkSegment =
  | { kind: "text"; text: string }
  | { kind: "wikilink"; title: string; label: string };

function splitWikilinksInPlain(text: string): WikilinkSegment[] {
  const segments: WikilinkSegment[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(WIKILINK_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) segments.push({ kind: "text", text: text.slice(lastIndex, index) });
    const title = match[1].trim();
    const alias = match[2]?.trim();
    if (title) segments.push({ kind: "wikilink", title, label: alias || title });
    else segments.push({ kind: "text", text: match[0] });
    lastIndex = index + match[0].length;
  }
  if (lastIndex < text.length) segments.push({ kind: "text", text: text.slice(lastIndex) });
  return segments;
}

/** Split prose into text and `[[wikilink]]` spans. Leaves `inline code` and fenced blocks untouched. */
export function splitWikilinks(text: string): WikilinkSegment[] {
  const chunks = text.split(/(```[\s\S]*?```|`[^`]*`)/g);
  const segments: WikilinkSegment[] = [];
  for (const chunk of chunks) {
    if (!chunk) continue;
    if ((chunk.startsWith("```") && chunk.endsWith("```")) || (chunk.startsWith("`") && chunk.endsWith("`"))) {
      segments.push({ kind: "text", text: chunk });
      continue;
    }
    for (const segment of splitWikilinksInPlain(chunk)) segments.push(segment);
  }
  return segments;
}

/** Same title resolution as wikilink sync: newest note with that title, optionally excluding the source. */
export function noteIdForWikilinkTitle<T extends { id: string; title: string; updatedAt: string }>(
  notes: readonly T[],
  title: string,
  fromNoteId?: string,
): string | null {
  let best: T | null = null;
  for (const note of notes) {
    if (note.title !== title) continue;
    if (fromNoteId && note.id === fromNoteId) continue;
    if (!best || note.updatedAt > best.updatedAt) best = note;
  }
  return best?.id ?? null;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Safe preview HTML for one wikilink. `resolve` is false when the surface has no vault lookup. */
export function wikilinkPreviewMarkup(
  title: string,
  label: string,
  targetId: string | null,
  resolve: boolean,
): string {
  if (!resolve) return escapeHtml(`[[${label}]]`);
  if (!targetId) {
    return `<span class="wikilink-missing">[[${escapeHtml(label)}]] <small>沒有這張紙</small></span>`;
  }
  return `<button type="button" class="wikilink" data-wikilink="${escapeHtml(title)}">${escapeHtml(label)}</button>`;
}

export type NoteBlock =
  | { type: "markdown"; text: string }
  | { type: "task"; line: number; done: boolean; text: string }
  | { type: "mermaid"; text: string };

export function segmentNote(markdown: string): NoteBlock[] {
  const lines = markdown.split("\n");
  const blocks: NoteBlock[] = [];
  const buffer: string[] = [];
  const flush = () => {
    if (buffer.length === 0) return;
    blocks.push({ type: "markdown", text: buffer.join("\n") });
    buffer.length = 0;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^```mermaid\s*$/.test(line.trim())) {
      flush();
      const chart: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index].trim())) {
        chart.push(lines[index]);
        index += 1;
      }
      blocks.push({ type: "mermaid", text: chart.join("\n") });
      continue;
    }
    const task = parseTaskLine(line);
    if (task) {
      flush();
      blocks.push({ type: "task", line: index, done: task.done, text: task.text });
      continue;
    }
    buffer.push(line);
  }
  flush();
  return blocks;
}

export function paperTilt(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return ((hash % 50) - 25) / 12;
}

export function exportFilename(title: string, id: string): string {
  const base = title
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "note";
  return `${base}-${id.slice(0, 8)}.md`;
}

export interface NoteFileLink {
  to: string;
  kind: Exclude<LinkKind, "wikilink">;
}

export interface NoteFile {
  id?: string;
  title: string;
  body: string;
  columnKey?: ColumnKey;
  paper?: PaperKey;
  tags: string[];
  links: NoteFileLink[];
  pinned?: boolean;
  /** Original bytes when the file had no front matter. */
  plainText?: string;
  kind?: NoteKind;
  url?: string;
  source?: string;
  author?: string;
  publishedOn?: string;
  savedOn?: string;
  readStatus?: ReadStatus;
  dueOn?: string;
  status?: string;
  priority?: string;
  topic?: string;
  sourceUrl?: string;
  confidence?: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    try {
      return JSON.parse(trimmed.startsWith("'") ? `"${trimmed.slice(1, -1)}"` : trimmed) as string;
    } catch {
      return trimmed.replace(/^['"]|['"]$/g, "");
    }
  }
  return trimmed;
}

function parseTagList(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item).trim()).filter(Boolean);
      }
    } catch {
      /* fall through */
    }
  }
  return trimmed.split(",").map((item) => unquote(item)).filter(Boolean);
}

export function parseNoteFile(text: string): NoteFile {
  const source = text.replace(/^\uFEFF/, "");
  const matched = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!matched) {
    const heading = /^#\s+(.+)$/m.exec(source);
    return {
      title: heading?.[1]?.trim() || "未命名",
      body: source,
      tags: [],
      links: [],
      plainText: source,
    };
  }

  let title = "";
  let id: string | undefined;
  let columnKey: ColumnKey | undefined;
  let paper: PaperKey | undefined;
  let pinned: boolean | undefined;
  let kind: string | undefined;
  let url: string | undefined;
  let metaSource: string | undefined;
  let author: string | undefined;
  let publishedOn: string | undefined;
  let savedOn: string | undefined;
  let readStatus: string | undefined;
  let dueOn: string | undefined;
  let status: string | undefined;
  let priority: string | undefined;
  let topic: string | undefined;
  let sourceUrl: string | undefined;
  let confidence: string | undefined;
  const tags: string[] = [];
  const links: NoteFileLink[] = [];
  let pending: { to?: string; kind?: string } | null = null;
  const flushLink = () => {
    if (pending?.to && isManualLinkKind(pending.kind || "related")) {
      links.push({ to: pending.to, kind: (pending.kind as NoteFileLink["kind"]) || "related" });
    }
    pending = null;
  };

  for (const line of matched[1].split(/\r?\n/)) {
    if (/^\s+-\s+to:\s*/.test(line)) {
      flushLink();
      pending = { to: unquote(line.replace(/^\s+-\s+to:\s*/, "")) };
      continue;
    }
    if (/^\s+kind:\s*/.test(line) && pending) {
      pending.kind = unquote(line.replace(/^\s+kind:\s*/, ""));
      continue;
    }
    if (/^\s+\S/.test(line)) unsupportedFrontMatter(line);
    flushLink();
    const field = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (!field) {
      if (line.trim() !== "") unsupportedFrontMatter(line);
      continue;
    }
    const key = field[1];
    if (!FRONT_MATTER_KEYS.has(key)) unsupportedFrontMatter(line);
    if (key === "links") continue;
    const value = unquote(field[2]);
    if (key === "title") title = value;
    else if (key === "id") id = value;
    else if (key === "column" && isColumn(value)) columnKey = value;
    else if (key === "paper" && isPaper(value)) paper = value;
    else if (key === "pinned") pinned = value === "true";
    else if (key === "tags") tags.push(...parseTagList(field[2]));
    else if (key === "kind") kind = value;
    else if (key === "url") url = value;
    else if (key === "source") metaSource = value;
    else if (key === "author") author = value;
    else if (key === "published_on") publishedOn = value;
    else if (key === "saved_on") savedOn = value;
    else if (key === "read_status") readStatus = value;
    else if (key === "due_on") dueOn = value;
    else if (key === "status") status = value;
    else if (key === "priority") priority = value;
    else if (key === "topic") topic = value;
    else if (key === "source_url") sourceUrl = value;
    else if (key === "confidence") confidence = value;
  }
  flushLink();

  const body = matched[2].replace(/^\n/, "");
  if (!title) {
    const heading = /^#\s+(.+)$/m.exec(body);
    title = heading?.[1]?.trim() || "未命名";
  }
  const file: NoteFile = { title, body, tags, links };
  if (id) file.id = id;
  if (columnKey) file.columnKey = columnKey;
  if (paper) file.paper = paper;
  if (pinned !== undefined) file.pinned = pinned;
  if (kind) file.kind = kind as NoteFile["kind"];
  if (url) file.url = url;
  if (metaSource) file.source = metaSource;
  if (author) file.author = author;
  if (publishedOn) file.publishedOn = publishedOn;
  if (savedOn) file.savedOn = savedOn;
  if (readStatus) file.readStatus = readStatus as NoteFile["readStatus"];
  if (dueOn) file.dueOn = dueOn;
  if (status) file.status = status;
  if (priority) file.priority = priority;
  if (topic) file.topic = topic;
  if (sourceUrl) file.sourceUrl = sourceUrl;
  if (confidence) file.confidence = confidence;
  return file;
}

function hasMetaValue(value: string | undefined): value is string {
  return value !== undefined && value !== "";
}

const FRONT_MATTER_KEYS = new Set([
  "id",
  "title",
  "kind",
  "column",
  "paper",
  "tags",
  "pinned",
  "links",
  "url",
  "source",
  "author",
  "published_on",
  "saved_on",
  "read_status",
  "due_on",
  "status",
  "priority",
  "topic",
  "source_url",
  "confidence",
]);

function unsupportedFrontMatter(line: string): never {
  const key = /^(\S+?):\s*/.exec(line.trim())?.[1];
  if (/^\s+\S/.test(line)) throw new Error(`不支援巢狀 front matter：${key ?? line.trim()}`);
  if (key) throw new Error(`不支援的 front matter 鍵：${key}`);
  throw new Error(`不支援的 front matter 內容：${line.trim()}`);
}

function hasAnyMeta(file: NoteFile): boolean {
  return hasMetaValue(file.url)
    || hasMetaValue(file.source)
    || hasMetaValue(file.author)
    || hasMetaValue(file.publishedOn)
    || hasMetaValue(file.savedOn)
    || hasMetaValue(file.readStatus)
    || hasMetaValue(file.dueOn)
    || hasMetaValue(file.status)
    || hasMetaValue(file.priority)
    || hasMetaValue(file.topic)
    || hasMetaValue(file.sourceUrl)
    || hasMetaValue(file.confidence);
}

function isUntouchedPlainNote(file: NoteFile): boolean {
  if (file.plainText === undefined || file.plainText !== file.body) return false;
  if (file.id || file.columnKey || file.paper || file.pinned !== undefined) return false;
  if (file.kind !== undefined || file.tags.length > 0 || file.links.length > 0) return false;
  const heading = /^#\s+(.+)$/m.exec(file.body);
  const title = heading?.[1]?.trim() || "未命名";
  if (file.title !== title) return false;
  return !hasAnyMeta(file);
}

export function serializeNoteFile(file: NoteFile): string {
  if (isUntouchedPlainNote(file)) return file.body;
  const lines = ["---"];
  if (file.id) lines.push(`id: ${file.id}`);
  lines.push(`title: ${JSON.stringify(file.title)}`);
  lines.push(`kind: ${file.kind ?? "note"}`);
  if (file.columnKey) lines.push(`column: ${file.columnKey}`);
  if (file.paper) lines.push(`paper: ${file.paper}`);
  lines.push(`tags: ${JSON.stringify(file.tags)}`);
  lines.push(`pinned: ${file.pinned ? "true" : "false"}`);
  if (hasMetaValue(file.url)) lines.push(`url: ${JSON.stringify(file.url)}`);
  if (hasMetaValue(file.source)) lines.push(`source: ${JSON.stringify(file.source)}`);
  if (hasMetaValue(file.author)) lines.push(`author: ${JSON.stringify(file.author)}`);
  if (hasMetaValue(file.publishedOn)) lines.push(`published_on: ${file.publishedOn}`);
  if (hasMetaValue(file.savedOn)) lines.push(`saved_on: ${file.savedOn}`);
  if (hasMetaValue(file.readStatus)) lines.push(`read_status: ${file.readStatus}`);
  if (hasMetaValue(file.dueOn)) lines.push(`due_on: ${file.dueOn}`);
  if (hasMetaValue(file.status)) lines.push(`status: ${JSON.stringify(file.status)}`);
  if (hasMetaValue(file.priority)) lines.push(`priority: ${JSON.stringify(file.priority)}`);
  if (hasMetaValue(file.topic)) lines.push(`topic: ${JSON.stringify(file.topic)}`);
  if (hasMetaValue(file.sourceUrl)) lines.push(`source_url: ${file.sourceUrl}`);
  if (hasMetaValue(file.confidence)) lines.push(`confidence: ${JSON.stringify(file.confidence)}`);
  if (file.links.length > 0) {
    lines.push("links:");
    for (const link of file.links) {
      lines.push(`  - to: ${link.to}`);
      lines.push(`    kind: ${link.kind}`);
    }
  }
  lines.push("---", "");
  const body = file.body.replace(/^\n+/, "").replace(/\s+$/, "");
  return `${lines.join("\n")}${body ? `\n${body}\n` : ""}`;
}

function crc32(data: Uint8Array): number {
  let crc = -1;
  for (let index = 0; index < data.length; index += 1) {
    crc ^= data[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (~crc) >>> 0;
}

export function crc32Text(text: string): number {
  return crc32(new TextEncoder().encode(text));
}

export function buildStoredZip(files: { name: string; text: string }[]): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.text);
    const crc = crc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0800, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, data.length, true);
    view.setUint32(22, data.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    locals.push(local);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, end];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out;
}

export {
  applySuggestion,
  fakeAssistant,
  type AssistantInput,
  type AssistantNoteRef,
  type AssistantProvider,
  type AssistantSuggestion,
  type MutableAssistantNote,
  type SuggestionPart,
} from "@mynote/core/assistant";

export function readStoredZip(bytes: Uint8Array): { name: string; text: string }[] {
  const decoder = new TextDecoder();
  const files: { name: string; text: string }[] = [];
  let cursor = 0;
  while (cursor + 30 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + cursor, bytes.length - cursor);
    const signature = view.getUint32(0, true);
    if (signature !== 0x04034b50) break;
    const compressed = view.getUint32(18, true);
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    const name = decoder.decode(bytes.subarray(cursor + 30, cursor + 30 + nameLength));
    const start = cursor + 30 + nameLength + extraLength;
    const text = decoder.decode(bytes.subarray(start, start + compressed));
    files.push({ name, text });
    cursor = start + compressed;
  }
  return files;
}
