import type { IncomingMessage, ServerResponse } from "node:http";

export const ORBITA_MISSING_CLIENT_ID_MESSAGE = "Missing client_id (header x-orbita-client-id)";
export const ORBITA_DEFAULT_CLIENT_ID = "personal-jacky";

export function expectedOrbitaClientId(): string {
  return process.env.ORBITA_CLIENT_ID ?? ORBITA_DEFAULT_CLIENT_ID;
}

/** Returns false and writes 401 when x-orbita-client-id is absent (matches production Orbita MCP). */
export function requireOrbitaClientId(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.headers["x-orbita-client-id"]) return true;
  res.statusCode = 401;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.end(ORBITA_MISSING_CLIENT_ID_MESSAGE);
  return false;
}

export interface MockOrbitaNote {
  id: string;
  title: string | null;
  body: string;
  frontmatter: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export function jsonRpcOk(res: ServerResponse, id: number, data: unknown): void {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text: JSON.stringify(data) }] },
  }));
}

export function realNoteList(notes: MockOrbitaNote[], next_cursor?: string) {
  const payload: {
    notes: Array<{ id: string; title: string | null; updated_at: string; frontmatter?: Record<string, unknown> }>;
    next_cursor?: string;
  } = {
    notes: notes.map((note) => ({
      id: note.id,
      title: note.title,
      updated_at: note.updated_at,
      frontmatter: note.frontmatter,
    })),
  };
  if (next_cursor) payload.next_cursor = next_cursor;
  return payload;
}

export function realNoteGet(note: MockOrbitaNote) {
  return {
    id: note.id,
    client_id: "personal-jacky",
    title: note.title,
    body: note.body,
    frontmatter: note.frontmatter,
    created_at: note.created_at,
    updated_at: note.updated_at,
  };
}

export function realNoteSearch(notes: MockOrbitaNote[]) {
  return {
    notes: notes.map((note) => ({
      id: note.id,
      title: note.title,
      body: note.body,
      updated_at: note.updated_at,
    })),
    retrieval: "keyword",
    embedding: { status: "unavailable", reason: "embed_unavailable" },
  };
}

export function realNotePut(note: MockOrbitaNote) {
  return { id: note.id, title: note.title, updated_at: note.updated_at };
}

export function realNoteLink(from_id: string, to_id: string, rel: string) {
  return { from_id, to_id, rel, created_at: "2026-12-20T00:00:00.000Z" };
}