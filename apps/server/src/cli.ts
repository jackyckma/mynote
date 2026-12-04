#!/usr/bin/env node
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { NoteStore, StoreError, resolveDbPath } from "./store.ts";

interface Flags {
  [key: string]: string | boolean;
}

function parseArgs(argv: string[]): { positionals: string[]; flags: Flags } {
  const positionals: string[] = [];
  const flags: Flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--") {
      positionals.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) flags[key] = true;
      else {
        flags[key] = next;
        index += 1;
      }
    } else positionals.push(arg);
  }
  return { positionals, flags };
}

function flagString(flags: Flags, key: string): string | undefined {
  const value = flags[key];
  return typeof value === "string" ? value : undefined;
}

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function fail(error: unknown): never {
  const message = error instanceof StoreError ? error.message : error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
}

const HELP = `MyNote 指令

  mynote serve [--port 8787] [--host 127.0.0.1]
  mynote note list [--q 文字] [--tag 名稱] [--archived]
  mynote note get <id>
  mynote note create --title 標題 [--body 內文 | --body-file 路徑] [--column inbox] [--paper cream]
  mynote note update <id> [--title] [--body | --body-file] [--column] [--paper] [--pin true|false]
  mynote note delete <id>
  mynote tag add <id> <名稱>
  mynote tag remove <id> <名稱>
  mynote link add <from> <to> [--kind related|references]
  mynote link remove <linkId>
  mynote export --out 資料夾
  mynote import <檔案...|--dir 資料夾>
  mynote agent edit <id>
  mynote mcp
  mynote settings get
  mynote settings set agentCommand "<指令>"

資料庫：MYNOTE_DB。未設定時放在作業系統的應用資料目錄。
代理指令可用 {{file}}，也會收到環境變數 MYNOTE_FILE。
`;

async function main(): Promise<void> {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const [group, action, ...rest] = positionals;
  if (!group || group === "help" || flags.help) {
    console.log(HELP);
    return;
  }

  if (group === "serve") {
    const { serve } = await import("./index.ts");
    const port = Number(flagString(flags, "port") ?? process.env.PORT ?? 8787);
    const host = flagString(flags, "host") ?? process.env.MYNOTE_HOST ?? (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
    await serve({ port, host });
    return;
  }

  const store = NoteStore.open(resolveDbPath());
  try {
    if (group === "note" && action === "list") {
      print(store.list({
        q: flagString(flags, "q"),
        tag: flagString(flags, "tag"),
        archived: flags.archived === true,
      }));
      return;
    }
    if (group === "note" && action === "get" && rest[0]) {
      print(store.get(rest[0]));
      return;
    }
    if (group === "note" && action === "create") {
      const bodyFile = flagString(flags, "body-file");
      print(store.create({
        title: flagString(flags, "title"),
        body: bodyFile ? readFileSync(bodyFile, "utf8") : flagString(flags, "body") ?? "",
        columnKey: flagString(flags, "column") as never,
        paper: flagString(flags, "paper") as never,
      }));
      return;
    }
    if (group === "note" && action === "update" && rest[0]) {
      const bodyFile = flagString(flags, "body-file");
      const pin = flagString(flags, "pin");
      print(store.update(rest[0], {
        title: flagString(flags, "title"),
        body: bodyFile ? readFileSync(bodyFile, "utf8") : flagString(flags, "body"),
        columnKey: flagString(flags, "column") as never,
        paper: flagString(flags, "paper") as never,
        pinned: pin === undefined ? undefined : pin === "true",
        archived: flags.archive === true ? true : undefined,
      }));
      return;
    }
    if (group === "note" && action === "delete" && rest[0]) {
      store.remove(rest[0]);
      print({ deleted: rest[0] });
      return;
    }
    if (group === "tag" && action === "add" && rest[0] && rest[1]) {
      print(store.addTag(rest[0], rest[1]));
      return;
    }
    if (group === "tag" && action === "remove" && rest[0] && rest[1]) {
      print(store.removeTag(rest[0], rest[1]));
      return;
    }
    if (group === "link" && action === "add" && rest[0] && rest[1]) {
      print(store.addLink(rest[0], rest[1], flagString(flags, "kind") ?? "related"));
      return;
    }
    if (group === "link" && action === "remove" && rest[0]) {
      store.removeLink(rest[0]);
      print({ deleted: rest[0] });
      return;
    }
    if (group === "export") {
      const out = flagString(flags, "out");
      if (!out) throw new StoreError(400, "需要 --out 資料夾");
      mkdirSync(out, { recursive: true });
      const files = store.exportAll();
      for (const file of files) writeFileSync(path.join(out, file.filename), file.content);
      print({ directory: path.resolve(out), count: files.length, files: files.map((file) => file.filename) });
      return;
    }
    if (group === "import") {
      const dir = flagString(flags, "dir");
      const files = dir
        ? readdirSync(dir).filter((name) => name.endsWith(".md")).map((name) => path.join(dir, name))
        : positionals.slice(1);
      const texts = files.filter((file) => statSync(file).isFile()).map((file) => readFileSync(file, "utf8"));
      print(store.importTexts(texts));
      return;
    }
    if (group === "mcp") {
      const { serveMcp } = await import("./mcp.ts");
      await serveMcp(store, process.stdin, process.stdout);
      return;
    }
    if (group === "agent" && action === "edit" && rest[0]) {
      const { editWithAgent } = await import("./agent.ts");
      print(await editWithAgent(store, rest[0]));
      return;
    }
    if (group === "settings" && action === "get") {
      print({ agentCommand: store.getSetting("agentCommand") ?? "" });
      return;
    }
    if (group === "settings" && action === "set" && rest[0]) {
      const value = rest.slice(1).join(" ") || flagString(flags, "value") || "";
      store.setSetting(rest[0], value);
      print({ [rest[0]]: value });
      return;
    }
    throw new StoreError(400, "無法辨認的指令。執行 mynote help。");
  } finally {
    store.close();
  }
}

main().catch(fail);
