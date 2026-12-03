# Current status

**Last updated:** 2026-12-03

## Summary

MyNote 已有可運作的網頁、SQLite、CLI / API，以及 Tauri 2 的 Windows 殼原始碼。筆記不是檔案庫；匯出才產生 Markdown。自動駕駛的佇列已放進四個後續任務，但兩條 Cursor Automation 還要在 Cursor 介面建立。

## What works

- 書寫：Markdown 來源、預覽、並排；Mermaid；可勾選的待辦。
- 看板：收件 / 現在 / 之後 / 完成，拖曳換欄。
- 桌面：紙片可拖位置。瀏覽器以彈出視窗當便條。Tauri 的 `open_sticky` 會開無邊框、置頂小窗。
- 資料：標籤、手動連結、`[[標題]]` 連結、封存、紙色、匯出 zip / 匯入 Markdown。
- 代理：`mynote` CLI、HTTP API、可設定的外部指令（`{{file}}`）。
- 驗證：`./scripts/agent-verify.sh`（型別檢查與單元測試）。

## Known gaps

- 這台 Cloud Agent 沒有 Windows 桌面，尚未產出安裝檔。E-03 仍是 proposed。
- 尚未部署 Zeabur。見 D-001，預設是先不部署。
- 搜尋仍是 LIKE，不是 FTS。斜線指令、MCP、命令面板在 backlog，還沒做。
- 對外聽候若沒設 `MYNOTE_TOKEN`，伺服器只會警告，不會自己拒絕。本機預設綁 127.0.0.1。

## Next steps

1. 在 Cursor Automations 建立 Maker 與 Checker，指令用 `docs/autopilot/automations.md`，儲存庫選 `jackyckma/mynote`。
2. 合併基礎 PR 之後，讓 Maker 從 T-0301 開始做。
3. 部署要等 D-001 決定，不要猜 Zeabur 識別碼。
