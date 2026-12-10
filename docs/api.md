# API 與 CLI

**Last updated:** 2026-12-10

基底路徑 `/api`。若設定了 `MYNOTE_TOKEN`，每個請求都要 `Authorization: Bearer <token>`。預檢 `OPTIONS` 不檢查 token。

桌面視窗從 `http://tauri.localhost`、`https://tauri.localhost` 或 `tauri://localhost` 呼叫本機 API 時，回應會帶對應的 `Access-Control-Allow-Origin`。其他來源不會。

| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/health` | `{ ok, notes }` |
| GET | `/api/notes?q=&tag=&kind=&archived=1` | 摘要清單。`q` 走 FTS5，每筆有 `snippet`；少於三個字時改用包含比對。`kind` 精確比對筆記類型（`note` `article` `knowledge` `task`），省略或空白則不篩；未知 `kind` 回 400 |
| POST | `/api/notes` | 建立。可帶 `title` `body` `columnKey` `paper` `tags` 與 metadata 欄位（見下） |
| GET | `/api/notes/:id` | 含內文、連結、反向連結 |
| PATCH | `/api/notes/:id` | 部分更新。建議帶 `expectedUpdatedAt` |
| DELETE | `/api/notes/:id` | 刪除 |
| POST | `/api/notes/:id/tags` | `{ name }` |
| DELETE | `/api/notes/:id/tags/:name` | 移除標籤 |
| POST | `/api/notes/:id/links` | `{ toId, kind }`，kind 為 `related` 或 `references` |
| DELETE | `/api/links/:id` | 移除連結 |
| GET | `/api/board` | 依欄位分組 |
| GET | `/api/export` | `{ files: [{ filename, content }] }` |
| GET | `/api/export.zip` | 未壓縮的 zip |
| POST | `/api/import` | `{ content }` 或 `{ files: [{ content }] }` |
| GET | `/api/settings` | `{ agentCommand }` |
| PUT | `/api/settings` | `{ agentCommand }` |
| POST | `/api/agent/edit` | `{ id }`。使用已存的指令，不接受呼叫端傳入命令 |

欄位 `columnKey`：`inbox` `now` `later` `done`。紙色 `paper`：`cream` `blush` `sage` `mist` `butter`。

筆記 API 的 JSON 一律 **camelCase**；匯出 Markdown 的 front matter 用下列鍵名對應：

| JSON（回應與 PATCH/POST） | front matter |
|---------------------------|--------------|
| `kind` | `kind` |
| `url` | `url` |
| `source` | `source` |
| `author` | `author` |
| `publishedOn` | `published_on` |
| `savedOn` | `saved_on` |
| `readStatus` | `read_status` |
| `dueOn` | `due_on` |
| `status` | `status` |
| `priority` | `priority` |
| `topic` | `topic` |
| `sourceUrl` | `source_url` |
| `confidence` | `confidence` |

`readStatus` 為 `unread` `reading` `done`。PATCH 只更新有送出的欄位；省略的 metadata 維持原值。

衝突時 HTTP 409，本體 `{ error }`。代理寫回前若筆記版本已變，不會覆蓋，並在錯誤訊息留下暫存 Markdown 的路徑。

## CLI

`npm run mynote -- <args>`，或在安裝後呼叫 `mynote`。成功時 stdout 是 JSON。

```text
mynote serve [--port 8787] [--host 127.0.0.1]
mynote note list [--q 文字] [--tag 名稱] [--archived]
mynote note get <id>
mynote note create --title 標題 [--body 內文 | --body-file 路徑]
mynote note update <id> [--title] [--body | --body-file] [--column] [--paper] [--pin true|false] [--archive]
mynote note delete <id>
mynote tag add <id> <名稱>
mynote tag remove <id> <名稱>
mynote link add <from> <to> [--kind related|references]
mynote link remove <linkId>
mynote export --out 資料夾
mynote import <檔案...> | --dir 資料夾
mynote agent edit <id>
mynote mcp
mynote settings get
mynote settings set agentCommand --value "<指令>"
```

匯出的 Markdown 以 `---` front matter 保存 id、標題、欄位、紙色、標籤與手動連結。`wikilink` 不寫進檔案，匯入時依內文重算。

`mynote mcp` 在 stdin/stdout 上講一行一則的 JSON-RPC。工具有 `list_notes`、`get_note`、`create_note`、`update_note`。記錄寫到 stderr，不寫到 stdout。
