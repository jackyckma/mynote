# Implementation notes

**Last updated:** 2026-12-03

## Decisions

- 資料庫用 Node 內建的 `node:sqlite`，這樣 Windows、網頁伺服器與測試不必編譯原生套件。它仍標成實驗功能，所以鎖定 Node 22.5 以上。
- 網頁與桌面共用 Vite React。桌面不重寫編輯器。Tauri 只加視窗：主視窗與 `open_sticky`。
- 便條在瀏覽器是 `window.open` 的彈出視窗，在 Tauri 是無邊框、透明、置頂的第二個 webview。兩邊都走 `#/sticky/:id`。
- 看板的欄是筆記的 metadata，不是另一張表。待辦勾選改的是 Markdown 那一行，對齊 Notes 的「任務留在文件裡」。
- `[[標題]]` 以標題相符的最新一則筆記為目標，種類固定為 `wikilink`，每次存內文都重算。人手建立的 `related` / `references` 不會被清掉。
- 代理指令只來自設定或 `MYNOTE_AGENT_CMD`。API 不收命令字串。
- 匯出 zip 使用 store（不壓縮）格式，放在 `@mynote/core`，測試不依賴系統的 unzip。
- 視覺重新繪製壓花與花枝，不複製花笺的圖檔或程式。
- 全文搜尋用 FTS5 的 trigram，所以中文三個字以上可以當子字串找。一兩個字 trigram 不會命中，這時改回包含比對，既有的「寫完」這類短詞仍找得到。

## Deviations

- Windows 安裝檔還沒有在這台機器建出來。殼的 Rust 與設定在樹裡，E-03 保持 proposed。
- 網頁版尚未部署到 Coolify（previously Zeabur, retired Nov 2026）。D-001 沒有沉默預設，避免自動駕駛自己把資料庫暴露出去。

## Tradeoffs

- 桌面正式包仍需要旁邊有 Node 來跑 `mynote serve`。把伺服器收成單一執行檔會拖進打包與更新問題，留到桌面史詩核准之後。
- 書寫區用 textarea 而不是所見即所得。來源模式是明確需求，預覽負責 Mermaid 與待辦。

## Open questions

- D-001：要不要做有 token 的公開網址。
- E-03：何時在有 WebView2 的 Windows 環境打安裝檔。
