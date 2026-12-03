# FURNITURE LAB｜家具素材工坊

STAGE 3 的家具素材生產工具。規格：`docs/stage3.md`。本文件記錄**目前實際完成**的內容；未完成事項列在最後。

## 1. 開發前盤點（STAGE 3.0）

| 項目 | 盤點結果 |
| --- | --- |
| 引擎 | 2:1 等角，`gridToScreen(x, y, z) = ((x−y)·48, (x+y)·24 − z·48)`；占地、三維碰撞（`collisionVolumes`）、承載面與父子堆疊、壁掛、地毯、空間物件都由資料驅動（`src/engine/*`）。 |
| 家具定義 | `FurnitureDefinition`（`src/model/types.ts`）。內建家具為程序化 SVG（`art.kind = 'procedural'`）；`art.kind = 'image'`、`ImageView { assetId, mirrorOf, anchor, scale }` 在 STAGE 0 已預留，`TextureStore` 已支援圖片與鏡像。 |
| 錨點 | 所有家具的錨點都是「占地中心、底面高度」：引擎把貼圖的錨點放在 `gridToScreen(中心x, 中心y, z0)`。圖片家具同一規則。 |
| 貼圖快取 | key = `id@updatedAt|variant|rotation|resolution|frame`；修改定義（`updatedAt`）自動重畫，所有個體共用同一張貼圖。 |
| 持久化 | IndexedDB（idb）。`furniture`、`assets`、`collections` store 已存在但未被使用；`FurnitureCatalog.loadCustom()` 已存在。 |
| 地板 / 壁紙 | 程式繪製的平面圖樣，房間背景一次投影（`render/backdrop.ts`）；材質以 id 存在房間資料中。 |
| UI | Preact + 自訂控制項（無原生 select / checkbox / radio / confirm / alert），MDI 圖示。 |
| 尚未完成的既有項目 | STAGE 2.5：高度篩選、批次擺放、錯視拍照選項、大量積木空間雜湊、跨承載面家具、斜坡等新形狀。STAGE 4：完整備份 / 還原、素材包、收藏欄虛擬列表、收藏冊排序、拍照比例 / 相框、多選。這些不在 STAGE 3 範圍。 |

## 2. 資料與儲存（STAGE 3.0 完成）

- `FURNITURE_SCHEMA_VERSION = 2`：只新增可選欄位（圖片處理紀錄、變體圖片、建築零件 `art.kind = 'part'`、封存、製作者 / 來源、環境 / 材質標籤、功能性家具預留欄位）。詳見 FURNITURE_SCHEMA。
- IndexedDB version 2：新增 `drafts`（草稿）與 `materials`（自訂地板 / 壁紙）。
- 圖片以 SHA-256 內容雜湊為 id，同一張圖只存一次（`putAssetDedup`）。原圖與處理後的圖分開保存。
- `FurnitureCatalog`：`publish()` 立即加入收藏欄並通知 ROOM STUDIO 重畫（不需重新整理）；`setArchived()` 封存（收藏欄隱藏、房間照常）；`setOverlay()` 供測試室暫時使用未發布的定義（不寫入任何資料）。
- 自訂地板 / 壁紙在啟動時解碼一次並註冊（`art/customMaterials.ts`），背景快取 key 含材質版本，發布後即時重畫。
- 驗證：`src/model/furnitureSchema.ts`，瀏覽器匯入、草稿載入與 CLI 共用；每個問題都有欄位路徑。

## 3. 參考資源（`docs/reference/`）

由 `npm run reference` 從引擎常數產生：

| 檔案 | 內容 |
| --- | --- |
| `grid-tile-2x.png` | 單格地板與錨點（2x） |
| `standard-cube-2x.png` / `standard-plate-2x.png` | 1×1×1 方塊、1×1×⅛ 薄板（實際 BLOCK STUDIO 圖） |
| `scale-chart.png` | 餐椅、小圓桌、雙人沙發、單人床與二頭身人偶 |
| `rotations.png` | 四個方向（綠色箭頭 = 正面朝向） |
| `template-*-r0-2x.png` + `.json` | 透明繪製模板；`.json` 給出畫布大小、`anchor`、`scale`，畫在模板上的圖可直接匯入 |
| `sheet-2x1-all-rotations.png` | 2×1 家具四方向模板 |

參考圖標記：粉紅菱形 = 占地、紅色虛線 = 高度箱、紫色刻度 = 高度尺（每 ¼ 一格）、紅色十字 = 錨點、藍色 = 承載面、綠色箭頭 = 正面、黃色 = 光源方向。

## 4. 工坊 UI 架構

- 入口：ROOM STUDIO 頂列的工坊按鈕；全螢幕覆蓋層，關閉即回到原本的房間（房間狀態不變）。
- 版面（桌機優先）：左側收藏庫（新增、搜尋、分類 / 系列篩選、草稿 / 已發布 / 封存）、中央大型預覽（Canvas 2D，與引擎同一投影）、右側屬性面板（分頁）。手機寬度改為上下排列，所有拖曳同時支援滑鼠與觸控。
- 預覽與引擎共用 `gridToScreen`、旋轉函式與錨點規則；參考物件（方塊、薄板、餐椅、桌子、沙發、杯子、牆、門框）直接使用內建模型，不會被儲存。
- 狀態：未儲存 → 草稿已儲存 → 驗證失敗 / 可使用 → 已發布。草稿與房間完全分離；只有發布才會寫入 `furniture` store。
- 測試室：在 ROOM STUDIO 開一個不存檔的臨時房間，以 `setOverlay` 放入草稿定義，使用真正的引擎；離開後回到原房間。
