# 資料盤點與遷移規則（DATA MIGRATION）

STAGE 4.0 的前置安全工作。任何會改動本機資料格式的修改，動手前先讀完這份。

## 1. 資料盤點

全部資料都在瀏覽器 IndexedDB，資料庫名稱 `pocket-rooms`（`DB_VERSION` 4）。內建家具、內建系列、內建地板 / 壁紙 / 外景都寫在程式碼裡，**不在資料庫**。

| Store | Key | 內容 | 版本欄位 | 誰會寫 |
|---|---|---|---|---|
| `rooms` | `id` | `RoomData`：尺寸、地板格、牆、家具實例（含父子堆疊）、環境、`thumbnail`（asset id）、MY WORLD 選填欄位；**房間快照**也在這裡（帶 `snapshot` 欄位） | `schemaVersion`（目前 1） | Studio 存檔、房間匯入、複製、快照 |
| `furniture` | `id` | 使用者發布的 `FurnitureDefinition`（工坊、家具檔匯入） | `schemaVersion`（目前 2） | 工坊發布、家具檔匯入 |
| `collections` | `id` | 使用者系列 `{ id, name, color }` + 選填的副標、簡介、封面、發行日期、版本、創作者、示範房間、成員順序（`items`）、封存；與內建系列同 id 的紀錄只保存玩家的封面 / 示範房間 / 順序 / 封存 | 無（`sanitizeCollection` 驗證） | 工坊、家具檔匯入、收藏圖鑑 |
| `materials` | `id` | 自製地板 / 壁紙 `CustomMaterial` | `schemaVersion` | 工坊發布 |
| `drafts` | `id` | 工坊草稿 `{ id, kind, data, publishedId?, savedAt }`；房間不讀 | 依 `data` | 工坊 |
| `assets` | `id` | 圖片 Blob `{ id, blob, type, createdAt }`；工坊圖片以內容雜湊 `img-<32hex>` 為 id | 無 | 封面、工坊、匯入 |
| `blueprints` | `id` | 藍圖 `Blueprint`（STAGE 4.4b，DB v3 新增）：家具以 id 引用、依賴清單、版本家族、封面 asset；範例藍圖寫在程式碼裡，不在這裡 | `schemaVersion`（目前 1；`sanitizeBlueprint` 驗證） | 存成藍圖、編輯後存新版本、家具包安裝 |
| `photos` | `id` | 相簿照片 `PhotoRecord`（STAGE 4.5，DB v4 新增）：名稱、標籤、圖片與預覽（`assets` id，每張照片自己擁有）、尺寸、大小、拍攝的房間、拍照設定 | 無（`sanitizePhoto` 驗證） | 拍照「存入相簿」 |
| `kv` | 字串 key（out-of-line） | `furnitureMeta`（玩家的家具標籤 / 內建家具封存）、`installedPacks`（已安裝的家具包：版本、每件對應的本地 ID 與內容雜湊、示範房間、藍圖、歷史）、`blueprintSampleFavs`（範例藍圖的愛心）、`collectionView`、`posterPrefs`、`photoPrefs`（拍照偏好）、`roomCategories`、`worldSort`、`favorites`、`recents`、`lastRoom`、`seeded`、`seedLevel`、`tourSeen`、`lastBackupAt`、`lastFullBackupAt`（STAGE 4.6，上次完整備份）、`thumb:<roomId>`（自動縮圖 data URL） | 無 | 偏好、縮圖 |

引用關係（刪除或清理前必須檢查）：

- 房間 → 家具定義（`furnitureId`，內建或 `furniture` store）、地板 / 壁紙（內建或 `materials`）、外景（內建）、封面（`assets`）。
- 家具定義 → 圖片（`art.views[n].assetId`、`source` 原圖）、系列（`collectionId`）。
- 系列 → 封面（`cover`，`assets`）、示範房間（`demoRoom`）、成員（`items`，家具 id；找不到的 id 只是不顯示）。
- `kv.furnitureMeta` → 家具 id。
- 房間內 `FurnitureInstance.groupId`（STAGE 4.4，選填）只是同一房間內的群組標記，不引用其他資料；不合法的值在 `sanitizeInstance` 丟棄，舊房間不需要遷移。
- 藍圖 → 家具定義（`items[].furnitureId`，內建或 `furniture` store）、封面（`assets`）、同家族的第一版（`family`，找不到只是不顯示版本列）。家具定義遺失時藍圖保留、詳細頁列為遺失且不能放置；**已放進房間的藍圖就是普通家具個體，不再引用藍圖**，刪除藍圖不影響房間。DB v3 只新增 store，v2 的世界升級後藍圖為空，不需要遷移；沒有 `data/blueprints.json` 的舊備份照常還原。
- 照片 → 圖片（`image`、`thumb`，只屬於這張照片）、拍攝的房間（`room`，只是紀錄，房間改名或刪除不影響照片）。照片是獨立的圖片快照，不引用房間內容。用照片設定的封面是**另存的縮小副本**，刪除照片不影響封面。DB v4 只新增 store，v3 的世界升級後相簿為空；沒有 `data/photos.json` 的舊備份照常還原。
- `kv.installedPacks` → 家具 id、地板 / 壁紙 id、房間 id、系列 id、封面 asset；找不到的本地 id 只表示那件已不存在（比對時視為新家具），讀取時經過 `sanitizeInstalled`。
- 素材 → 圖片（`assetId`、`source`）。
- 草稿 → 圖片、對應的已發布 id。
- `kv.favorites / recents` → 家具 id。

找不到定義的家具在房間裡顯示為問號方塊，實例與子物件都保留，所以**刪除定義不會刪除房間資料**。

## 2. 版本與遷移規則

1. **只增不改**：`db.ts` 的 upgrade 只新增 store，永遠不重寫既有紀錄。新增 store 時，除了 `kv` 以外都要用 `id` 當 keyPath，並加進 `RECORD_STORES`（WORLD BACKUP 依此備份與還原）。
2. **讀取時遷移**：舊紀錄在讀取時才轉成新格式（`migrateRoom`、`checkFurnitureDefinition`），寫回時才落地。遷移失敗的紀錄跳過、記錄警告，**不刪除**。
3. **未知欄位**：`sanitizeRoom` 會丟掉不認得的房間欄位。新增房間欄位時，必須同時在 `sanitizeRoom` 加上驗證，否則舊版程式讀到會被清掉、新版存檔也會在下次遷移時遺失。
4. **較新版本一律拒絕**：資料或備份的版本比目前程式新時，拒絕讀取並說明，不嘗試猜測，也不修改原檔。
5. **先有樣本，再遷移**：改 schema 前，先把舊格式樣本加到 `tests/legacy/samples.ts`（照舊版寫入的原樣，**不要**為了通過測試修改樣本），並寫測試證明遷移後資料等價。
6. **先備份，再遷移**：任何一次性的資料轉換（例如重新編號、搬移欄位）上線前，使用者必須能先匯出世界備份；轉換本身要在單一 transaction 內完成。

## 3. 測試用資料庫（不碰真實世界）

網址加上 `?world=<名稱>`（小寫英數與 `-`，最多 32 字）會開啟獨立的資料庫 `pocket-rooms--<名稱>`，例如：

```
http://localhost:5188/?world=bk-test
```

- 與真實世界完全分開：種子房間、偏好、工坊內容各自一份。
- 房間列表左上會顯示試管圖示與世界名稱，提醒目前不在真實世界。
- 自動化測試（vitest）使用 `fake-indexeddb`，每個測試檔都是獨立的記憶體資料庫。
- 瀏覽器驗收（還原、清理、遷移）一律在 `?world=` 測試世界進行，**不要**為了測試清空使用者正在使用的世界。
- 測試世界不需要時，可在瀏覽器開發者工具的 Application → IndexedDB 刪除 `pocket-rooms--<名稱>`；不要刪 `pocket-rooms`。

## 4. 備份與還原（基本能力）

完整格式見 [WORLD_BACKUP.md](WORLD_BACKUP.md)。STAGE 4.0 提供：

- 房間列表右上「世界備份」→ 匯出：所有 store 打包成一個 ZIP，每個檔案都有 SHA-256 與大小。
- 從備份還原：先完整驗證（manifest、雜湊、版本、每筆紀錄重新驗證）→ 顯示預覽（目前 → 備份的數量、房間增減、問題清單）→ 可先匯出目前世界 → 確認後以**單一 transaction** 取代全部 store。任何一筆寫入失敗，整個 transaction 中止，目前的世界原封不動。
- 還原期間 Studio 凍結存檔（`studio.freeze()`），避免記憶體中的舊房間在重新整理時寫回去。

## 5. 協作邊界

- `art/snowview-onsen-2027` 分支位於另一個 worktree（`pocket-rooms-onsen`），由其他 Agent 製作。**不要**切換、修改、合併或覆蓋；需要整合時由使用者決定。
- 已合併到 master 的系列（雪見溫泉旅館、綿羊迎春小町）以 master 為準。
- 家具美術檔（`src/content/furniture/*`、`public/packs/*`）屬於各系列作者；資料層與 UI 的修改不要順手改動美術。
- 使用者既有的房間、家具、草稿與測試資料（例如「LAB 測試房」「LW 驗收房」）一律保留；任何覆蓋本機資料的動作都必須經過使用者確認。

## STAGE 4.6：選擇性備份與合併還原

- 沒有新的 store，DB 仍是 v4。
- 世界備份格式：完整 / 輕量備份仍寫 `formatVersion` 1；選擇性備份寫 2，讓舊版遊戲拒絕它（舊版只會整個取代）。manifest 新增 `included`；舊備份沒有 = 全部都有。
- 輕量備份不再包含相簿照片（照片是可以重拍的成品，不影響重建世界）。
- 合併還原給衝突項目新 id（`<id>-r2`…）時，新增紀錄裡所有指向它的值一起改（房間家具、地板與牆、快照、系列成員、藍圖家具 / 依賴 / 版本鏈、照片的房間、草稿、最愛、家具標籤、縮圖 key）。房間內的 `instanceId` / `parentInstanceId` / `surfaceId` 不變。詳見 docs/WORLD_BACKUP.md。
- kv `lastFullBackupAt`：只在完整備份時寫入；沒有時沿用 `lastBackupAt`。
