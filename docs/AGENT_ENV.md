---
status: active
maintained_by: ai-agents
created: 2026-12-03
last_updated: 2026-12-03
purpose: Which verification levels and tasks work in local Cursor vs Cloud Agents.
archive_when: Project no longer uses Cloud Agents.
---

# Agent environment capability matrix

## Environments

| Environment | Used for | Secrets source |
|-------------|----------|----------------|
| Local Cursor | 網頁手測、Tauri（有 Rust 與 WebView 時） | `.env`（不進版本庫） |
| Cloud Agent | L0+L1、文件、API 測試 | 不需要第三方金鑰即可測核心 |
| CI | L0+L1，見 `.github/workflows/verify.yml` | 不需要 |
| Coolify staging | 尚未建立 | 建立後才放 `MYNOTE_TOKEN` |

## Models available (verified 2026-12-03)

這一輪沒有另派其他模型。之後若要派工，先在該環境確認模型名稱，不要憑記憶填。

| Tier | Model name | Use for |
|------|------------|---------|
| cheap | 未在此環境核對 | 掃描、機械修改 |
| mid | 未在此環境核對 | 實作與測試 |
| high | 未在此環境核對 | 架構與卡住之後的判斷 |

## Staging URL

- **URL:** 尚未部署
- **Deploy branch:** `main`
- **Smoke command:** 沒有。`docs/autopilot/project-hooks.json` 的 `prod_smoke_cmd` 維持 null

## Verification commands

| Level | Command | Cloud-safe? |
|-------|---------|:-----------:|
| L0 | `npm run typecheck` | ✅ |
| L1 | `npm test` | ✅ |
| L2 | 無獨立整合層；API 測試已含在 L1 | ✅ |
| L3 | `npm run dev` 後用手走訪網頁 | 可以，但不是合併門檻 |
| L4 | 尚未有 staging | — |

合併門檻是 `./scripts/agent-verify.sh`（L0+L1）。

## Local-only tasks

- 產出 Windows NSIS 安裝檔，以及目視無邊框置頂小窗。
- 在 Coolify 建立應用與網域（步驟見 project-guidelines）。

## Optional services

| Service | Required for dev? | Stub available? |
|---------|:-----------------:|:---------------:|
| PostgreSQL | 否 | 不使用 |
| Redis | 否 | 不使用 |
| External LLM API | 否 | 代理指令由使用者事後填，測試用 `node -e` |

## Founder defaults (optional)

- [ ] Coolify deploy — 見 D-001，尚未做
- [ ] Cloudflare DNS/email — 沒有網域
- [ ] Minimax default LLM — 應用不內建呼叫
