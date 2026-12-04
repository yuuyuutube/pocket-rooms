# ROADMAP

| 階段 | 內容 | 狀態 |
| --- | --- | --- |
| STAGE 0 架構與美術基準 | 專案架構、等角格子、座標轉換、家具 schema、美術規範、參考場景、美術樣本 | 完成 |
| STAGE 1 可遊玩的房間引擎 | 地板牆面、房間大小、相機、收藏欄、放置 / 移動 / 旋轉 / 複製 / 刪除、碰撞、遮擋、Undo/Redo、儲存、初始家具、範例房間與空房間、編輯 / 瀏覽模式 | 完成 |
| STAGE 2 空間細節與進階布置 | 承載面與堆疊、父子移動、地毯、壁掛、逐格地板、左右牆壁紙、拍照模式（無 UI 高解析 PNG）、房間封面 | 完成 |
| S0′ 空間底層 | 放置模式、三維碰撞、碰撞體積與美術分離、建造高度範圍、匯入時限制高度、角色預留欄位 | 完成 |
| S1′ / S2′ 空間建造 | 懸空物件、高度平面與吸附（1、1/2、1/4、1/8）、貼面放置、地面投影與導引線、積木頂面放家具、3D 複製 / 旋轉 / 升降、點選循環 | 完成 |
| STAGE 2.5 BLOCK STUDIO | 見下 | 進行中（積木、材質、範例房間已完成） |
| STAGE 3 家具素材工坊 | 見下 | 完成 |
| STAGE 4 長期遊玩基礎（MY WORLD） | 見下 | 完成，v1.0 驗收見 docs/ACCEPTANCE_V1.md |
| STAGE 5.2 功能性家具引擎 | 見下 | 資料欄位已預留 |
| STAGE 5+ | 動態 / 互動家具、日夜天氣、角色、小鎮、多人 | 不在目前範圍 |

## STAGE 2.5｜BLOCK STUDIO

已完成：7 種資料化尺寸（方塊、半方塊、薄板、長薄板、大薄板、長方塊、柱）、12 種材質（不透明 / 半透明 / 透明）、積木分頁、「空中積木實驗室」範例（懸空島、薄板空中階梯、複層夾層、空中走廊、錯視圖形）。

待做：

1. 高度篩選：隱藏某高度以上的物件、只顯示單一層，方便在高樓層內部擺放。
2. 批次擺放：拖曳拉出一整排 / 一整片積木（一次 Undo）。
3. 錯視拍照選項：關閉陰影與導引線、固定視角的「完美對齊」提示。
4. ~~大量積木效能：深度排序加入空間雜湊（1000+ 件）~~ STAGE 4.7 完成（1152 塊：重畫 3 ms、拖曳每步約 4 ms，docs/PERFORMANCE.md）。下一步：拖曳時只重排被移動物件附近。
5. 跨承載面的家具（一張大桌子跨兩塊板子）：需要「合併承載面」或改以支撐判定。
6. 更多尺寸（斜坡、階梯、圓柱）只需在 `BLOCK_SIZES` 加資料；斜坡需要非箱形碰撞體積（多個 `LocalBox` 近似）。

## 未來角色（STAGE 5+，欄位已預留）

- 只走在 `walkableSurfaces`（與家具承載面 `surfaces` 分開）。
- 一步跨上 ≤ 0.5、跳上 ≤ 1.25、跨越水平間隙 ≤ 2、往下跳不限高度、站立處上方淨空 ≥ 1.5（角色高度）。
- 路徑節點 `(x, y, standZ)`，同一個 x、y 可以有多層；積木的 `standable` / `jumpable` 決定能否站上 / 跳上。

## STAGE 3｜家具素材工坊 FURNITURE LAB

規格：`docs/stage3.md`。子階段：3.0 架構盤點與素材規範 → 3.1 基礎工坊 → 3.2 進階空間屬性 → 3.3 地板與壁紙 → 3.4 AI 素材生產助手 → 3.5 結構化匯入與素材安全。進度與未完成事項見 `docs/FURNITURE_LAB.md` 與 DEVELOPMENT_LOG。

3.0–3.5 已完成，並以原創系列「小小家具工房」（`public/packs/little-workshop/`）走完匯入管線驗收。留到 STAGE 4：完整素材包 `.pocketpack`、全量備份 / 還原、大量素材的縮圖延遲載入與貼圖釋放（見 FURNITURE_LAB §10）。

## STAGE 4｜長期遊玩基礎

已完成：多房間、房間複製 / 重新命名 / 刪除、單一房間 JSON 匯出入、封面、自動縮圖、最愛、最近使用、搜尋、系列分頁。

STAGE 4（MY WORLD，目標 v1.0，需求見 `docs/stage4.md`）分批進行：

- [x] 4.0 資料盤點、舊版資料樣本、測試資料庫 `?world=`、基本完整備份 / 取代還原（DATA_MIGRATION.md、WORLD_BACKUP.md）
- [x] 4.1 MY WORLD：房間分類、標籤、最愛、封存、快照、完整 ID 重新對應的複製、建立選項（MY_WORLD.md）
- [x] 4.2 家具收藏冊與系列圖鑑（FURNITURE_COLLECTION.md）
- [x] 4.3 FURNITURE PACK 匯入 / 匯出與更新（FURNITURE_PACK_FORMAT.md §1）
- [x] 4.4 多選、群組與 BLUEPRINT
  - [x] 4.4a 多選、框選、整組移動 / 旋轉 / 升降 / 複製 / 收回、群組、選取清單與重疊清單（ROOM_ENGINE.md §6.2）
  - [x] 4.4b BLUEPRINT：資料格式、收藏庫、整組放置與旋轉、匯入匯出、範例藍圖（BLUEPRINT_SCHEMA.md）
  - [x] 4.4c 進階建造工具：吸管、批次擺放、樓梯、高度篩選 / 隱藏（ROOM_ENGINE.md §6.4）
- [x] 4.5 PHOTO STUDIO 比例、解析度、樣式、相簿（docs/PHOTO_STUDIO.md）
- [x] 4.6 WORLD BACKUP 完整版：輕量 / 選擇性、合併還原、儲存空間管理、安全清理（docs/WORLD_BACKUP.md）
- [x] 4.7 效能、回歸、文件、v1.0 驗收
  - [x] 4.7a 壓力世界、漸進式清單、家具格子記憶化、貼圖釋放（docs/PERFORMANCE.md）
  - [x] 4.7b 深度排序（格子候選 + 堆積）、刪除確認後使用當下的房間、驗收工具與真實系列家具包測試
  - [x] 驗收報告 docs/ACCEPTANCE_V1.md；v1.0 Release Notes 草稿 docs/RELEASE_NOTES_v1.0.md（版本號 `GAME_VERSION` 仍是 0.4.0，等確認後再改成 1.0.0）

STAGE 4 之後留下的已知限制：見 docs/PERFORMANCE.md「已知限制」與 docs/ACCEPTANCE_V1.md「未完成 / 限制」（沒有實體手機驗收）。

## STAGE 5 以後

動態家具（`animation` 預留欄位）、互動家具（`interactionPoints`）、日夜與天氣（`environmentSettings` 擴充）、角色、小鎮（每個房間是一個場所）、朋友來訪。

## STAGE 5.2｜功能性家具引擎（正式需求）

資料欄位已在 STAGE 3 預留（`abilities`、`functions`、`limits`、`customState`、`RoomData.functionState`，見 FURNITURE_SCHEMA「功能性家具」）。欣賞模式的觸發接點也已預留（`studio/functions.ts` 的 `FunctionHost`、`Studio.tap`），5.2 只需要實作 Registry 並註冊到 `studio.functionHost`。

1. **Function Registry**：內建、可信任的功能表（`room.bgm`、未來的 `room.weather`、`room.portal` 等），每個功能宣告參數 schema、觸發方式、作用範圍與移除行為。家具資料只能指名功能與傳入純值；匯入的 JSON / SVG / 素材包永遠不執行程式碼。
2. **共用功能**：CD 播放器、唱機、音樂盒都綁定 `room.bgm`，差異只在參數（曲目、音量）與外觀。
3. **限制系統**：放置限制與啟用限制分開，範圍為個體 / 房間 / 世界 / 功能類型；違反限制時在擺放或啟用的當下說明原因，不默默失敗。
4. **狀態**：個體狀態（`customState`）、房間狀態（`functionState`）、世界狀態（新 store）；移除家具時依 `onRemove` 停止或保留效果。
5. **模式分離**：編輯模式點選 = 選取；欣賞模式點選 = 觸發功能。
6. **無強迫機制**：不做經營數值、每日任務或照顧義務。世界管理必要功能（例如切換背景音樂、天氣）一律保留一般 UI 入口，移除家具不會造成死鎖。
7. **FURNITURE LAB 擴充**：在工坊為家具選擇既有功能並調整參數（下拉 + 參數表單），不需要寫程式。
8. 不破壞房間引擎、工坊與自由空間建造；功能停用時家具仍是普通家具。
9. **功能槽位（Functional Slot）**：目前沒有這個欄位；需要時加在 `FurnitureDefinition`（可選欄位，不需要遷移）。
10. **集中式限制判定**：目前沒有任何地方檢查 `limits`。實作時做成一個共用的判定（輸入：世界、房間、要加入的實例），擺放、複製、批次擺放、藍圖放置、房間匯入、家具包匯入、世界合併都呼叫同一個，不要各寫一套（stage4.md §14）。
