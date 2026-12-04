# WORLD BACKUP 世界備份格式

程式：

- `src/data/backup.ts`：讀取世界、打包、驗證預覽、取代還原、合併寫入；
- `src/data/worldMerge.ts`：選擇性內容（含依賴）、合併計畫與 ID 重新對應（純函式）；
- `src/data/worldCare.ts`：儲存空間統計、安全清理、備份提醒；
- `src/ui/WorldBackup.tsx`：「備份與資料」面板。

測試：`tests/backup.test.ts`、`tests/worldbackup.test.ts`。

## 檔案結構

一個 ZIP（store 模式，不壓縮），副檔名 `.zip`。預設檔名：完整 `pocket-rooms-world-YYYYMMDD-HHmm.zip`、輕量 `pocket-rooms-world-light-…`、選擇 `pocket-rooms-part-…`。

```
manifest.json
data/rooms.json          RoomData[]
data/furniture.json      FurnitureDefinition[]（使用者家具）
data/collections.json    使用者系列
data/materials.json      自製地板 / 壁紙
data/drafts.json         工坊草稿
data/blueprints.json     藍圖（STAGE 4.4b；較舊的備份沒有這個檔案，照常還原）
data/photos.json         相簿照片（STAGE 4.5；圖片在 assets/；較舊的備份沒有這個檔案，照常還原）
data/kv.json             [key, value][]（偏好、最愛、最近使用、自動縮圖）
assets/<id>.<png|webp|jpg>   每張圖片一次
```

## manifest.json

| 欄位 | 說明 |
|---|---|
| `kind` | 固定 `pocket-rooms/world-backup` |
| `formatVersion` | 備份格式版本。完整與輕量備份寫 1（舊版遊戲也能讀）；選擇性備份寫 2，舊版遊戲會拒絕，不會把「一部分」當成整個世界取代。這個版本能讀到 2；比程式新 → 拒絕，不修改任何資料 |
| `backupId` | 唯一 id |
| `gameVersion` | 建立時的遊戲版本（`src/version.ts`） |
| `dbVersion` | IndexedDB 版本。比程式新 → 拒絕 |
| `schema.room` / `schema.furniture` | 房間 / 家具資料版本。比程式新 → 拒絕 |
| `createdAt` | ISO 時間 |
| `mode` | `full` / `light` / `selective`（見下方「備份方式」） |
| `included` | STAGE 4.6：`{ photos, settings, thumbnails, unusedImages, drafts }`，這份備份有沒有包含這些內容。舊備份沒有這個欄位 = 全部都有 |
| `counts` | 各類數量（含 `blueprints`、`photos`） |
| `dependencies` | 房間用到、但備份內沒有的 id（內建家具、內建地板 / 壁紙、外景）。還原時若目前版本沒有，會列為警告 |
| `assets` | `{ id, type, createdAt }[]`；檔案路徑由程式依 id 與類型產生，**不採用**備份內任意路徑 |
| `files` | 除 manifest 外每個檔案的 `{ size, sha256 }` |

## 還原時的檢查

1. 必須是 ZIP，且有 `manifest.json`、`kind` 正確。ZIP 上限：50000 個檔案、解壓後 1GB。
2. 版本：`formatVersion`、`dbVersion`、`schema` 任何一項較新 → 整份拒絕，不修改檔案。
3. 完整性：`files` 列出的每個檔案都必須存在，大小與 SHA-256 相符；否則整份拒絕（「備份檔已損毀」）。
4. 沒列在 `files` 的檔案（例如 `../evil.json`）一律忽略並列為警告。
5. 圖片：id 必須符合 ID 規則、類型限 PNG / WebP / JPEG，並以檔頭確認真的是該格式。
6. 每筆紀錄重新驗證：房間走 `sanitizeRoom`、家具走 `checkFurnitureDefinition`（含圖片存在檢查）、素材走 `checkCustomMaterial`、系列與草稿檢查形狀與大小。無效紀錄跳過並列在預覽的問題清單；與內建家具同 id 的家具不還原。
7. 封面圖片遺失的房間改用自動縮圖（警告）。

## 備份與資料面板

房間列表右上的封存盒按鈕。三個分頁：儲存空間、匯出備份、從備份還原。

## 備份方式

| 方式 | 內容 | 不含 |
|---|---|---|
| 完整 | 全部原樣：房間與快照、自製家具 / 地板 / 系列、草稿、藍圖、相簿照片、自動縮圖、偏好、所有圖片 | — |
| 輕量 | 重建世界需要的資料 | 相簿照片（與只有照片用到的圖片）、自動縮圖、沒有被引用的圖片 |
| 選擇 | 選擇的房間、系列、藍圖，可選相簿照片、偏好設定 | 其他內容；草稿 |

匯出頁永遠顯示「包含 / 不含」清單、各類數量與預估檔案大小。

選擇性備份會自動帶上依賴（`selectWorld`）：

- 房間 → 它的快照、用到的自製家具與自製地板 / 壁紙、這些家具所屬的系列、封面與自動縮圖、圖片；有房間時也帶上房間分類。
- 系列 → 成員家具（`collectionId` 或 `items`）。
- 藍圖 → 藍圖用到的自製家具與封面。
- 自動帶上的數量會顯示在匯出頁（例如「家具 3 · 地板與壁紙 1」）。
- 內建家具 / 地板不放進備份，寫在 `dependencies`。

每張圖片只存一次。

## 還原：先預覽，什麼都不寫

選擇備份檔（點選或拖放）後，面板顯示：

- 備份日期、備份方式（完整 / 輕量 / 部分）、遊戲版本、格式版本、檔案大小、完整性結果；
- 各類數量「目前 → 備份」；
- 問題清單（無效紀錄、缺少的內建內容、缺圖片）；
- 依選擇的還原方式算出的計畫：新增、相同略過、兩邊不一樣的數量，以及會被保留兩份的項目；
- 預估寫入大小；瀏覽器空間可能不夠時提示。

版本較新、檔案損毀或格式不對 → 只顯示原因，沒有任何還原按鈕。

## 還原方式

### 合併（預設）

保留目前的世界，加入備份的內容（`mergeWorlds` 算出要新增的東西，`restoreMerge` 寫入）。

- 圖片依內容（SHA-256）比對：
  - 同 id 同內容 → 略過；
  - 內容相同、id 不同 → 改用目前已有的那張（備份內重複的圖片也只存一張）；
  - 同 id 不同內容 → 給新 id。
- 紀錄（房間、快照、家具、地板 / 壁紙、系列、藍圖、照片、草稿）：
  - 目前沒有 → 新增；
  - 同 id 同內容（不計 `updatedAt`、`savedAt`、`lastOpenedAt`、相機位置）→ 略過；
  - 同 id 不同內容 → 依選擇：
    - 「兩份都保留」：備份的那份給新 id（`<id>-r2`、`-r3`…），名稱加上「（備份）」；
    - 「保留目前的」：不加入。
- 內建系列的覆寫紀錄（與內建系列同 id）不從備份複製。
- 設定：
  - 最愛、範例藍圖愛心：聯集；最近使用：只在目前是空的時候採用；
  - 房間分類：加入目前沒有的分類；家具標籤 / 封存（`furnitureMeta`）：加入目前沒有的家具；
  - 自動縮圖跟著新增的房間（含改了 id 的副本）；
  - 這台瀏覽器自己的狀態不採用：`lastRoom`、`seeded`、`seedLevel`、`tourSeen`、`lastBackupAt`、`lastFullBackupAt`、`installedPacks`；
  - 其他設定只在目前沒有時加入。

#### ID 重新對應

給了新 id 的項目，**所有新增的紀錄裡指向它的地方都一起改**（只改值，不改物件的 key），不會只改 id 留下斷掉的引用：

- 房間的家具 `furnitureId`、地板與牆面素材、封面、分類；快照的 `snapshot.of`；
- 家具的系列、圖片；地板 / 壁紙的系列、圖片；
- 系列的成員、封面、示範房間；
- 藍圖的家具、依賴、`family`（版本鏈）、封面；
- 照片的圖片、預覽、拍攝的房間；草稿的 `publishedId` 與內容；
- 設定裡的最愛與最近使用、家具標籤（`furnitureMeta` 換成新的家具 id）、自動縮圖（`thumb:<新房間 id>`）。

房間裡家具的 `instanceId`、`parentInstanceId`、`surfaceId`（放在哪件家具的哪個表面上）只在房間內有效，原樣保留。

#### 寫入

- 一個 readwrite transaction，紀錄和圖片都用 `add`（不覆蓋）；設定用 `put`。
- 寫入時任何 id 已經存在（例如另一個分頁剛新增）→ 整個交易中止，目前的世界不變，提示「合併失敗，目前的世界沒有變更」。
- 成功後重新整理頁面。

### 選擇

從備份選擇房間、系列、藍圖、相簿照片、偏好設定，依賴自動帶上，再用上面的合併規則加入。

### 取代

只有完整與輕量備份可以（`canReplace`）；選擇性備份不能取代整個世界。

1. 顯示房間的變化：保留（同 id）、新增、取代後會消失（刪除線）。
2. 確認對話框：「先匯出目前世界，再取代」（目前世界在上次完整備份後有變更時為主色）/「直接取代」/ 取消。
3. 檢查瀏覽器剩餘空間（`navigator.storage.estimate`）。
4. 凍結 Studio 存檔。
5. 單一 readwrite transaction：清空並寫入全部 store。任何失敗 → transaction 中止，目前世界不變，解除凍結並提示。
6. 成功後重新整理頁面。

## 儲存空間

`worldUsage` 統計（只讀圖片大小，不讀內容）：

| 類別 | 內容 |
|---|---|
| 房間與快照 | 房間紀錄、自動縮圖，以及只有房間用到的圖片 |
| 自製家具、地板與系列 | 紀錄與它們的圖片 |
| 照片 | 相簿照片與預覽 |
| 工坊草稿 | 草稿紀錄與只有草稿用到的圖片 |
| 藍圖 | 藍圖紀錄與封面 |
| 偏好設定 | 其他設定 |
| 沒有使用的圖片 | 沒有任何東西引用的圖片 |

每張圖片只算一次，算在第一個用到它的類別（照片、家具、草稿、藍圖、房間、設定的順序）。另外顯示瀏覽器的估計（已使用 / 上限）和上次完整備份的時間。

### 備份提醒

只在「上次完整備份超過 30 天（或從來沒有）」**而且**「之後有 5 個以上的房間或自製家具有變更」時：

- 房間列表的備份按鈕出現一個小點；
- 儲存空間頁的備份列改用主色，寫「之後多了不少變化，有空時可以備份一下」。

沒有警告視窗、沒有倒數。`lastFullBackupAt` 只在完整備份時更新（舊世界沿用 `lastBackupAt`）。

## 安全清理

`findUnused` / `cleanUnused`：

- 圖片只要被**任何**紀錄或設定提到就算有在用：房間與快照、家具（含封存的）、地板 / 壁紙、系列、工坊草稿、藍圖（含舊版本）、相簿照片、封面、已安裝家具包的紀錄、偏好。
- 一天內新增的圖片不清理（工坊可能還沒存草稿）。
- 也清掉已刪除房間的自動縮圖（`thumb:<不存在的房間>`）。
- 先顯示數量與大小並確認；清理前先存檔。
- 刪除在一個 transaction 裡，**在交易內重新讀取所有引用**再刪，期間有新存的東西也不會被刪。

## v1.0 驗收（STAGE 4.7）

結果見 [ACCEPTANCE_V1.md](ACCEPTANCE_V1.md) §17.6：70 MB、1100 件家具、4664 張圖片的測試世界完整備份後，在另一個全新的測試世界還原，重新整理後每一筆紀錄、每一張圖片（SHA-256）、每一個設定都相同；重複匯入、合併、損壞檔案、容量不足、寫入中途失敗都照設計處理。

重做一次（只用測試世界，Cache Storage 只用來在兩個測試世界之間傳檔案）：

```js
// 世界 A：http://localhost:5188/?world=<有內容的測試世界>
const a = await import('/src/dev/acceptance.ts');
await a.enrichForBackup(window.__studio);  // 快照、封存但仍在房間的家具、最愛、草稿、照片封面
await a.stashFullBackup();                 // 完整備份 + 指紋
// 世界 B：http://localhost:5188/?world=<全新的名稱>
const b = await import('/src/dev/acceptance.ts');
await b.restoreStashed(window.__studio);   // 與 UI 相同：先存檔、凍結自動儲存、取代、重新整理
// 重新整理後
(await (await import('/src/dev/acceptance.ts')).compareWithStash()).same  // true
```

注意：用程式直接呼叫 `restoreReplace` 而沒有先 `studio.freeze()`，畫面上開著的房間會在重新整理前被自動儲存寫回去；UI 的還原流程會先凍結，所以不會發生。

