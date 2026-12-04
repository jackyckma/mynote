import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { serializeNoteFile } from "@mynote/core";
import { NoteStore, StoreError, type NoteDetail } from "./store.ts";

export async function editWithAgent(store: NoteStore, id: string): Promise<NoteDetail> {
  const command = (store.getSetting("agentCommand") || process.env.MYNOTE_AGENT_CMD || "").trim();
  if (!command) {
    throw new StoreError(409, "尚未設定代理指令。在設定寫入指令，或設定 MYNOTE_AGENT_CMD。可用 {{file}} 代表暫存的 Markdown。");
  }
  const note = store.get(id);
  const directory = mkdtempSync(path.join(tmpdir(), "mynote-"));
  const file = path.join(directory, "note.md");
  let keepFile = false;
  try {
    writeFileSync(file, serializeNoteFile({
      id: note.id,
      title: note.title,
      body: note.body,
      columnKey: note.columnKey,
      paper: note.paper,
      tags: note.tags,
      pinned: note.pinned,
      links: note.links.flatMap((link) => (
        link.kind === "wikilink" ? [] : [{ to: link.toId, kind: link.kind }]
      )),
    }));
    const rendered = command.replaceAll("{{file}}", file);
    await runCommand(rendered, file);
    try {
      const latest = store.get(id);
      if (latest.updatedAt !== note.updatedAt) {
        throw new StoreError(409, "conflict");
      }
      const imported = store.importTexts([readFileSync(file, "utf8")], {
        expectedById: { [id]: note.updatedAt },
      });
      return store.get(imported.ids[0] ?? id);
    } catch (error) {
      if (error instanceof StoreError && error.status === 409) {
        keepFile = true;
        throw new StoreError(409, `這則筆記在代理工作時被改過，沒有覆蓋。代理結果留在 ${file}`);
      }
      throw error;
    }
  } finally {
    if (!keepFile) rmSync(directory, { recursive: true, force: true });
  }
}

function runCommand(command: string, file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      shell: true,
      env: { ...process.env, MYNOTE_FILE: file },
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new StoreError(504, "代理逾時"));
    }, 10 * 60 * 1000);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new StoreError(500, error.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new StoreError(422, stderr.trim() || `代理結束代碼 ${code}`));
    });
  });
}
