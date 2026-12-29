# Current status

**Last updated:** 2026-12-29

## Summary

MyNote 已有可運作的網頁、SQLite、CLI / API、stdio MCP，以及 Tauri 2 的 Windows 殼原始碼。筆記不是檔案庫；匯出才產生 Markdown。E-02 的搜尋、斜線指令、MCP 與命令面板已完成。兩條 Cursor Automation 還要在 Cursor 介面建立。

## What works

- 書寫：Markdown 來源、預覽、並排；Mermaid；可勾選的待辦。預覽把 `[[標題]]` 畫成可點連結，打開同一 vault 裡標題相同的筆記。
- 看板：收件 / 現在 / 之後 / 完成，拖曳換欄。
- 桌面：紙片可拖位置。瀏覽器以彈出視窗當便條。Tauri 的 `open_sticky` 會開無邊框、置頂小窗。
- 資料：標籤、手動連結、`[[標題]]` 連結、封存、紙色、匯出 zip / 匯入 Markdown。
- 代理：`mynote` CLI、HTTP API、可設定的外部指令（`{{file}}`）。代理工作中若筆記被改過，不會覆蓋，暫存檔留在錯誤訊息的路徑。
- 書寫與便條：切換筆記或晚到的儲存回應會留下較新的草稿；標籤與連結只更新自己，不把未存的內文換回去。
- 匯入：同一批檔案先全部建立，再補手動連結。`mynote import 一個檔.md` 會讀到那個檔。桌面 webview 來源可以跨來源呼叫 API。
- 驗證：`./scripts/agent-verify.sh`（型別檢查與單元測試）。

## Known gaps

- 這台 Cloud Agent 沒有 Windows 桌面，尚未產出安裝檔。E-03 仍是 proposed。
- 網頁版已部署於 https://mynote.prismstudio.cc（Coolify 應用「mynote」，main 自動部署；詳見 project-guidelines）。存取由 Coolify HTTP basic auth 保護；MYNOTE_TOKEN 未設定，故不得關閉 basic auth。
- 搜尋三個字以上走 FTS5 trigram，較短的詞仍用包含比對。書寫區 Tab 展開 `/mermaid`、`/task`、`/quote`。Ctrl 或 Cmd 加 K 打開命令面板。`mynote mcp` 可列出、讀取、建立、更新筆記。
- 文章 metadata：T-0401（欄位與儲存）已完成。T-0402 起是 ready。畫面上還沒有作者和網址。E-05 仍是 proposed，見 D-002，不要拆任務。
- 2026-12 的使用體驗稽核在 [ux-audit-2026-12.md](ux-audit-2026-12.md)。那一輪只寫文件，沒有改畫面。
- 對外聽候若沒設 `MYNOTE_TOKEN`，伺服器只會警告，不會自己拒絕。本機預設綁 127.0.0.1。

## Next steps

1. 在 Cursor Automations 建立 Maker 與 Checker，指令用 `docs/autopilot/automations.md`，儲存庫選 `jackyckma/mynote`。
2. E-02 與 T-0401 已合併。下一項是 E-04 的 T-0402。不要重做搜尋、斜線指令、MCP 或命令面板。使用體驗稽核不要當成程式任務。
3. 不要核准 E-03，也不要開始 E-05，除非創辦人改了史詩狀態。
