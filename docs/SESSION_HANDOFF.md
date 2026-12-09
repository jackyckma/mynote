# Session handoff

**Last updated:** 2026-12-09

## Where we are

E-02 已用合併提交進 `main`（PR #2，分支已刪）。E-04「可編輯的文章 metadata」已核准，T-0401 到 T-0405 是 ready。E-05「Orbita 作為資料來源」是 proposed，決定 D-002 已選方向 B，但 Orbita API 還沒好，不要拆任務。E-03 仍是 proposed。

## Do next

1. Maker 從 T-0401 開始做。不要重做 E-02，不要開始 E-05，不要核准 E-03。
2. 若使用者還沒建立兩條 Automation，提醒他到 Cursor Automations，貼上 `docs/autopilot/automations.md` 的兩段指令。這個代理無法用 API 建立 Automation。
3. 不要重做已完成的 E-01。

## Verify

`./scripts/agent-verify.sh`

網頁要看時：`npm run dev`，打開 http://127.0.0.1:5173 ，走一次書寫、看板、桌面、彈出便條。
