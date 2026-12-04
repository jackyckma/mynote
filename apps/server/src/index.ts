import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve as serveHttp } from "@hono/node-server";
import type { Context } from "hono";
import { createApp } from "./app.ts";
import { NoteStore, resolveDbPath } from "./store.ts";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

export async function serve(options: { port: number; host: string }): Promise<void> {
  const dbPath = resolveDbPath();
  const store = NoteStore.open(dbPath);
  const app = createApp(store);
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist");

  app.get("*", (c) => serveSpa(c, dist));

  if (options.host !== "127.0.0.1" && options.host !== "localhost" && !process.env.MYNOTE_TOKEN) {
    console.warn("MyNote 正在非本機位址聽候，且沒有 MYNOTE_TOKEN。請先設定權杖再對網路開放。");
  }
  console.log(`MyNote 資料庫 ${dbPath}`);
  console.log(`MyNote 聽候 http://${options.host}:${options.port}`);
  serveHttp({ fetch: app.fetch, port: options.port, hostname: options.host });
}

function serveSpa(c: Context, dist: string): Response {
  if (!existsSync(dist)) return c.text("尚未建置網頁。請先執行 npm run build。", 404);
  const url = new URL(c.req.url);
  const requested = decodeURIComponent(url.pathname);
  const relative = requested === "/" ? "index.html" : requested.replace(/^\/+/, "");
  const file = path.normalize(path.join(dist, relative));
  if (file.startsWith(dist) && existsSync(file) && statSync(file).isFile()) {
    return c.body(readFileSync(file), 200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
  }
  return c.body(readFileSync(path.join(dist, "index.html")), 200, { "content-type": MIME[".html"] });
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  const port = Number(process.env.PORT ?? process.env.MYNOTE_PORT ?? 8787);
  const host = process.env.MYNOTE_HOST ?? (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
  serve({ port, host }).catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
