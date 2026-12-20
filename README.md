# MyNote

自己的便條。筆記放在內部資料庫，需要時再匯出成 Markdown。同一個介面可以在瀏覽器使用，也可以包成 Windows 視窗；Windows 上能把單張便條釘成獨立、置頂的小窗。

它拿走這三個方向，程式是新的：

- [Notes](https://github.com/nuttyartist/notes)：書寫與看板互相切換，待辦留在 Markdown 裡。
- [Scratch](https://github.com/erictli/scratch)：來源模式與預覽、Mermaid，以及讓外部代理改筆記。
- [花笺](https://github.com/Achilng/floral-notepaper)：壓花紙、淺色紙張、可以彈出的小窗。視覺是重新畫的，沒有沿用它的圖檔。

## 現在能做的事

- Markdown 來源、預覽、並排。預覽會畫 Mermaid，待辦可以勾。在來源行首打 `/task`、`/quote` 或 `/mermaid` 後按 Tab 會展開。
- `Ctrl+K` 或 `Cmd+K` 打開命令面板。搜尋三個字以上走全文索引。
- 看板四欄：收件、現在、之後、完成。拖卡片換欄。
- 桌面把筆記鋪成紙片；瀏覽器會彈出小窗，Windows 殼會開無邊框置頂視窗。
- SQLite 裡有標籤，以及筆記之間的連結。內文的 `[[標題]]` 會連到同名筆記。
- 匯出單則 Markdown，或把全部打包成 zip。也可以從 Markdown 匯入。
- CLI 與 HTTP API。設定一道指令後，代理改暫存檔，再寫回資料庫。

## 跑起來

需要 Node.js 22.5 或更新。

```bash
npm install
npm run dev
```

瀏覽器打開 http://127.0.0.1:5173 。API 在 http://127.0.0.1:8787 。

只跑伺服器（同時提供已建置的網頁）：

```bash
npm run build
npm run serve
```

資料庫預設位置：

| 系統 | 路徑 |
|------|------|
| Windows | `%APPDATA%\MyNote\mynote.sqlite` |
| macOS | `~/Library/Application Support/MyNote/mynote.sqlite` |
| Linux | `${XDG_DATA_HOME:-~/.local/share}/mynote/mynote.sqlite` |

用 `MYNOTE_DB` 可以改位置。對非本機位址開放時，設定 `MYNOTE_TOKEN`，請求帶 `Authorization: Bearer <token>`。

使用 Orbita vault 或「送到 Orbita」時，伺服器需要 `ORBITA_API_KEY`（僅伺服器端，不進瀏覽器）。可選 `ORBITA_CLIENT_ID` 對應 Orbita 的 `x-orbita-client-id` 標頭（預設 `personal-jacky`，是識別碼而非密鑰）。

## 給代理的指令

```bash
npm run mynote -- note list
npm run mynote -- note get <id>
npm run mynote -- note create --title "標題" --body "內文"
npm run mynote -- note update <id> --body-file ./note.md
npm run mynote -- export --out ./export
npm run mynote -- settings set agentCommand --value '你的指令 {{file}}'
npm run mynote -- agent edit <id>
npm run mynote -- mcp
```

`{{file}}` 是暫存的 Markdown，環境變數 `MYNOTE_FILE` 指到同一個檔。程序結束代碼為 0 才會寫回。HTTP 路徑見 [docs/api.md](docs/api.md)。

## Windows

殼在 `apps/desktop`，用 Tauri 2。需要 Rust、Visual Studio C++ 建置工具，以及 WebView2。資料仍由 Node 伺服器握有，桌面視窗負責把便條開成獨立視窗。

```bash
npm install
npm run desktop:dev
```

安裝檔：

```bash
npm run tauri --prefix apps/desktop -- build
```

這份環境若沒有 Windows WebView，不會在這裡產出安裝檔。

## 讓它自己往前走

後續工作在 `docs/autopilot/`。Maker 與 Checker 兩條 Cursor Automation 的指令已經寫在 [docs/autopilot/automations.md](docs/autopilot/automations.md)。排程建議：

- Maker：`0 */2 * * *`
- Checker：`30 */2 * * *`

兩邊都要選這個儲存庫 `jackyckma/mynote`，並允許推送與開 PR。Checker 另外要能合併。建立自動化必須在 Cursor 的 Automations 頁完成；這個儲存庫的程式不能代替那一步。

暫停或恢復只改 `docs/autopilot/pause-state.json`，不必去關排程。

## 驗證

```bash
./scripts/agent-verify.sh
```

## 授權

[MIT](LICENSE)
