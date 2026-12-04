# WORLD BACKUP 世界備份格式

程式：`src/data/backup.ts`（純資料、可測試）與 `src/ui/WorldBackup.tsx`（介面）。測試：`tests/backup.test.ts`。

## 檔案結構

一個 ZIP（store 模式，不壓縮），副檔名 `.zip`，預設檔名 `pocket-rooms-world-YYYYMMDD-HHmm.zip`。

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
| `formatVersion` | 備份格式版本（目前 1）。比程式新 → 拒絕 |
| `backupId` | 唯一 id |
| `gameVersion` | 建立時的遊戲版本（`src/version.ts`） |
| `dbVersion` | IndexedDB 版本。比程式新 → 拒絕 |
| `schema.room` / `schema.furniture` | 房間 / 家具資料版本。比程式新 → 拒絕 |
| `createdAt` | ISO 時間 |
| `mode` | `full`：全部原樣；`light`：不含自動縮圖與沒有被引用的圖片（相簿照片有被引用，兩種模式都保留） |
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

## 還原方式

STAGE 4.0：**取代**。預覽確認後：

1. 提示「先匯出目前世界」（目前世界在上次備份後有變更時，此按鈕為主色）。
2. 檢查瀏覽器剩餘空間（`navigator.storage.estimate`）。
3. 凍結 Studio 存檔。
4. 單一 readwrite transaction：清空並寫入全部 store。任何失敗 → transaction 中止，目前世界不變，解除凍結並提示。
5. 成功後重新整理頁面。

合併還原、選擇性還原（含 ID 重新對應）、儲存空間管理與安全清理在 STAGE 4.6 加入。
