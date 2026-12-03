# 家具素材包與備份格式

> 狀態：§0 結構化家具檔**已實作**（STAGE 3.5：匯入、單件匯出、`npm run furniture:validate`）。§1 FURNITURE PACK **已實作**（STAGE 4.3：manifest、預覽、選擇性匯入、版本更新、系列匯出）。完整世界備份見 [WORLD_BACKUP.md](WORLD_BACKUP.md)。

## 0. 結構化家具檔（STAGE 3）

AI 委託單產生、外部 AI Agent 交付、工坊單件匯出共用的格式。一個 `furniture.json` 加上圖片，可以是資料夾內的多個檔案或一個 ZIP。

```json
{
  "kind": "pocket-rooms/furniture",
  "formatVersion": 1,
  "collections": [{ "id": "little-workshop", "name": "小小家具工房", "color": "#f4a7b9" }],
  "furniture": [
    {
      "id": "little-workshop.display-shelf",
      "schemaVersion": 2,
      "name": "雙層展示架",
      "category": "storage",
      "collectionId": "little-workshop",
      "art": { "kind": "image", "views": {
        "0": { "file": "images/display-shelf-r0.png", "anchor": { "x": 300, "y": 268 }, "scale": 0.5 },
        "1": { "file": "images/display-shelf-r1.png", "anchor": { "x": 300, "y": 268 }, "scale": 0.5 }
      } },
      "footprint": { "w": 1, "d": 0.5 }, "height": 1.5, "availableRotations": [0, 1],
      "...": "其餘欄位同 FURNITURE_SCHEMA.md"
    }
  ]
}
```

- `views[r].file`：相對於 `furniture.json` 的圖片路徑（PNG / WebP / JPEG）；匯入時讀入並換成 `assetId`。變體的 `variants[i].views` 相同。
- 其他欄位與驗證規則完全沿用 FURNITURE_SCHEMA.md（`checkFurnitureDefinition`）。
- `anchor` / `scale` 直接使用委託單或 `docs/reference/` 繪製模板的數字（2x 美術，scale 0.5）。
- `views[r].source.file`（可選）：未處理的原圖；有的話工坊可以重新裁切 / 去背。沒有原圖時只保留處理後的圖。
- `materials`（可選）：自訂地板 / 壁紙（`CustomMaterial`），圖片用 `file`，原圖用 `source.file`。
- 也接受不含外殼的單一定義 JSON 或定義陣列；圖片找不到相對路徑時，以唯一的檔名比對。單件匯出的檔案另有 `exportedAt`。

### 匯入規則（`src/lab/packIO.ts`、`src/lab/packStore.ts`）

1. 只解析 JSON 與圖片，不執行任何內容；SVG 一律拒絕。圖片以檔頭判斷格式（PNG / WebP / JPEG），單張 12MB、最長邊 4096px，寫入前實際解碼。
2. 上限：檔案數 2000、JSON 4MB、單次 500 件；ZIP 解壓總量 200MB、不支援加密與 ZIP64。
3. `kind` 不符、`formatVersion` 比網站新、JSON 格式錯誤：該檔案列為錯誤，其他檔案照常處理。
4. 每件家具各自驗證（`checkFurnitureDefinition`），錯誤附上欄位路徑；一件錯誤不影響其他件。
5. 重複 ID：同一批內重複 → 錯誤；與內建家具相同 → 改用新 ID；與自己的家具相同 → 成為它的修改草稿，發布時走修改安全檢查。**永不無聲覆蓋。**
6. 預設匯入為草稿；可選擇直接發布沒有問題的新家具。

## 1. FURNITURE PACK（STAGE 4.3）

家具包 = §0 的結構化家具檔 **加上** 一個 `manifest.json`（以及選填的示範房間與封面）。§0 的檔案完全有效；沒有 manifest 的 ZIP 仍可匯入（當作沒有版本資訊的散裝家具）。不需要固定目錄名稱，圖片以相對路徑引用。

```
my-pack.zip
  manifest.json              家具包資訊（kind: pocket-rooms/pack）
  furniture.json             §0 格式：furniture[]、materials[]（地板 / 壁紙）、collections[]
  images/…  originals/…      圖片（PNG / WebP / JPEG）
  rooms/<name>.json          示範房間（選填；與房間匯出相同的 pocket-rooms/room 格式）
  blueprints/<name>.json     藍圖（選填；pocket-rooms/blueprint，見 BLUEPRINT_SCHEMA.md §11）
  preview/cover.webp         系列封面（選填）
  README.md                  選填，不會被讀取
```

程式：`src/lab/packIO.ts`（讀取、驗證）、`src/lab/packPlan.ts`（比對、決定每件要做什麼；純函式）、`src/lab/packInstall.ts`（寫入）、`src/lab/packStore.ts` 的 `exportPack`、`src/data/packs.ts`（已安裝紀錄）。介面：收藏圖鑑右上的匯入按鈕、系列頁的匯出按鈕（`src/ui/collection/PackImport.tsx`、`PackExportSheet.tsx`）。測試：`tests/pack.test.ts`。

### manifest.json

```json
{
  "kind": "pocket-rooms/pack",
  "schemaVersion": 1,
  "id": "snowview-onsen",
  "version": "1.1.0",
  "name": "雪見溫泉旅館",
  "description": "……",
  "creator": "Agent A",
  "releasedAt": "2026-12-01",
  "gameVersion": "0.4.0",
  "collection": { "id": "snowview-onsen", "name": "雪見溫泉旅館", "subtitle": "雪見の湯宿", "description": "……", "color": "#7aa6c2" },
  "cover": "preview/cover.webp",
  "furniture": [{ "id": "snowview.yukata", "version": 1 }, { "id": "snowview.milk-machine", "version": 2 }],
  "materials": ["snowview.tatami"],
  "rooms": [{ "id": "room_demo", "name": "雪見大廳", "file": "rooms/lobby.json" }],
  "demoRoom": "room_demo",
  "dependencies": [{ "id": "base-japanese", "name": "和風基本包", "version": "1.0" }],
  "blueprints": []
}
```

| 欄位 | 說明 |
| --- | --- |
| `id` | **家具包 ID**（英數字與 `. _ -`）。同一個家具包的所有版本共用；重新匯入靠它辨識。 |
| `schemaVersion` | 家具包格式版本。比網站新 → 整包拒絕並提示更新網站。 |
| `version` | **家具包版本**（`1`、`1.1`、`1.1.0`…，數字逐段比較）。 |
| `collection.id` | **系列 ID**。可以是新系列或既有系列（內建系列也可以：只會加入家具與封面 / 示範房間，名稱與簡介不被改寫）。 |
| `furniture[].id` / `.version` | **家具 ID** 與 **家具版本**（整數，內容改變時 +1）。家具定義本身在 `furniture.json`。 |
| `gameVersion` | 製作時的遊戲版本；比目前的遊戲新時顯示提醒（未知欄位會被驗證剔除）。 |
| `dependencies` | 需要先安裝的其他家具包；未安裝或版本較舊時在預覽中提醒，房間缺家具時不允許匯入該房間。 |
| `blueprints` | `[{ "id", "name", "file" }]`：每個藍圖一個 `pocket-rooms/blueprint` JSON 檔（`blueprints/<名稱>.json`，封面路徑相對於該檔）。格式與安裝規則見 `docs/BLUEPRINT_SCHEMA.md` §11。 |

五種 ID 彼此獨立：家具包 ID ≠ 系列 ID ≠ 家具 ID；家具包版本 ≠ 家具版本。

### 匯入流程

選擇 ZIP → `readPack`（解壓、解析 manifest / 房間 / 家具、安全驗證）→ `planPack`（與這個世界比對）→ 預覽 → 勾選 → `installPack` → 收藏圖鑑打開這個系列。

預覽顯示：封面（manifest 封面，否則第一件家具）、名稱、版本與安裝狀態（新安裝 / 更新 / 同版本 / 較舊）、創作者、發行日期、家具 / 地板 / 壁紙 / 示範房間 / 藍圖數量、預計增加的儲存空間（只算這個世界還沒有的圖片，同一張圖只算一次）、每件的狀態與將執行的動作、結構性修改與使用中的房間數、新版不再包含的家具、遺失的依賴、版本相容性、檔案問題與被略過的檔案。

**比對**：先看已安裝紀錄（kv `installedPacks`：這個包的每一件當初變成了哪個本地 ID），再看相同 ID。內容以雜湊比較：驗證後的定義去掉 `id`、時間戳、系列與封存旗標，圖片換成內容 ID（與 `assets` 相同的 SHA-256 公式），所以同一件家具在不同世界也會被認出來。

| 狀態 | 意義 |
| --- | --- |
| 新家具 | 這個世界沒有 |
| 內容相同 | 已經有、內容一樣 → 一律略過（重新匯入同一個包不會產生任何複本） |
| 有修改 | 已經有、這個版本改了 |
| 同 ID 內建家具 | 和內建家具撞 ID → 只能另存為新家具，內建定義永不改寫 |
| 無法匯入 | 驗證錯誤（逐欄位列出） |

**已經有的家具**（只有出現「有修改 / 撞 ID」時才顯示）：

- **安全更新**（預設）：沒有結構性修改 → 原地更新；有結構性修改（占地、高度、碰撞、錨點、承載面、方向、變體、擺放規則）**且已經布置在房間裡** → 沿用 STAGE 3 版本機制：發布為新版本（新 ID），舊版封存但房間照常使用，系列中原本的位置換成新版本。
- **跳過已經有的**。
- **另存為新家具**：新 ID，兩件並存。
- 玩家安裝後自己改過的家具：家具包沒改 → 保留玩家版本；家具包也改了 → 另存為新家具，絕不覆蓋玩家的修改。
- 匯入比已安裝版本**舊**的家具包時，預設只勾選新家具，不會不小心降版。

**新版不再包含的家具**：只列出，永遠保留（已布置的房間不會失去家具）；要隱藏可以在收藏圖鑑封存。

**示範房間**：一律成為新的房間（`origin: { kind: 'pack', from: <家具包 ID> }`），ID 撞到時換新 ID；房間內的家具 / 地板 ID 依實際匯入結果改寫（另存、新版本、依賴包的對應）。房間需要但沒勾選的家具 → 房間旁提示並提供「一併匯入」，在補齊之前不能按匯入；需要的家具既不在包內也不在這個世界 → 該房間不能匯入。同一個世界已經有這個房間（或之前匯入過）→ 預設不勾選。第一個匯入的房間成為系列的示範房間（系列原本的示範房間是玩家自己選的就不動）。

**系列**：新系列取 manifest 的名稱、副標、簡介、主題色、創作者、發行日期；已存在的系列保留玩家的文字，只更新版本、創作者與發行日期。封面只有在系列沒有封面、或封面是這個包上次設定的才會更新。家具依包內順序加入系列順序。

**已安裝紀錄**（kv `installedPacks`）：`{ [packId]: { id, name, version, collectionId, cover, installedAt, updatedAt, furniture: { [packItemId]: { local, hash, version } }, materials, rooms: { [packRoomId]: localRoomId }, history: [{ version, at }] } }`。系列頁的版本徽章顯示安裝的版本與更新次數。這份紀錄跟著世界備份一起備份；每次讀取都經過 `sanitizeInstalled`（包括從備份還原的資料）。

### 匯出（系列頁 → 匯出家具包）

- 選擇家具（預設系列中全部自訂家具；內建家具每個遊戲都有，不打包）、是否包含示範房間、是否包含這個系列的地板與壁紙、家具包版本（之前安裝過的系列預設為已安裝版本的下一個修訂號）。
- 自動產生 manifest：家具包 ID（安裝過的系列沿用原本的家具包 ID，否則由系列 ID 產生）、遊戲版本、發行日期、系列資訊、封面（`preview/cover.*`）、每件家具的家具版本（與安裝時相比內容有變就 +1）。
- 自動包含依賴：示範房間用到、但沒選的自訂家具與自訂地板 / 壁紙會一起打包。
- 以家具包身分安裝、在本地另存為新 ID 的家具，匯出時換回原本的家具包 ID（房間內的參照一起改），所以同一個家具包在不同世界間來回仍然被認得。
- 匯出的 ZIP 可以匯入一個全新的世界並完整重建系列、家具、地板壁紙、示範房間與封面（`tests/pack.test.ts`、瀏覽器在全新的測試世界驗證）。

## 2. 完整世界備份

見 [WORLD_BACKUP.md](WORLD_BACKUP.md)（STAGE 4.0 / 4.6）。

## 3. 安全規則（所有匯入都適用）

1. **不執行任何程式碼**：只解析 JSON 與圖片。SVG 一律拒絕；`.js`、`.html` 等其他檔案不讀取、不儲存，預覽列出「略過的檔案」。
2. **不載入外部資源**：圖片引用只能是包內的相對路徑；`http:`、`https:`、`data:`、`javascript:`、`//host` 等一律是錯誤。
3. **ZIP 防護**：檔案數 2000、解壓總量 200MB、不支援加密與 ZIP64；每個項目解壓時以串流計數，超過標示的大小立即中止，解壓後大小必須與標示相同；壓縮比超過 1000:1 視為 zip bomb。
4. **路徑**：`..`、絕對路徑、反斜線都被正規化，檔案只在記憶體中處理，不會寫到任何路徑。
5. **圖片**：以檔頭判斷格式，單張 12MB、最長邊 4096px（解碼前就檢查，避免超大圖片耗盡記憶體），寫入前實際解碼。
6. **資料**：每件家具 `checkFurnitureDefinition`、材質 `checkCustomMaterial`、房間 `sanitizeRoom`、系列 `sanitizeCollection`、manifest 欄位逐一驗證；未知欄位丟棄。`schemaVersion` / `formatVersion` 比網站新 → 拒絕並提示更新網站。
7. **功能性家具**：`functions` 只能是內建 Function Registry 的 ID 與純值參數（`room.bgm` 等）；匯入只保存資料、不執行，預覽列為需要檢查。
8. **永不無聲覆蓋、永不刪除**：重複 ID 依上述規則處理；房間永遠新增。
9. 一件失敗不影響其他件；失敗的家具不會被房間引用（房間在寫入前再檢查一次依賴）。錯誤以自訂對話框列出，網站不崩潰。
