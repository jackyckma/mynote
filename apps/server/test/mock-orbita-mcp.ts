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