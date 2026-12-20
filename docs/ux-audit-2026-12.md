# MyNote 使用體驗稽核（2026 年 12 月）

這份稽核只看現在的網頁，沒有改程式。正式站 https://mynote.prismstudio.cc 沒有被動到。兩個存放處都留著：本機 vault 與 Orbita vault。這次的優先是 Goal 1——把 MyNote 當成看 Orbita 檔案系統的窗口——而且網頁與手機網頁先做。壓花紙與花草可以討論，這一輪不決定拿掉。

2026-12-09 那一輪看的是五百則本機筆記把整頁撐長、手機要先滑過清單。E-06 已做過抽屜、44 像素觸控、清單視窗與儲存狀態。E-05 已做過兩個 vault 與「送到 Orbita」。下面只記 **2026-12-20 這次在畫面上重新看到的事**，並依創辦人當天的三個目標來排。

怎麼測：本機 `npm install`、`npm run dev`。資料庫是暫時檔。種子三則之外，另外放了文章、知識、待辦，以及四十多則「抽屜筆記」，清單上看得到 51 則。畫面寬度用 1440×900 與 390×844。沒有把 Playwright 寫進版本庫。這台環境沒有 `ORBITA_API_KEY`，所以切到 Orbita 或按下「送到 Orbita」時，伺服器回 503，正文是「缺少伺服器 Orbita 設定，目前無法讀寫遠端筆記。」正式 MCP `https://api.get-orbita.com/v1/mcp` 在沒有金鑰時回 401。Orbita 工具的現況是讀 `jackyckma/orbita` 原始碼，不是打正式資料。

點擊怎麼算：每按一次控制項算一次。原生 `<select>` 算兩次（打開、選取）。`window.confirm` 的確定算一次。在欄位裡打字或貼上不算點擊，點進欄位算一次。起點都是重新打開 `http://127.0.0.1:5173/`，預設落在 `#/desk`。

這次還算順的：本機類型篩選按「知識」會縮小清單。metadata 面板能把類型改成知識，並出現主題、來源網址、信心。自動儲存會顯示「已收好」。沒有金鑰時「送到 Orbita」失敗，本機那張還在。手機寬度沒有橫向捲動。紙上的花是 `pointer-events: none`，沒有擋住點擊。

## 切到 Orbita 之後清單仍是本機的紙

**證據：** 存放處改成 Orbita 之後，頂端出現 503 那句紅字，側欄也寫「Orbita 的 note_list 不能依類型篩選，類型按鈕已停用。」清單計數仍是「1–40 / 52」，卡片仍是本機的「歡迎寫在自己的紙上」「抽屜筆記」。手機 390 同樣：紅字在，底下仍是本機紙片。`GET /api/notes` 這時其實是 503。畫面沒有把舊清單清掉。

就算之後補上金鑰，現在的用戶端仍讀不懂 Orbita 的清單。`note_list` 的工具結果是 `{ "notes": [ ... ] }`，不是陣列。`apps/server/src/orbita-mcp.ts` 的 `listNotes()` 把整包物件交出去，`OrbitaVault.list()` 對它做 `.map`。本機用假 MCP 回傳這包物件時，丟出 `TypeError: rows.map is not a function`。`note_search` 同樣是 `{ notes, retrieval, embedding }`，`parseOrbitaListPayload` 看到不是陣列就回空清單。單元測試的假伺服器回的是陣列，所以測試是綠的，對上真正的 Orbita 會壞。

另外，`listNotes()` 呼叫 `note_list` 時不帶參數。Orbita 在完全不帶參數時維持舊行為：最多 50 筆、沒有 `next_cursor`。

**Goal 1 旅程 B（依類別瀏覽）現在走不完。** 桌面最少點擊：打開存放處、選 Orbita，共 2 次；再按便條／文章／知識／待辦，按鈕是停用的，清單不變。手機要先按「列表」打開抽屜，切換存放處共 3 次，四個類型再 4 次，合計 7 次，結果一樣是本機清單加過期說明。

**建議的小改法：** 清單與搜尋先拆 `{ notes }`。切換 vault 失敗時清空畫面清單，只留錯誤，不要繼續畫上一個 vault 的紙。呼叫 `note_list` 時帶 `limit`（建議 50，最大 200）、`cursor`、`include_frontmatter: true`，需要分類時帶 `kind` 或 `type`。過期的 `data-orbita-gap="type-filter"` 拿掉，改接現在的篩選參數。金鑰仍只留在伺服器。

## 貼上文章變成 Orbita 知識要十次以上點擊

**Goal 1 旅程 A，從桌面落地頁算起，最少點擊：**

| 步驟 | 桌面 1440 | 手機 390 |
| --- | --- | --- |
| 新的一張 | 1 | 1 |
| 點標題並改掉「未命名」 | 2 | 2 |
| 點內文並貼上 | 3 | 3 |
| 打開「類型與欄位」 | 4 | 4 |
| 類型選「知識」 | 6 | 6 |
| 送到 Orbita | 7 | 7 |
| 確認「本機這張會移除」 | 8 | 8 |
| 再切到 Orbita 查看 | 10 | 11（含打開抽屜） |

手機抽屜是透明的，實際摸索時會多按幾次，上表是最少次數。

**畫面上發生什麼事：** 「新的一張」做出標題「未命名」、類型便條的空白紙。把帶有 `Skip to content`、`Home News Subscribe`、`Advertisement`、`Buy our newsletter` 的文章貼進去之後，來源與預覽都原樣留著這些行。正文若有一級標題，標題欄仍是「未命名」。類型藏在預設收合的「類型與欄位」。清單卡片只寫看板欄「收件」，不寫類型。「送到 Orbita」在右欄底部，旁邊就是「撕掉」。確認句寫本機會移除；這次因為沒有金鑰而失敗，本機那張還在，這與「Orbita 確認寫入之前不刪本機」一致，要保持。

沒有「貼上即成為知識」的入口。也沒有先給清理建議、再讓人接受的步驟。Goal 2 的清理若之後才做，這條旅程仍應先能在少次點擊內把原文送進 Orbita，標題與類型由人確認。

**建議的小改法：** 頂端或書寫區加一個「貼上成知識」：打開即是空白知識稿，貼上後用正文第一個一級標題當標題建議（仍可改），類型預設知識。清理只給建議，接受才寫入。送到 Orbita 之前維持本機副本；只有 `note_put` 成功之後才刪本機。失敗時用一句話說本機還在。

## Orbita 存放處的類型按鈕被停用

**證據：** `apps/web/src/App.tsx` 在 `activeVault === "orbita"` 時停用 `data-filter="kind"`，並放上 `data-orbita-gap="type-filter"`，文字寫 note_list 不能依類型篩。這段話對的是 2026-12-09 的 Orbita。現在的 `note_list` 已接受 `type`、`kind`、`project`、`status`、`read_status`、`updated_since`，以及 `include_frontmatter`、`limit`、`cursor`。MyNote 寫入 Orbita 的 frontmatter 用的是 `kind`（article、knowledge、task、note）。Orbita 自己的檔案慣例多用 `type`（report、instruction、decision 等）。兩個鍵都要能篩，不能只做其中一個。

本機 vault 按「知識」只要 1 次，清單變成 2 則。同一顆按鈕在 Orbita 存放處按了沒有反應。

**建議的小改法：** Orbita 存放處重新打開類型按鈕。MyNote 的四種類型送到 `note_list` 的 `kind`。另外做一列 Orbita 文件類別，送到 `type`（至少包含 report、instruction、decision、knowledge 若實際資料有用這個值）。清單列要帶 `include_frontmatter`，卡片才能顯示類型，而不是一律當成 note。`GET /api/notes` 在 orbita 時要把 `kind` 傳下去，不要在伺服器丟掉。

## 畫面上沒有報告、票券、計畫或記憶

**Goal 1 旅程 C：** 要看知識、報告、票、計畫。現在頂端只有書寫、看板、桌面，加上新的一張、匯出、代理。Ctrl+K 仍是那五個動作。沒有報告列表、沒有票券、沒有專案、沒有記憶鍵。後端也沒有對應的 `/api` 路由。

在本機要打開標題為「標本保存要點」的知識：按「知識」再點卡片，桌面 2 次、手機 3 次（多一次開抽屜）。若改走搜尋「標本」，這張排在 47 筆的後面，還要按「較新」，桌面 3 次、手機 4 次。打開之後，預覽裡的 `[[壓花與植物標本的保存]]` 仍是純文字。

Orbita 現在已經能讀這些東西，只是 MyNote 沒接：

- 報告與計畫：用 `note_list` 加 `type=report` 或 `type=instruction`，必要時加 `project`。
- 知識：`kind=knowledge` 或 Orbita 的知識類 `type`。
- 票券：`ticket_list`、`ticket_get`。工具只在伺服器打開 tickets 時註冊，而且要 `tickets:read`。
- 專案：`project_list`、`project_get`，要 `sessions:use`。
- 扁平記憶：`memory_list`、`memory_get`，要 `sessions:use`。計畫若只寫在 `projects/{slug}/summary` 這類鍵上，也要能打開來看。

**建議的小改法：** 在 Orbita 存放處加只讀的分類入口：知識、報告、計畫、票券、專案。點進去是清單，再點是正文或票券內容。不要在 MyNote 裡改票券狀態。缺工具或缺權限時，畫面寫明缺的是哪一個工具或哪一個 scope，不要改去爬 HTML，也不要把金鑰放到瀏覽器。

## 手機抽屜是透明的，字疊在卡片上

**證據：** 390 寬打開「列表」之後，抽屜背景仍是 `rgba(92, 64, 43, 0.08)`。後面桌面卡片的標題、內文、「打開」都透出來，和抽屜裡的「找一張紙」「存放處」「歡迎寫在自己的紙上」疊在同一塊。錯誤紅字也會從抽屜底下穿出來。抽屜蓋住頂端的「列表」，再按同一個位置會點到搜尋欄。沒有關閉鈕，只能點右側窄縫或按 Esc。

這不是壓花紙本身不能用。紙色、襯線字、卡片陰影在不透明的時候讀得清楚。問題是抽屜沒有自己的紙面。

**建議的小改法：** 抽屜改用不透明的紙色底，並保留現有的遮罩。抽屜裡放一顆至少 44 像素的關閉。先不要重做整套花草。若之後仍覺得紋樣干擾閱讀，再另開決定，這一輪不拿掉壓花紙。

## 搜尋把標題吻合的那張排到最後

**證據：** 搜尋「標本」得到 47 筆。第一頁 40 張都是「抽屜筆記」，摘要是「第 N 則。提到標本與窗台。」標題就叫「標本保存要點」的那張在最後，要按「較新」才看得到。排序仍是釘選與時間，不是標題是否吻合。摘要沒有標出命中的詞。卡片上的「收件」比類型更顯眼。

本機 FTS 找得到字。Goal 1 要把 Orbita 當窗口之後，搜尋還會再走 `note_search`，而它的 `top_k` 最大 20，也不能依 `type` 或 `kind` 縮小。

**建議的小改法：** 標題含有查詢詞的排在前面。摘要標出命中。卡片寫類型或 Orbita 的 `type`。Orbita 搜尋在工具還沒有篩選之前，先搜再於畫面上標出類型；不要為了篩選對每一筆做 `note_get`。

## 預覽裡的雙方括號連結點不開

**證據：** 「標本保存要點」正文有 `[[壓花與植物標本的保存]]`。預覽沒有把它畫成連結。`apps/web/src/rich.tsx` 沒有處理雙方括號。右欄「連結」是空的，因為沒有另一張紙的標題剛好叫這個。Goal 3 要看文件之間的關係，第一步是文中的連結能點。

**建議的小改法：** 預覽把 `[[標題]]` 畫成按鈕，點了就打開同一 vault 裡標題相同的那張。找不到時維持文字，並寫「沒有這張紙」。不要在這一題做全庫關係圖。

## 書寫頁被清單撐高，頂端列會捲走

**證據：** 1440 寬打開一篇短文，側欄一次畫 40 張，整頁被拉長。往下捲之後頂端的書寫／看板／桌面離開畫面，標題列也離開，只剩來源、預覽與右欄底部的「送到 Orbita」「撕掉」。`.stage` 寫了 `height: calc(100vh - 92px)`，但 900 像素以下的規則把 `.stage` 改成 `height: auto`，桌面與手機的長清單都會把頁面撐開。

**建議的小改法：** 外層維持視窗高度，側欄與正文各自捲動。窄螢幕維持先看這一張紙、清單用抽屜叫出。這與 Goal 1 在手機上貼上、改類型、送出是同一條路，不要只修桌面。

## 送到 Orbita 藏在撕掉旁邊

**證據：** 「送到 Orbita」是右欄底部的小膠囊，寬大約 92、高大約 30，緊挨「撕掉」。手機上要捲到長頁底部才看得到。確認句是「把這張送到 Orbita？本機這張會移除。」失敗時桌面頂端有紅字；手機若停在頁底，紅字在視窗上方外面，看起來像沒按到。錯誤句沒有說本機還在。這次失敗後本機筆記確實還在，行為是對的，說明不夠。

**建議的小改法：** 把「送到 Orbita」放到書寫區看得到的位置，不要跟「撕掉」排在一起。可點範圍至少 44 像素。失敗時在按鈕旁邊寫「沒有送出，本機這張還在」。成功之前不得刪本機。

## 壓花紙可以留，但頂欄淡字要先看對比

**證據：** 內文與清單標題的對比夠讀。頂欄「MyNote」與按鈕是淺色字，放在半透明褐底與漸層上，看起來偏淡；「自己的抽屜」更小。紙角的花有時靠近按鈕，但沒有蓋住可點區域。手機寫作頁的「類型與欄位」摘要列高度不到 44 像素。紙色圓點仍約 26 像素。

**建議的小改法：** 先把頂欄文字與抽屜底改到讀得清楚，觸控目標補到 44。不要在這一輪決定拿掉壓花紙或花草。若對比修完仍覺得紋樣妨礙長文閱讀，再交給創辦人決定。

## MyNote 還沒用上 Orbita 現在已經提供的工具

**證據：** `apps/server/src/orbita-mcp.ts` 頂端仍寫 note_list 沒有參數、不能依 kind 篩、沒有 cursor。用戶端只呼叫 `note_list`、`note_get`、`note_search`、`note_put`、`note_link`。沒有呼叫 `note_list` 的新參數，也沒有 `note_links`、`note_neighbors`、`ticket_list`、`ticket_get`、`project_list`、`project_get`、`memory_list`、`memory_get`。`assist_complete` 已在 Orbita 原始碼裡，任務仍是 format、tags、links、title，單次 `text` 最長 20000 字。

下面「Orbita 現況與仍缺的契約」列出 MyNote 還要、而 Orbita 現在沒有露出的能力。那些項目在對方補上之前，對應任務要停在 blocked，並寫出缺的契約名稱。

**Goal 1 三條旅程的點擊**

起點都是 `#/desk`。下拉選單算兩次。

**旅程 A：貼上文章，變成 Orbita 知識。** 桌面 10 次、手機 11 次，見上面那張表。做完之後文章仍叫得出廣告與導覽，標題要手改，類型要打開收合面板。沒有金鑰時第 8 次之後停住，本機副本還在。

**旅程 B：依類別瀏覽 Orbita 文件。** 桌面切到 Orbita 2 次，四個類型按鈕停用，再按也沒有用。手機 3 次切過去之後同樣停用。切回本機再按「知識」：桌面 3 次、手機 4 次，這條只在本機走得通。

**旅程 C：查看知識、報告、票、計畫。** 知識在本機：篩選加打開，桌面 2 次。報告、票、計畫、專案、記憶：畫面上沒有入口，點擊次數無法完成，不是「多按幾次就找得到」。

**Orbita 現況與仍缺的契約**

讀的是 jackyckma/orbita 的 `packages/lane-mcp`（含 `INTERFACE.md`、`hub-tools.ts`、`index.ts`、`tickets-mcp.ts`、`tool-scopes.ts`）以及 lane-memory、lane-assist、lane-tickets。沒有改那個倉庫。

**現在已經有、MyNote 卻還沒用的**

| 工具 | 現況 | MyNote 現在 |
| --- | --- | --- |
| `note_list` | 可選 `type`、`kind`、`project`、`read_status`、`status`、`updated_since`；`limit` 預設 50、最大 200；`cursor`；`include_frontmatter`。有篩選或分頁時可回 `next_cursor`。完全不帶參數時仍是舊的最多 50 筆、沒有 cursor。排序是 `updated_at` 再 `id`，新的在前。 | 不帶參數；又把 `{ notes }` 當成陣列 |
| `note_get` | 依 UUID 讀正文與 frontmatter | 有用 |
| `note_search` | `query`、`top_k` 最大 20。回傳 `{ notes, retrieval, embedding }` | 把回傳當成陣列，結果會變空 |
| `note_put` | 必填非空 `body`；有 `id` 就更新。frontmatter 整份取代。成功只回 `id`、`title`、`updated_at` | 有用；合併欄位是 MyNote 自己先 get 再 put |
| `note_link` | `from_id`、`to_id`、`rel` | 有用 |
| `note_links` | 列出某一則的出邊 | 沒接 |
| `note_neighbors` | 從一則做 BFS，`depth` 1 到 5，可含入邊 | 沒接 |
| `ticket_list` | `project`、`status`、`limit`、`cursor` 等。回傳 `{ tickets, next_cursor }`。要 tickets 打開且 `tickets:read` | 沒接 |
| `ticket_get` | `ticket_id`，可 `include_events` | 沒接 |
| `project_list` | 無參數。精簡列：slug、name、tier、status 等 | 沒接 |
| `project_get` | `slug`，含目標與變更紀錄 | 沒接 |
| `memory_list` | 無參數。回傳 `{ memories: [{ key, updated_at }] }`，沒有 cursor | 沒接 |
| `memory_get` | `key` | 沒接 |
| `assist_complete` | `task` 為 format、tags、links、title；只回建議，不寫筆記 | E-07 預定要接 |

E-05 當時寫的「Orbita-side gaps」裡，**note_list 不能篩選、沒有 cursor、不回 frontmatter**，這三句已經過期。仍然成立的是：`note_search` 的 `top_k` 最大 20、沒有類型篩選；`note_put` 拒絕空正文且整份取代 frontmatter；這組工具沒有刪除。

**MyNote 仍需要、Orbita 現在沒有露出的**

每一項都給一份建議契約。在對方提供之前，MyNote 不要用逐筆 `note_get` 或改打 HTML 來假裝已經有。

1. **`note_delete`**  
   輸入 `{ "id": "<uuid>" }`。成功 `{ "id", "deleted": true }`。沒有這則回錯誤。權限 `notes:write`。沒有它，Orbita 存放處不能做「撕掉」，MyNote 應繼續回 501。

2. **`note_put` 成功時回傳存進去的筆記**  
   在現有 `id`、`title`、`updated_at` 之外加上 `body` 與 `frontmatter`。MyNote 才能在不立刻再打一次 `note_get` 的情況下確認寫入。在此之前，MyNote 必須在 `note_put` 之後自己 `note_get`，確認成功才刪本機。

3. **`note_put` 可選合併 frontmatter**  
   輸入加 `"frontmatter_merge": true`。為真時只改送到的鍵，沒送到的鍵保持原值。預設仍是整份取代，以免舊呼叫端被默默改行為。

4. **`note_search` 加上與清單相同的篩選與分頁**  
   可選 `type`、`kind`、`project`、`status`、`updated_since`、`limit`（最大 200）、`cursor`。回傳維持 `{ notes, retrieval, embedding }`，有下一頁時加 `next_cursor`。`top_k` 最大 20 對一個人的窗口太窄，也無法只搜報告。

5. **`note_list` 的標籤篩選**  
   可選 `tag`（字串，比對 frontmatter 的 `tags` 陣列或逗號分隔字串）。現在的允許清單沒有 tags。側欄標籤列在 Orbita 存放處否則只能停用。

6. **`note_facets`**  
   輸入可選 `project`。回傳 `{ "kind": { "<值>": <筆數> }, "type": { ... }, "project": { ... }, "status": { ... } }`。一萬到十萬則時，畫面要先畫類別與筆數，不能先把全部標題抓下來再自己數。沒有這支工具之前，Goal 3 的設計試作只能假設最壞情況：用 `note_list` 一頁一頁走。

7. **`note_graph`**  
   輸入 `{ "id"?: "<uuid>", "depth"?: 1-2, "limit_nodes"?: 1-200, "cursor"?: "<opaque>" }`。有 `id` 時回這一則附近的 `{ nodes: [{ id, title, kind, type }], edges: [{ from_id, to_id, rel }], next_cursor? }`。沒有 `id` 時不要回全庫。全庫一次打包在十萬則時沒有可用的畫面，也不該做預設。

8. **`memory_list` 分頁**  
   可選 `prefix`、`limit`、`cursor`。回傳 `{ memories, next_cursor? }`。鍵一多，現在一次倒出全部鍵，窗口不好用。

9. **`assist_complete` 增加 `task: "clean"`**  
   輸入仍是 `text`（可考慮把上限提高到至少 40000，因為網頁複製常超過 20000）、`context`、`caller`。回傳 `suggestions: { markdown, title, tags, links }`，一次給清理後正文、標題、標籤與連結建議。仍然不寫入任何筆記。在此之前，Goal 2 繼續用現有的 format、title、tags、links 四次呼叫，由 MyNote 合成一份建議，接受才寫入。

票券工具不是「沒有契約」，而是要伺服器打開 tickets，且金鑰有 `tickets:read`。專案與記憶要 `sessions:use`。MyNote 的金鑰若只有 `notes:read` 與 `notes:write`，讀票券與專案會 403。這是金鑰範圍，不是缺工具；畫面要寫出缺的 scope。若正式環境根本沒註冊 `ticket_list`，任務停在 blocked，契約名稱寫 `mcp.tool.ticket_list`。

**建議先做的順序**

1. 讀懂 `note_list` 與 `note_search` 的真正回傳，切換失敗時不要留下另一個 vault 的清單。  
2. Orbita 存放處接上 `kind`／`type` 篩選與分頁，拿掉過期說明。  
3. 貼上成知識的短路徑；確認寫入前不刪本機。  
4. 只讀查看報告、計畫、票券、專案、記憶。  
5. 手機抽屜改成讀得清楚，送到 Orbita 的失敗要看得見。  
6. 搜尋把標題吻合排前面；預覽裡的連結能點。  
7. Goal 2 再做網頁清理建議。Goal 3 先做一萬則與十萬則的設計試作，再決定清單加面向、局部關係圖，還是全圖。
