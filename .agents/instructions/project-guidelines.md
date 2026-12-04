# Project Agent Guidelines

這個檔案只描述 **mynote**。共用方法在 `.agents/instructions/`，來源是 [ai-dev-methodologies](https://github.com/jackyckma/ai-dev-methodologies)。

## Communication language

- 對使用者用 **繁體中文**，除非對方要求別的語言。
- 程式、指令、路徑、引述的原始碼維持原文。

## Stack

| Item | Value |
|------|-------|
| Language / framework | TypeScript。網頁是 Vite + React。API 與 CLI 是 Hono + `node:sqlite`。Windows 原生殼是 Tauri 2。 |
| Package manager | npm workspaces |
| Test runner | `node --test` via `npm test`。驗證入口是 `./scripts/agent-verify.sh`。 |

## Product boundary

MyNote 是自己的便條：Markdown 來源與預覽、看板、桌面便條、內部 SQLite、標籤與筆記連結、匯出 Markdown、給代理用的 CLI / API。

不要把筆記改回「只靠資料夾當資料庫」。檔案是匯出格式。不要換成另一套資料庫，除非有已決定的 decision。

視覺維持壓花紙與花草，不要改成通用的紫漸層後台。

## Git branching

| Branch | Purpose |
|--------|---------|
| `main` | 可部署、可給自動駕駛接著做的分支 |
| `cursor/*` | 功能與自動駕駛的工作分支 |

流程：從 `main` 開分支 → PR → 由 Checker 在驗證全綠後合併。Maker 不合併。

## Deploy (optional — founder defaults)

| Item | Value |
|------|-------|
| Platform | Coolify Cloud on netcup VPS（Zeabur 已停用；步驟見私有 repo `jackyckma/infra-runbook` 的 `docs/deploy-new-project.md`） |
| Coolify app | `mynote`（project `core`） |
| Public URL | https://mynote.prismstudio.cc |
| Deploy branch | `main` |

部署用根目錄的 `Dockerfile`，資料庫在持久儲存 `/data/mynote.sqlite`（`MYNOTE_DB`）。網頁沒有登入功能，暫時由 Coolify 基本驗證擋住；做出自己的登入後再關掉。對外聽候時必須有 `MYNOTE_TOKEN` 或前面有其他驗證。不要把密碼寫進版本庫。

## DNS / email (optional)

| Item | Value |
|------|-------|
| DNS provider | Cloudflare |
| Domain | |
| Cloudflare token | 需要時再問，不要寫進版本庫 |

## AI providers (optional)

代理指令由使用者自己設定（`MYNOTE_AGENT_CMD` 或應用內設定）。這個程式不綁定某一家模型。

| Provider | Env var | Default? |
|----------|---------|----------|
| Minimax | `MINIMAX_API_KEY` | 使用者若要接模型，優先這個 |
| OpenAI | `OPENAI_API_KEY` | fallback |
| Anthropic | `ANTHROPIC_API_KEY` | fallback |
| OpenRouter | `OPENROUTER_API_KEY` | experiments |

## Adopted optional practices

- cursor-autopilot

未列出的做法（含 portfolio hub、完整 lane 拆分）不要自行啟用。

## Documentation to read before non-trivial work

1. `docs/README.md`
2. `docs/CURRENT_STATUS.md`
3. `docs/SESSION_HANDOFF.md`（接續時）
4. `docs/AGENT_ENV.md`
5. `docs/product-architecture.md`
6. `docs/api.md`（改 API 或 CLI 時）

行為有實質改變時，同一輪更新狀態文件。

## Spec implementation notes

實作取捨寫在 `docs/implementation-notes.md`。

## Verification before handoff

- `./scripts/agent-verify.sh`
- Cloud Agent 做到 L0+L1。這台環境沒有 Windows WebView，不要把「做出 Windows 安裝檔」當成這輪已完成。
- 還沒有 staging，不要假裝 L4 已過。
