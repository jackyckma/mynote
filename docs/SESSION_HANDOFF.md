# Session handoff

**Last updated:** 2026-12-03

## Where we are

基礎切面已合併進 `main`。E-02（FTS、斜線指令、MCP、命令面板）在 `cursor/mynote-search-commands-bdf2`。不要重做這四項，不要核准 E-03，除非已經能編過 Tauri。

## Do next

1. 看 E-02 的 PR 是否已合併。合併後佇列沒有 ready 任務，Maker 應停著，不要自己發明下一項。
2. 若使用者還沒建立兩條 Automation，提醒他到 Cursor Automations，貼上 `docs/autopilot/automations.md` 的兩段指令。這個代理無法用 API 建立 Automation。
3. 不要重做已完成的 E-01，不要核准 E-03，除非已經能在有 WebView 的環境編過 Tauri。

## Verify

`./scripts/agent-verify.sh`

網頁要看時：`npm run dev`，打開 http://127.0.0.1:5173 ，走一次書寫、看板、桌面、彈出便條。
