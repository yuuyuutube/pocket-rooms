# POCKET ROOMS

私人微縮世界・房間布置與家具收藏遊戲。2D 等角（isometric）房間布置，靈感來自 Ameba Pigg 時代的可愛紙娃娃房間，但美術與程式皆為原創。

純前端、靜態部署、無後端。所有資料存在瀏覽器 IndexedDB。

## 啟動

需要 Node 18 以上（開發時使用 Node 22）。

```bash
npm install
npm run dev        # http://localhost:5188/
npm test           # vitest：引擎規則、資料安全
npm run build      # 型別檢查 + 產出 dist/（可放任何靜態主機，路徑為相對路徑）
```

常態家具美術檢視頁：`http://localhost:5188/gallery.html`（二頭身比例人偶、家具四方向、白 / 灰底切換；`?only=mfr-bed` 篩選、`?s=2` 放大、最高 `?s=6`，`?v=8` 查看全部配色）。這是正式保留的檢視入口，不是一次性測試頁；`npm run build` 也會輸出 `dist/gallery.html`，部署後可在網站同一路徑開啟。頁面直接讀取目前的內建家具定義。

聖誕節系列：`gallery.html?collection=warm-christmas&s=1.5&v=8`；三款外景：`gallery.html?only=exterior`。

## 美術方向

家具採用適合二頭身角色的比例、無描邊色塊與固定明暗分面。2026-12-02 已更新桌椅、沙發、床具與全套家具上色；角色人偶僅存在於美術檢視頁。完整尺度與製作規則見 [家具美術規範](docs/FURNITURE_ART_GUIDELINE.md)。

## 目前可以做什麼（STAGE 0–3、空間建造、BLOCK STUDIO 第一部分）

- 第一次開啟會建立四個房間：布置好的「我的房間」、可自由布置的「空房間」、美術基準用的「尺寸參考」，以及自由三維建造範例「空中積木實驗室」。
- 第一次進站會跑一次導覽：逐一聚焦真實的介面並說明；右下縮放列的問號可以再看一次。
- 編輯 / 瀏覽模式切換、拍照模式。
- 家具收藏欄：分類、最近使用、最愛、主題系列、搜尋；點一下開始擺放（滑鼠可連續擺放），或直接把家具往上拖進房間（滑鼠與觸控皆可）。
- NEW 新品專區：顯示本次指定上架的家具與外景；「暖木聖誕小屋」系列包含 12 款設計（禮物盒分方盒 / 長盒，共 13 件家具），聖誕樹與兩種禮物盒各有三種配色。
- 房間外景：靜謐雪松林、聖誕小鎮、極光雪夜；點選套用，各房間獨立保存，支援復原、重做與 JSON 匯出入。選「純色背景」可收起外景。
- 輕量動效：壁爐逐格火焰、熱可可蒸氣、聖誕樹燈明滅、水晶球飄雪、外景雲朵移動與星光閃爍。跟隨系統「減少動態效果」設定；分頁在背景時暫停。家具檢視頁保留靜態方向圖，動效可在房間中觀看。
- 在「我的房間們 → 新房間 → 聖誕小屋」建立已布置的範例房。
- 擺放、移動、旋轉、複製、刪除、變更顏色；碰撞與邊界檢查；正確的前後遮擋。
- 桌面 / 櫃面 / 床面 / 牆面層架上的小物堆疊，移動或旋轉家具時上面的物品一起跟著走。
- 地毯、壁掛家具、逐格地板（畫筆 / 框選 / 整片填滿）、左右牆壁紙、隱藏單面牆。
- 房間大小、背景色、格線開關。
- 自由三維空間建造：積木（方塊、半方塊、1/8 薄板、長 / 大薄板、長方塊、柱；不透明 / 半透明 / 透明）可以懸空、疊高、貼著其他物件放；高度吸附 1、1/2、1/4、1/8；積木頂面可以擺一般家具；碰撞以真正的三維空間判斷，可做錯視作品。
- 多選與群組：Shift 點選 / 框選（觸控用縮放列的多選開關）、整組移動 / 旋轉 / 升降 / 複製 / 收回（保留每件的高度與桌上小物，不合法時說明哪一件、為什麼）、建立群組、選取同種家具 / 同高度 / 連同上面的物品、重疊家具清單。
- 建造工具：吸管（點房間裡的家具，連續擺放同一種、同顏色、同方向、同高度）、批次排列（沿方向重複、矩形填充、往上疊、間距）與階梯（方向、階數、每階距離與高度差），先預覽再確認、整批一步 Undo；高度篩選（隱藏上方、只編輯一層、隱藏一層）。
- 藍圖：把選取的家具（或群組）連同桌上小物存成藍圖（原點、分類、標籤、封面），在收藏欄或藍圖收藏庫整組放置與旋轉（不合法時說明哪一件、為什麼），在測試房間編輯後存成新版本；6 個範例藍圖；藍圖可放進家具包匯入匯出。
- Undo / Redo、自動儲存（另有手動儲存）、儲存狀態顯示。
- FURNITURE PACK：匯入家具包 ZIP（預覽、選擇項目、安全更新既有家具、示範房間與依賴檢查、版本更新不讓已布置的家具消失），匯出整個系列（含示範房間、地板壁紙、自動 manifest），可在全新的世界完整重建。
- 家具收藏圖鑑：大圖瀏覽、搜尋（名稱 / 系列 / 標籤 / 尺寸 / 顏色）與進階篩選、自訂標籤、封存、每件家具用在哪些房間；系列型錄頁、系列編輯與合併、型錄海報 PNG 匯出。
- 我的房間們（MY WORLD 收藏冊）：分類（可自訂）、標籤、最愛、最近使用、封存、搜尋與排序；從空白（尺寸、地板、壁紙）、範例或檔案建立房間；完整複製；手動快照與還原；每間房間記住上次的鏡頭。
- 世界備份：房間列表右上可把整個世界（房間、自製家具與素材、工坊草稿、圖片、偏好）匯出成一個 ZIP，或從備份還原（先驗證並預覽，確認後才取代）。網址加 `?world=名稱` 可開一個獨立的測試世界。
- 拍照：隱藏所有 UI 與格線、背景色或透明、自動裁切或目前畫面、1x/2x/4x 高解析度 PNG、設為封面。
- 拍照可切換「包含外景」；關閉後搭配透明背景，輸出單獨的房間剪影。房間封面與自動縮圖包含房間設定的外景。
- 家具工坊 FURNITURE LAB（頂列工具按鈕）：匯入 PNG / WebP 做成家具，逐方向圖片、錨點、縮放、占地、高度、碰撞體積、多層承載面、變體、擺放規則；在測試室試擺後發布，立刻出現在收藏欄。也能做地板與壁紙。
- AI 委託單：產生參考圖、透明繪製模板、圖片生成 Prompt、Coding Agent Prompt 與 JSON 範本。
- 匯入結構化家具檔（JSON / ZIP / 資料夾）並顯示逐件報告；單件匯出備份；修改已在房間使用的家具時先檢查影響。`npm run furniture:validate` 給外部 Agent 自我驗證。
- 範例系列「小小家具工房」（`public/packs/little-workshop/`）就是用這條管線製作並匯入的。

### 操作

| 操作 | 滑鼠 | 觸控 |
| --- | --- | --- |
| 選取 / 移動家具 | 點選 / 拖曳 | 點選 / 拖曳 |
| 平移畫面 | 拖曳空白處、右鍵或中鍵拖曳、Space + 拖曳 | 單指拖曳空白處 |
| 縮放 | 滾輪、觸控板捏合 | 雙指捏合 |
| 擺放家具 | 點收藏欄後在房間點擊（可連續）、或拖進房間 | 拖曳到位置後放開、或從收藏欄往上拖 |

| 調整積木高度 | 左側高度面板、`PageUp` / `PageDown`、`Shift` + 滾輪 | 左側高度面板（按鈕或拖曳刻度） |
| 選到被擋住的物件 | 在已選取的物件上再點一次 | 同左 |
| 吸管 | 縮放列吸管按鈕或 `I`，再點家具 | 縮放列吸管按鈕，再點家具 |
| 批次排列 / 階梯 | 選取後在選取列按批次排列；`Enter` 確認 | 同左（按鈕確認） |

快捷鍵（輸入文字時不觸發）：`R` 旋轉、`Delete` 收回、`Ctrl/Cmd+D` 複製、`Ctrl/Cmd+Z` 復原、`Ctrl/Cmd+Shift+Z` 重做、`Ctrl/Cmd+S` 儲存、`Esc` 取消、`G` 格線、`I` 吸管、`Space` + 拖曳平移、`PageUp` / `PageDown` 升高 / 降低。

## 文件

| 文件 | 內容 |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技術架構、模組分工、資料流 |
| [docs/ROOM_ENGINE.md](docs/ROOM_ENGINE.md) | 座標系統、放置規則、堆疊、碰撞、排序 |
| [docs/FURNITURE_SCHEMA.md](docs/FURNITURE_SCHEMA.md) | 家具 / 房間資料格式 |
| [docs/FURNITURE_ART_GUIDELINE.md](docs/FURNITURE_ART_GUIDELINE.md) | 家具美術規範、如何製作新家具 |
| [docs/FURNITURE_LAB.md](docs/FURNITURE_LAB.md) | 家具工坊：功能、資料流、各子階段說明 |
| [docs/FURNITURE_CREATION_GUIDE.md](docs/FURNITURE_CREATION_GUIDE.md) | 新增家具的三種流程、AI Agent 交付規則、驗證與匯入 |
| [docs/FURNITURE_PACK_FORMAT.md](docs/FURNITURE_PACK_FORMAT.md) | 結構化家具檔（STAGE 3）與 FURNITURE PACK：manifest、匯入預覽與更新規則、匯出、安全規則（STAGE 4.3） |
| [docs/BLUEPRINT_SCHEMA.md](docs/BLUEPRINT_SCHEMA.md) | 藍圖格式：項目、原點、依賴、版本、旋轉、放置、家具包內的藍圖 |
| [docs/MY_WORLD.md](docs/MY_WORLD.md) | 房間收藏冊：欄位、分類、複製、快照、封面 |
| [docs/FURNITURE_COLLECTION.md](docs/FURNITURE_COLLECTION.md) | 家具收藏圖鑑、系列型錄、使用紀錄、型錄海報 |
| [docs/DATA_MIGRATION.md](docs/DATA_MIGRATION.md) | 本機資料盤點、遷移規則、測試資料庫、協作邊界 |
| [docs/WORLD_BACKUP.md](docs/WORLD_BACKUP.md) | 世界備份 ZIP 格式與還原檢查 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 長期開發計畫 |
| [docs/DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md) | 目前進度、已知問題、交接注意事項 |

## GitHub Pages 與網站美術

`.github/workflows/pages.yml` 在推送 `master` 時執行測試、建置、產物驗證並部署 GitHub Pages。正式路徑為 `https://yuuyuutube.github.io/pocket-rooms/`，主頁與 `gallery.html` 都包含在部署中。

favicon 為常態系列配色的原創迷你房間；OG 圖是 1200×630 的留白房間插畫，只使用「我的第一個房間」家具，圖上沒有文字。`npm run brand` 從常態家具幾何重製 OG SVG / PNG、32px 圖示及 180px touch icon，並檢查系列來源；`npm run verify:build` 驗證正式產物的入口、相對路徑及圖片規格。

## 技術

TypeScript、Vite、PixiJS 8（場景）、Preact（HTML/CSS 介面）、idb（IndexedDB）、@mdi/js（圖示）、Vitest。
