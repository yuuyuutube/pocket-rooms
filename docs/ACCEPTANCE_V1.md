# v1.0 驗收報告（STAGE 4.7，2026-12-04）

依 `docs/stage4.md` §14、§15、§17、§18 逐項記錄。「測試」是 `npm test` 的自動化測試（29 個檔案、247 項，全部通過）；「瀏覽器」是在獨立測試世界（`?world=`）實際操作，**沒有開啟玩家的世界**。環境見 [PERFORMANCE.md](PERFORMANCE.md)：桌機 Chromium；**沒有在實體手機上驗收**，手機版面只在先前階段以 375 px 視窗模擬過。

## §17.1 房間管理

| 項目 | 結果 | 依據 |
| --- | --- | --- |
| 多個不同尺寸房間、各自獨立 | 通過 | 測試 `data`「stores several rooms independently」；瀏覽器：8×8、24×24 與 61 個房間的世界 |
| 複製後不影響原房間、承載關係正確複製 | 通過 | 測試 `myworld`「gives every instance a new id and remaps parent links」「duplicates … never share instance ids」 |
| 懸空方塊高度保留 | 通過 | 測試 `spatial` 10 + 17；瀏覽器：z = 2 方塊與 z = 2.5 薄板重新整理後不變 |
| 房間封面更新 | 通過 | 4.1 / 4.5 瀏覽器驗收（DEVELOPMENT_LOG）；本次：照片設為封面後備份還原仍可載入 |
| 切換房間後相機正確 | 通過 | 瀏覽器：A 房間放大到 1.563，切到 B（1.0）再回來仍是 1.563，重新整理後也是 |
| 舊版房間可開啟 | 通過 | 測試 `backup`「legacy data samples」（`tests/legacy/`） |

## §17.2 家具收藏

| 項目 | 結果 | 依據 |
| --- | --- | --- |
| 大量家具搜尋與分類 | 通過 | 1100 件：圖鑑開啟 15 ms、搜尋 < 30 ms；測試 `collection`「matches name, series, size, colour, tags …」 |
| 最愛與最近使用 | 通過 | 測試 `myworld`「favourite / category survive undo and redo」；4.2 瀏覽器驗收 |
| 系列與家具關係 | 通過 | 測試 `collection`「series membership …」 |
| 封存家具不會從舊房間消失 | 通過 | 測試 `lab`「publishes … archives without breaking resolution」；瀏覽器：5 件封存家具仍在房間中，備份還原後也是 |
| 查看家具用在哪些房間 | 通過 | 測試 `collection`「counts per room, keeps snapshots apart …」 |
| 型錄匯出 | 通過 | 系列型錄海報 PNG（4.2 瀏覽器驗收） |

## §17.3 家具包

| 項目 | 結果 | 依據 |
| --- | --- | --- |
| 合法家具包一次匯入、重複匯入不重複素材 | 通過 | 測試 `pack`「installs into an empty world; importing the same pack again duplicates nothing」 |
| 不合法資料的錯誤提示 | 通過 | 測試 `lab-pack`「reports missing files, bad images and field errors with their paths」 |
| 選擇性匯入處理依賴 | 通過 | 測試 `pack`「rooms need their furniture: missing selections are flagged …」 |
| 更新不破壞舊房間 | 通過 | 測試 `pack`「update: … placed furniture never disappears」 |
| 匯出後在乾淨環境重新匯入 | 通過 | 測試 `pack`「exported pack … rebuilds everything in a clean world」 |
| 惡意素材包不執行程式 | 通過 | 測試 `pack`「refuses newer pack formats, external resources and never touches scripts」「stops zip bombs」 |

## §17.4 Blueprint

| 項目 | 結果 | 依據 |
| --- | --- | --- |
| 不同高度一起儲存、放置後相對位置不變 | 通過 | 測試 `blueprint`「places every item … heights included」「free-floating blueprints keep heights」 |
| 父子關係、多格家具旋轉 | 通過 | 測試 `blueprint`「stores … carried items by link」「turns the whole layout; four turns give the same blueprint back」 |
| 不合法碰撞阻止、外部承載依賴提示 | 通過 | 測試 `blueprint`「reports every illegal item … never partially placed」「never silently floats an item whose support is not selected」 |
| 每次放置都是獨立實例、修改不影響其他房間 | 通過 | 測試 `blueprint`（新 id）、`pack`（匯入後新 id） |
| Undo / Redo 整組 | 通過 | 測試 `buildtools`「batch: preview, then one undo step」、`group`「dragging a multi-selection moves all of it in one undo step」 |
| 錯視藝術還原後保持構造 | 通過 | 測試 `spatial` 7、10 + 17；瀏覽器：480 件的房間備份還原後完全一致 |

## §17.5 PHOTO STUDIO

| 項目 | 結果 | 依據 |
| --- | --- | --- |
| 不含編輯 UI、透明背景、不同比例不拉伸、高解析度 | 通過 | 測試 `photostudio`（版面、比例、輸出尺寸、取景不變形）；4.5 瀏覽器驗收：六種樣式（含透明背景）× 不同比例實際輸出、9734×4930 實拍成功；本次瀏覽器：拍照模式正常開啟、編輯輔助隱藏 |
| 超出裝置能力時提示 | 通過 | 測試 `photostudio`「size guard: too large is refused with a lower size that works」 |
| 可作為房間及系列封面 | 通過 | 本次瀏覽器：照片設為房間封面與系列封面，備份還原後仍在 |
| 重新布置不改變歷史照片 | 通過 | 照片是獨立的圖片資料（測試 `photostudio`「photo album storage」） |

## §17.6 世界備份

測試世界 `perf47`（上述壓力世界）另外加入：房間快照、5 件仍在房間中的封存家具、最愛、家具與地板草稿、照片做房間封面與系列封面。內容涵蓋多個房間、自訂家具、自訂地板與壁紙、變體、承載關係、懸空積木、多層薄板、藍圖、系列、最愛、照片、封存家具、草稿。

| 步驟 | 結果 |
| --- | --- |
| 1. 完整匯出 | 71.4 MB，0.4 s |
| 2. 在獨立測試世界還原 | 全新的 `rt47c`，與 UI 相同的流程（先凍結自動儲存）約 1 s |
| 3–9. 比對數量、素材、配置、高度、承載、藍圖、封面與照片 | 重新整理後逐筆比對：rooms 62（含快照）、furniture 1100、materials 24、collections 24、blueprints 320、photos 120、drafts 2 完全相同；4664 張圖片的 SHA-256 全部相同；設定全部相同。大型房間 480 件、84 件有父家具、0 件孤兒，高度 0 / 1 / 2 / 2.5 |
| 10. 重新整理 | 通過（上面的比對就是重新整理後做的） |
| 11. 重複匯入 | 再合併同一份備份：新增 0、相同 1649 |
| 12. 合併世界 | 新世界 `rt47m` 有自己的房間和一件 id 相同但內容不同的家具：自己的房間保留；衝突家具保留本機版本，備份版本成為 `-r2`「（備份）」；2718 張不同的圖片寫入（備份中相同內容的圖片只存一份），沒有任何紀錄指向不存在的圖片 |
| 13. 損壞備份 | 截斷、非 ZIP、資訊檔損毀、圖片資料中段損毀：都在預覽時拒絕並說明（例如「備份檔已損毀（assets/stress-photo-3.png）」），不寫入任何東西 |
| 14. 容量不足與寫入失敗 | 模擬瀏覽器剩餘 1 MB：取代與合併都拒絕。寫入到第 3000 張圖片時注入 IndexedDB 錯誤：取代與合併都整個中止，目前的世界（含一個備份裡沒有的設定）完全不變 |

工具：`src/dev/acceptance.ts`（見 WORLD_BACKUP.md「v1.0 驗收」）。

## §15 真實家具系列

雪見溫泉旅館、綿羊迎春・福氣小町、暖木聖誕小屋都已在 master（內建系列，不是外部家具包）。

| 項目 | 結果 | 依據 |
| --- | --- | --- |
| 方向、變體、承載面、動效、示範房間合法 | 通過 | 測試 `snowview`、`sheepNewYear`、`christmas`、`seasonalIntegration` |
| 系列封面、型錄、地板與壁紙、壁掛、大型家具、桌面小物 | 通過 | 上述測試與 4.2 / 4.3 瀏覽器驗收 |
| 家具包匯出與匯入、藍圖 | 通過 | 新測試 `pack`「Snowview Inn, Sheep New Year and Christmas rooms and a Snowview blueprint rebuild in a clean world」：三個示範房間與雪見茶席藍圖匯出成家具包，在乾淨世界匯入後配置完全相同、全部合法；內建家具以引用傳遞，不產生複本 |
| 版本更新、建築零件、匯出與還原 | 通過 | 測試 `pack` 更新流程；積木在 `spatial`；世界備份見 §17.6 |
| 批次匯入 | 通過（以「小小家具工房」與測試家具包） | 季節系列是內建內容，不需要匯入 |

其他 Agent 的分支（`art/seasonal-exteriors`、`art/snowview-onsen-2027`）沒有合併、沒有修改。

## §14 功能性家具的相容性

已保留（資料欄位，沒有執行任何功能）：`functions[].functionId / params / trigger / scope / onRemove`、`limits.placement / activation`（範圍 furniture / room / world / functionType）、實例 `customState`、房間 `functionState`。家具包、房間複製（id 重新對應）、藍圖（`customState`）、世界備份、家具版本更新都原樣保留（測試 `lab`「keeps functional furniture as inert data」「round-trips functionState」、`functions`）。

尚未實作、已記錄於 ROADMAP：功能槽位（Functional Slot）欄位；集中式的放置限制判定（目前沒有任何地方檢查 `limits`，未來擺放、藍圖、房間匯入要共用同一個判定）。

## §18 回歸

| 功能 | 結果 | 依據 |
| --- | --- | --- |
| 放置、拖曳、旋轉、複製、刪除 | 通過 | 瀏覽器（新測試房間）：書桌放置、咖啡杯放到桌面、拖曳書桌杯子跟著走、旋轉、連同杯子複製、刪除前確認、Undo / Redo；測試 `engine`、`group` |
| 碰撞、深度排序、承載面、堆疊 | 通過 | 瀏覽器：沙發放到書桌上被拒絕；測試 `engine`、`depthsort`、`surfaceOrder` |
| 壁掛、地板、壁紙 | 通過 | 瀏覽器：畫掛在左牆、整片地板、兩面壁紙；測試 `engine` 10 |
| 懸空方塊、薄板、空中平台、空中階梯、複式閣樓、自由高度、錯視 | 通過 | 瀏覽器：z = 2 方塊、z = 2.5 薄板；測試 `spatial` 1–17、`buildtools` |
| 家具素材工坊、自訂家具匯入與發布、AI 規格產生器 | 通過 | 瀏覽器：工坊正常開啟；測試 `lab`、`lab-pack`、`lab-brief`、`lab-material`、`lab-spatial` |
| Undo / Redo、資料持久化 | 通過 | 瀏覽器：重新整理後配置、高度、承載、壁掛、地板、壁紙、相機都在；測試 `data` |

本次驗收中修正的問題：刪除（或整組收回）確認後改用當下的房間資料，避免用到確認前的舊資料、避免產生空的 Undo 步驟（只有用程式重複呼叫時會發生，一般操作時對話框會擋住）。

## 未完成 / 限制

- 沒有在實體手機上驗收。
- STAGE 2.5 BLOCK STUDIO 尚有待做項目（錯視拍照選項、跨承載面的家具、斜坡等更多尺寸），見 ROADMAP。
- 效能限制見 [PERFORMANCE.md](PERFORMANCE.md)「已知限制」。
- 功能性家具只有資料欄位（STAGE 5.2）。
