# Product architecture

**Last updated:** 2026-12-03

MyNote 是一個人用的便條。網頁與 Windows 殼共用同一套 React 介面，資料只住在一個 SQLite 檔。

```text
瀏覽器 或 Tauri 視窗
        │  HTTP /api
        ▼
Hono（apps/server）── NoteStore ── node:sqlite
        │
        ├── CLI `mynote` 與 `mynote mcp`（同一套 Store）
        └── 匯出的 Markdown / zip（不是資料來源）
```

## 視圖

| 視圖 | 路由 | 行為 |
|------|------|------|
| 書寫 | `#/write/:id` | 來源、預覽、並排。預覽渲染 Mermaid，待辦寫回 Markdown。 |
| 看板 | `#/kanban` | 筆記是卡片，欄位是 `column_key`。 |
| 桌面 | `#/desk` | 整合視窗裡的紙片，位置存在筆記上。 |
| 便條 | `#/sticky/:id` | 一張紙。瀏覽器使用彈出視窗；Tauri 使用無邊框置頂視窗。 |

## 資料

`notes` 保存標題、Markdown 內文、欄位、紙色、釘選、封存與桌面座標。`tags` / `note_tags` 是標籤。`note_links` 有三種：`related`、`references` 是人手建立的，`wikilink` 在每次儲存內文時依 `[[標題]]` 重算。

更新帶 `expectedUpdatedAt`。不一致就回 409，避免代理與視窗互相覆蓋。

## 桌面殼

`apps/desktop` 只負責視窗。它不複製資料庫。開發時 `before.mjs` 同時拉起 API 與 Vite。正式包裡，介面是靜態檔，API 仍是本機的 `mynote serve`（預設 `127.0.0.1:8787`）。在 Tauri 裡呼叫 `open_sticky` 會再開一扇載入同一套介面的小窗。

## 代理

代理不直接改資料庫檔。它走 CLI、HTTP，或「匯出暫存 Markdown → 外部程序 → 寫回」。指令存在 `settings.agentCommand`，也可用 `MYNOTE_AGENT_CMD`。請求本體不能帶指令，避免遠端塞命令。
