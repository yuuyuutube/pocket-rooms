# 藍圖格式（BLUEPRINT SCHEMA）

STAGE 4.4b。藍圖是「一組既有家具的排列方式」，與房間無關的純資料：只用 ID 引用家具定義，**不複製任何美術**。放進房間時每一件都建立新的家具個體 ID；之後再編輯藍圖，已放進房間的那一份不會改變。

程式：`src/model/blueprint.ts`（型別、`sanitizeBlueprint`、限制、分類）、`src/engine/blueprint.ts`（擷取、錨點、旋轉、放置；純函式）、`src/data/blueprints.ts`（IndexedDB 存取）、`src/content/blueprints.ts`（範例藍圖）。介面在 `src/ui/blueprints/`。測試：`tests/blueprint.test.ts`、`tests/pack.test.ts`、`tests/backup.test.ts`。

## 1. 欄位

```json
{
  "id": "bp_k3x9…",
  "schemaVersion": 1,
  "name": "咖啡廳桌組",
  "category": "furniture-set",
  "tags": ["咖啡", "甜點"],
  "description": "……",
  "cover": "img-…",
  "createdAt": 1764720000000,
  "updatedAt": 1764720000000,
  "favorite": true,
  "archived": false,
  "version": 2,
  "family": "bp_first…",
  "origin": { "kind": "center" },
  "anchor": { "x": 1.5, "y": 1, "z": 0 },
  "bounds": { "w": 3, "d": 2, "h": 1.25 },
  "items": [
    { "key": "k1", "furnitureId": "table-long", "rotation": 0, "position": { "x": 0.5, "y": 0.5, "z": 0 } },
    { "key": "k2", "furnitureId": "cup", "rotation": 1, "position": { "x": 0, "y": 0, "z": 0 },
      "parentKey": "k1", "surfaceId": "top", "localPosition": { "x": 0.25, "y": 0.5 } }
  ],
  "dependencies": [
    { "furnitureId": "table-long", "name": "木製長桌", "builtIn": true },
    { "furnitureId": "fx_my-cup", "name": "我的杯子", "collectionId": "c_…", "rev": 1764700000000 }
  ],
  "rotations": [0, 1, 2, 3],
  "camera": { "zoom": 1 },
  "source": { "kind": "pack", "packId": "snowview-onsen", "version": "1.1.0", "key": "bp2" }
}
```

| 欄位 | 說明 |
| --- | --- |
| `id` | 藍圖 ID（英數字與 `_ - . :`，最長 80）。範例藍圖以 `sample-` 開頭。 |
| `schemaVersion` | 目前 1。比程式新 → 拒絕（匯入時提示「藍圖格式比這個版本新，請更新網站」）。 |
| `name` | 最長 60；空白時為「未命名藍圖」。 |
| `category` | `stairs` 階梯、`furniture-set` 家具組合、`building` 建築、`garden` 庭院、`sky` 空中平台、`shop` 店鋪設備、`art` 藝術裝置、`illusion` 錯視作品、`festive` 節慶裝飾。不認得 → `furniture-set`。 |
| `tags` | 最多 20 個、每個最長 24，去重。 |
| `description` | 最長 600。 |
| `cover` | 封面圖片的 asset id（`assets` store）。存檔時自動以畫布渲染產生。 |
| `favorite` / `archived` | 只有 `true` 會被保存。封存的藍圖不出現在一般列表，可取消封存或永久刪除。 |
| `version` / `family` | 見 §5。 |
| `origin` / `anchor` | 見 §3。 |
| `bounds` | 整組的外框（格）。藍圖座標系的最小角永遠是 0,0,0。 |
| `items` | 最多 2000 件，見 §2。 |
| `dependencies` | 見 §4。 |
| `rotations` | 所有家具都支援的四分之一轉向（永遠包含 0），見 §6。 |
| `camera` | 選填。錯視作品要從哪個縮放看（以「整個藍圖放進畫面」為 1）。 |
| `source` | 選填。由家具包安裝時記錄來源。 |

## 2. 家具項目

- `key`：藍圖內部的局部識別（擷取時依序為 `k1`、`k2`…）。放進房間時換成新的家具個體 ID。
- **根項目**（沒有 `parentKey`）：`position` 是這件家具外框的**最小角**（藍圖座標），`rotation` 是絕對方向。懸空建造與薄板的精確高度都保存在 `position.z`（例如 0.25、0.5），放置時不做任何高度量化。
- **承載項目**（有 `parentKey`）：與房間裡的子物件相同的相對欄位 — `surfaceId`、`localPosition`（**這件家具中心**在父物件局部座標的位置）、`rotation`（相對於父物件）。它的 `position` 不使用。
- `variant`、`customState`（小於 4KB）原樣保存。
- 驗證：`key` / `furnitureId` 格式不對的項目丟棄；重複的 `key` 只留第一個；指向不存在的 `parentKey` 或形成循環的連結會被切斷，該項目變成停在原位置的根項目。

## 3. 原點與錨點（§9.5）

`origin` 記錄玩家選的原點方式，`anchor` 是原點在藍圖座標中的實際位置。放置時，滑鼠 / 手指所在的位置就是錨點。

| `origin.kind` | 錨點 |
| --- | --- |
| `min` | 0,0,0（外框最小角，預設） |
| `center` | 外框底面中心 `(w/2, d/2, 0)` |
| `item` | 指定項目（`key`）的外框最小角，例如以桌子為準 |
| `custom` | 玩家輸入的 `x, y, z` |

放置時的格點：所有根項目都在整格上 → 以 1 格移動，否則以子格（`ENGINE.subGrid`）移動（`blueprintStep`）。

## 4. 依賴（§9.6）

每一種用到的家具一筆：

- `name`：存檔時的名稱，定義遺失時用來說明缺了什麼。
- `collectionId`：存檔時的系列。
- `builtIn: true`：內建家具。
- `rev`：自訂家具存檔時的 `updatedAt`。放置時定義的 `updatedAt` 不同 → 提示「家具已經改過」，但照常可以放。

放置時：

- 定義不存在 → 該件標記 `missing`，整組不能放。藍圖本身保留，不會被刪除或修改。
- 定義已封存 → 可以放，提示「已封存」。
- 收藏庫的詳細頁列出每個依賴的狀態（遺失 / 封存 / 已修改）。

### 支撐規則

存成藍圖時，選取內容會自動加上支撐它的祖先（`withSupports`）。如果某件家具是被選取範圍**外**的家具撐著的，必須明確選擇：

1. 「連同底下的家具一起存」（加入支撐物）；或
2. 「讓它們在藍圖裡懸空」— 只有所有受影響的家具都能懸空（spatial 定義）時才提供。

不能懸空的家具絕不會被默默改成懸空（`captureBlueprint` 回傳 `cannot-float`）。

## 5. 版本（§9.11）

- 每一個版本都是一筆獨立的藍圖紀錄。
- `version`：同一家族中的第幾版，第一版為 1。
- `family`：第一版的 ID；第一版自己沒有這個欄位。
- 「存成新版本」只是新增一筆紀錄（`nextVersion`），舊版本原封不動。
- 「另存成新藍圖」或「複製」會開始一個新的家族。
- 編輯在測試房間（工作室 sandbox）中進行，整個過程完全不寫入任何房間。

## 6. 旋轉（§9.8）

旋轉以藍圖自己的座標系為準：根項目的外框與錨點一起轉，轉完再把外框移回從 0,0,0 開始（`rotateBlueprint`）。

- 承載項目跟著父物件轉，因為它的方向本來就是相對的。
- 壁掛家具永遠不隨藍圖旋轉。藍圖裡有壁掛家具時，只能用原方向。
- 每件家具都必須有轉向後的圖；形狀對稱的定義（例如只有一面的正方形積木）會保持原本的朝向。
- `rotations` 只列出每件家具都做得到的方向。只有一個方向時，旋轉按鈕呈灰色，並提示「這個藍圖不能旋轉」。

## 7. 放置（§9.7）

`placeBlueprint(bp, catalog, room, at, { turns, idOf, archived })`：

- 錨點放在 `at`，每件家具都建立新的 ID。
- 每一件都用與手動擺放相同的規則逐件驗證（`validateMoved`），另外再檢查：
  - `ground`：地面家具不能懸空；
  - `wall`：壁掛家具必須落在它那一面牆上；
  - `missing`：家具定義遺失；
  - `rotation`：有家具沒有這個方向的圖。
- 不合法的家具會逐件回報原因（`GROUP_REASON_TEXT`），**絕不默默丟掉**。只要有一件不合法，整組就不能放。

工作室的藍圖工具（`tool.kind === 'blueprint'`）：

- 預覽以固定 ID 渲染，綠色表示可以放，紅色表示不行。
- 工具列有問題清單（家具名稱 + 原因）。
- 放置成功後工具保持啟用，可以連續放置。
- 整組放置是一步 Undo。

## 8. 錯視作品（§9.9）

等軸投影中 `(x+1, y+1, z+1)` 與 `(x, y, z)` 落在畫面同一點，錯視作品就是靠這一點成立的。

藍圖保存每一件積木與薄板的精確 `position.z`，以及選填的 `camera.zoom`；放置時完全不改高度。範例「不可能的方塊環」用 10 個積木示範。

## 9. 範例藍圖（§9.12）

`src/content/blueprints.ts` 以 `captureBlueprint` 從內建家具（MY_FIRST_ROOM + BLOCK_STUDIO）產生 6 個範例：

- 懸浮薄板階梯
- 多層展示架
- 自製雙層床
- 咖啡廳桌椅組
- 空中花園
- 不可能的方塊環（錯視）

範例藍圖的特性：

- 唯讀，不存在 IndexedDB。
- 愛心存在 kv `blueprintSampleFavs`。
- 可以「複製成我的藍圖」。
- 可以在測試房間編輯後「另存成新藍圖」。

## 10. 儲存與備份

- IndexedDB store `blueprints`（DB v3，keyPath `id`）。
  - 每次讀取都經過 `sanitizeBlueprint`。
  - 存檔、刪除時通知開著的畫面（`onBlueprintsChanged`）。
- 世界備份：
  - 存在 `data/blueprints.json`，manifest 會計數。
  - 舊備份沒有這個檔案，照常可以還原。
- 刪除藍圖不影響任何房間：已放進房間的家具就是普通的家具個體。

## 11. 家具包裡的藍圖

藍圖可以放進一般的家具包 ZIP，格式見 `docs/FURNITURE_PACK_FORMAT.md`。每個藍圖是一個 JSON 檔：

```json
{ "kind": "pocket-rooms/blueprint", "schemaVersion": 1, "blueprint": { … }, "cover": "cover.webp" }
```

### manifest 與檔案

- manifest 的 `blueprints` 是 `[{ "id", "name", "file" }]`。
- `cover` 是相對於這個 JSON 檔所在資料夾的路徑。
- 一個包最多 200 個藍圖。
- 匯入時去掉 `favorite`、`archived`、`cover` 和 `source`，只保留內容本身。

### 安裝

- 藍圖一律取得新的 ID。
- 包內家具的 ID 會像房間那樣重新對應。
- `family` 只在同一批安裝的藍圖之間重新對應。
- 會記錄 `source`。
- 已安裝紀錄裡有 `blueprints[packId] = localId`，再次匯入同一個包時會認出已裝過的藍圖，預設不勾選。
- 缺少家具（包內和這個世界都沒有）的藍圖不能匯入；預覽會列出需要的家具。

### 匯出

收藏庫的「匯出」會產生只有這個藍圖的家具包（packId 為 `blueprint-<id>`），並自動附上它用到的自訂家具。
