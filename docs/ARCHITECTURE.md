# 架構

## 原則

1. **引擎與內容分離**：房間引擎只認得 `FurnitureDefinition` 的資料欄位（占地、高度、承載面、放置模式、碰撞體積…），從不認得「沙發」「桌子」「薄板」。新增家具、積木尺寸或系列不需要修改引擎。
2. **2D 畫面、3D 邏輯**：渲染仍是 2D 等角插畫（Pixi sprite），但每件物品在邏輯上是三維世界中的碰撞體積；碰撞、承載、遮擋都以世界座標計算，從不使用畫面重疊。
3. **定義 / 個體 / 房間 / 素材分離**：同一款家具放 100 次只會有 1 份定義與 1 份貼圖。
4. **單向資料流**：只有 `Studio` 會修改房間；Pixi 場景與 Preact 介面都是它的狀態的 view。
5. **純函式引擎**：`src/engine/*` 不碰 DOM、Pixi 或 IndexedDB，全部可在 Node 測試。

## 目錄

```
src/
  engine/      純邏輯：投影、幾何、解析、放置驗證、深度排序（無 DOM）
    config.ts      全域常數（格子大小、牆高、縮放上下限…）
    iso.ts         grid <-> screen、screen -> wall 投影
    geometry.ts    AABB、旋轉、占地、承載面、放置模式、碰撞體積工具
    resolve.ts     把房間的 instance 解析成世界座標 box（處理父子、孤兒、循環、空間物件高度）
    placement.ts   放置驗證（模式規則 + 一次三維碰撞）、吸附、承載面 / 地板 / 牆面 / 高度平面 / 貼面目標
    depthSort.ts   拓樸排序的前後遮擋
    group.ts       多選 / 整組操作：根與閉包、整組移動 / 旋轉 / 升降（整組驗證、逐件原因）、整組複製
  model/       資料格式與不可變操作
    types.ts       所有持久化型別 + SCHEMA_VERSION
    room.ts        createRoom、增刪家具、子樹複製、resize、History(undo/redo)
    validate.ts    匯入 / 讀取時的驗證、修復、遷移
    collection.ts  系列紀錄驗證、系列成員與順序、玩家筆記驗證
  art/         程序化美術工具（產生 SVG）
    iso3d.ts       3D 基本形 -> 等角 SVG（四個方向自動正確）
    color.ts       上色、固定明暗色塊
    materials.ts   地板與壁紙材質（canvas 繪製）
    exterior.ts    外景畫布、隨房間尺寸計算邊界及收藏欄縮圖；樹、房子、路燈的種子隨機配置
    scenery.ts     外景的立體物件（雪松、灌木、小屋、路燈），用與家具相同的 iso3d 零件
    svgPaint.ts    把 renderPrims 的 SVG 子集同步畫到 canvas（外景必須同步產生）
    models.ts      model id -> 產生函式的註冊表
  content/     內容（可擴充）
    define.ts      builtIn() 小幫手：把家具規格轉成 FurnitureDefinition 並註冊 model
    collections.ts 系列清單（含副標、簡介、發行日期）與「我的家具」預設系列
    releases.ts    NEW 專區的指定上架批次（不以 updatedAt 判斷新品）
    exteriors.ts   三款外景定義
    furniture/my-first-room/  初始系列 36 件
    furniture/block-studio/   積木：blockDef() 由尺寸資料產生全部積木
    furniture/christmas/      暖木聖誕小屋 13 件家具（含兩種禮物盒）
    rooms/seed.ts  範例房間（首次啟動四個；之後新增的範例以 seedLevel 只送一次）
  render/      Pixi 呈現
    backdrop.ts    地板 + 牆面整張預先合成（一張貼圖）
    textures.ts    家具貼圖快取（每種 定義×顏色×方向×解析度 一張）+ 點選用 alpha mask
    scene.ts       RoomScene：圖層、排序、陰影、高亮、點選、相機
    photo.ts       拍照：高解析度重畫房間（透明，指定 px）、隱藏編輯輔助、取景座標換算
    photoLayout.ts PHOTO STUDIO 幾何：畫布比例、輸出大小、取景（不變形）、裝置上限、樣式版面（純函式）
    photoCompose.ts PHOTO STUDIO 樣式合成（2D canvas）：背景、紙張、卡片、文字、家具列
    poster.ts      系列型錄海報（純 canvas）
  data/        IndexedDB
    db.ts          schema（rooms / furniture / collections / materials / drafts / blueprints / photos / assets / kv，DB v4）；`?world=` 測試資料庫
    photos.ts      相簿（STAGE 4.5）：照片紀錄 + 自己的兩張圖片，單一 transaction 儲存與刪除
    repo.ts        roomsRepo、furnitureRepo、prefs
    roomCategories.ts  房間分類（kv，可自由編輯）
    backup.ts      WORLD BACKUP：讀取整個世界、完整 / 輕量 / 選擇性打包 ZIP、驗證預覽、單一 transaction 取代或合併寫入（docs/WORLD_BACKUP.md）
    worldMerge.ts  選擇性內容（含依賴）、合併計畫：圖片依內容比對、衝突保留兩份、ID 重新對應（純函式）
    worldCare.ts   儲存空間統計、安全清理（交易內重查引用）、備份提醒
    assets.ts      圖片 Blob 存取（封面、未來的自訂家具圖）
    catalog.ts     FurnitureCatalog：內建 + 使用者家具、系列成員、玩家筆記（標籤 / 封存）、合併與複製
    furnitureSearch.ts  收藏搜尋、進階篩選、最近新增
    furnitureUsage.ts   家具 → 房間使用索引（掃描房間，不儲存）
    packs.ts       已安裝的家具包紀錄（kv installedPacks）
  studio/      編輯控制器
    studio.ts      狀態機：模式、工具、拖曳、擺放、塗地板、建造高度、Undo、存檔
    input.ts       Pointer Events：滑鼠 + 觸控 + 雙指縮放 + 滾輪
    shortcuts.ts   鍵盤快捷鍵
    functions.ts   功能性家具的觸發介面（STAGE 5.2 預留；欣賞模式點一下 → FunctionHost，編輯模式 = 選取）
  ui/          Preact 介面（全部自繪：沒有原生 select / checkbox / radio / alert / confirm）
    Tour.tsx     導覽：遮罩挖洞聚焦真實控制項 + 旁邊的說明泡泡；步驟在 TOUR_STEPS（CSS 選擇器 + 一句說明）
    HeightPanel.tsx  空間建造的高度面板（只在放置 / 選取空間物件時出現）
    WorldBackup.tsx  房間列表的「世界備份」：匯出、還原預覽與確認
    WorldPanel.tsx   MY WORLD 收藏冊（分頁、搜尋、排序、封面卡片）
    collection/      家具收藏圖鑑：CollectionPanel、FurnitureSheet、SeriesViews、SeriesEditSheet、PosterSheet、PackImport、PackExportSheet
    world/           RoomSheet（房間頁、快照）、NewRoomSheet（建立房間）、CategoryEditor、common
  lab/         FURNITURE LAB（延遲載入）
    LabApp.tsx     工坊版面：收藏庫、預覽、屬性面板、草稿 / 發布 / 封存
    draft.ts labStore.ts  新家具範本、草稿與發布、驗證
    imageOps.ts imageIO.ts  非破壞圖片處理（純函式）與瀏覽器解碼 / 編碼
    preview.ts     工坊預覽（Pixi，與房間共用繪製器）
    spatial.ts LabSpatial.tsx  碰撞體積、承載面、變體、擺放規則
    testRoom.ts    測試室場景（借用 Studio.enterSandbox）
    materialOps.ts materialPreview.ts LabMaterial.tsx  地板與壁紙工坊
    reference.ts brief.ts BriefView.tsx  參考圖、AI 委託單
    zip.ts         無相依 ZIP 讀寫
    packIO.ts packStore.ts LabImport.tsx  結構化家具檔 / 家具包：驗證（純函式，CLI 共用）、manifest 與示範房間、寫入、匯出、匯入報告
    packPlan.ts    家具包比對：新增 / 相同 / 修改 / 撞 ID / 移除、更新策略、房間依賴（純函式）
    packInstall.ts 家具包安裝：圖片、家具、材質、示範房間、系列、已安裝紀錄
    editSafety.ts  已發布家具的結構性修改檢查與房間遷移（純函式）
    hooks.ts       工坊擴充點（發布前檢查、測試室、匯入匯出按鈕）
  main.tsx     啟動：開 DB、首次種子資料、建立 scene/studio/input、render App
scripts/
  reference-assets.ts     產生 docs/reference/ 參考圖
  furniture-validate.ts   npm run furniture:validate（給 AI Agent 的素材驗證）
  little-workshop.ts      npm run pack:little-workshop（產生範例家具檔 public/packs/little-workshop/）
public/packs/little-workshop/  範例結構化家具檔（furniture.json + images/），也是匯入測試的固定資料
```

## 資料流

```
使用者輸入 ──► InputController / UI 按鈕 ──► Studio（唯一修改者）
                                              │ commit(next) → History.push(prev)
                                              │ emit()
                      ┌───────────────────────┴──────────────┐
                      ▼                                      ▼
        RoomScene.update(resolved room)            Preact useStudio() 重新 render
                      │                                      
            textures.load() 非同步完成 → 每 frame 最多重畫一次
```

- 拖曳 / 擺放時 Studio 產生「預覽房間」（`display`）餵給場景，不會進入 History；放開時才 `commit`。
- 存檔：每次 commit 後 700ms debounce 寫入 IndexedDB；頁面隱藏 / 關閉時立即寫入；`Ctrl+S` 或點雲朵圖示手動儲存。

## 主要技術決策（已定案）

| 決策 | 理由 |
| --- | --- |
| 家具美術以程序化 3D 基本形產生 SVG | 四個方向由同一份幾何自動投影，旋轉永遠正確；向量 → 任何解析度都清晰（拍照 4x）。未來的圖片型家具（STAGE 3）走同一套 `ArtSource` 介面。 |
| 一個家具 = 一個 sprite，排序在 CPU 做拓樸排序 | 等角遊戲經典作法；適合透明背景的 2D 色塊插畫。 |
| 承載面上的小物以 parent + localPosition 儲存 | 移動 / 旋轉桌子時小物自然跟隨；Undo 以整房快照處理，不會破壞父子關係。 |
| Undo 用整房快照 | 房間資料小（數百件 < 100KB），快照最不容易出錯。 |
| Pixi 場景 + HTML 介面 | 介面可用 CSS 做出精緻的玩具感，場景專心畫房間。 |
| 背景（地板＋牆）預先合成一張貼圖 | 地板與壁紙改變時才重畫；平時零成本。 |

## 效能設計

- 貼圖以 key 共用；切換房間後 `scene.releaseUnused()` 以 `TextureStore.prune()` 釋放閒置 20 秒以上、目前房間沒用到的貼圖（STAGE 4.7）。
- 長清單（收藏欄、收藏圖鑑、藍圖收藏庫）用 `ui/progressive.ts` 漸進顯示：先畫一批，捲到接近尾端再多畫；家具格子以 `memo` 包住，studio 更新不會重畫上千個格子。
- 深度排序以螢幕矩形的格子取得候選配對、就緒佇列用最小堆積（STAGE 4.7）：1152 塊的房間完整重畫約 3 ms（tests/depthsort.test.ts 與舊的全配對版本比對順序完全相同）。
- 實測數字、測試環境與已知限制見 [PERFORMANCE.md](PERFORMANCE.md)。
- 非同步貼圖完成只觸發「每 frame 一次」的重畫（避免回呼爆量）。
- 動效影格按定義、版本、配色、方向、解析度與 frame 共用快取；Pixi ticker 換貼圖，不以每一影格重新 render 介面或執行 BSP。四類家具使用 4–8 張影格，外景雲 / 星獨立 Graphics 層約 12.5 fps 更新。
- 動效尊重 `prefers-reduced-motion`，背景分頁停止計時。拍照以可巢狀、可重複釋放的 `freezeMotion()` 固定時間，載入同一影格的高解析貼圖；成功或失敗都恢復動效、相機、外景與編輯輔助。

## 自由三維空間（BLOCK STUDIO）

| 層 | 負責 |
| --- | --- |
| `model/types.ts` | `PlacementMode`、`LocalBox`、`SurfaceDef.kind`、角色預留欄位（全部可選，無需遷移） |
| `engine/placement.ts` | `validatePlacement` = 模式規則 + 一次三維碰撞；`contactTarget`（貼面）、`planeTarget`（高度平面）、`snapZ` |
| `studio/studio.ts` | `buildZ` / `zSnap` / `heightAuto` / `ghostZ`；`nudgeHeight`、`moveSelectedTo`；點選循環 |
| `render/scene.ts` | 懸空不畫陰影、地面投影與導引線、高度平面格線、`pickAll`、`fit` 含高建築 |
| `ui/HeightPanel.tsx` | 升高 / 降低、刻度軌道（滑鼠與觸控）、吸附間距、自動貼合 |
| `engine/group.ts` | 整組操作（STAGE 4.4）：只動根、承載物跟著走、整組驗證並回報每件原因 |
| `ui/GroupBar.tsx` | 多選列：選取清單、整組旋轉 / 升降 / 複製 / 群組 / 收回、選取更多、框選依據；單選列的重疊清單 |
| `model/blueprint.ts` | 藍圖型別、`sanitizeBlueprint`、分類與限制（STAGE 4.4b，`docs/BLUEPRINT_SCHEMA.md`） |
| `engine/blueprint.ts` | `captureBlueprint`（支撐檢查）、`anchorFor`、`supportedRotations` / `rotateBlueprint`、`placeBlueprint`（逐件驗證，新 id）；純函式 |
| `data/blueprints.ts` | `blueprints` store、變更通知、範例藍圖愛心、`nextVersion` |
| `content/blueprints.ts` | 6 個唯讀範例藍圖（由內建家具擷取） |
| `engine/array.ts` | 批次排列與階梯（STAGE 4.4c）：`arrayOffsets`、`buildArray`（每份以 `transformGroup` 驗證、放不下的逐份回報）；純函式 |
| `ui/BuildTools.tsx` | 批次排列列（排列 / 階梯、預覽、放不下的原因）與高度篩選列；吸管在 `Studio.eyedrop` |
| `ui/photos/shot.ts` | PHOTO STUDIO 拍照計畫（STAGE 4.5）：取景框與拍照共用同一份 `planShot`；`takeShot` 重畫房間再合成樣式 |
| `ui/WorldBackup.tsx` | 備份與資料面板（STAGE 4.6）：儲存空間與清理、三種匯出、還原預覽與合併 / 選擇 / 取代 |
| `ui/PhotoMode.tsx`、`ui/photos/PhotoAlbum.tsx` | 拍照列、取景框、結果頁；相簿（佔用空間、搜尋、批次刪除、封面）。`docs/PHOTO_STUDIO.md` |
| `ui/blueprints/*` | 藍圖工具列（工作室 `tool.kind === 'blueprint'`）、存成藍圖面板、藍圖收藏庫與詳細頁、測試房間編輯（sandbox，`sandboxControl.actions`） |

高度預覽與放置都在世界座標完成，所以與相機縮放無關；每次放置或調整高度只產生一個 Undo 步驟。
