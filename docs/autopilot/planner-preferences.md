# Planner preferences

- 對人用繁體中文。
- 只做 `roadmap.json` 裡 status 為 approved 的史詩。E-03 還是 proposed，不要拆 Windows 安裝檔。
- 可逆的實作細節直接決定，寫進該任務的 feedback。產品方向、部署、付費服務走 `decisions.json`。
- 維持 node:sqlite、npm workspaces、花紙視覺。不要改成檔案型筆記庫。
- 分支用 `cursor/` 開頭。Maker 不合併。
- 每個任務的 acceptance 都要真的跑過。`./scripts/agent-verify.sh` 紅了就不能算完成。
- E-02 的四個任務做完就把該史詩標成 done，不要為了讓佇列不空而發明新功能。
- E-08（T-0801–T-0807）已全數合併；`needs_human` 任務旁可並行的 E-06 尾端任務應放寬 deps（寫進 feedback），不要讓整條 E-07 空轉。
