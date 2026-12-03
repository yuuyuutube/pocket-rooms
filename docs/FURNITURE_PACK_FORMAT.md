# 家具素材包與備份格式

> 狀態：§0 結構化家具檔**已實作**（STAGE 3.5：匯入、單件匯出、`npm run furniture:validate`）。§1–2 完整素材包與備份為 STAGE 4 規格。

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

## 1. 家具素材包 `.pocketpack`（ZIP）

```
manifest.json
collections/<collectionId>.json        CollectionDef
furniture/<furnitureId>.json           FurnitureDefinition（art.kind = 'image'）
assets/<assetId>.png|webp              圖片
```

### manifest.json

```json
{
  "kind": "pocket-rooms/pack",
  "formatVersion": 1,
  "schemaVersion": 1,
  "id": "pack_showa_cafe",
  "name": "昭和喫茶店",
  "author": "...",
  "createdAt": 1796083200000,
  "collections": ["showa-cafe"],
  "furniture": ["showa-counter", "showa-siphon"],
  "assets": [{ "id": "asset_xxx", "path": "assets/asset_xxx.webp", "type": "image/webp", "bytes": 123456, "sha256": "..." }]
}
```

- 定義中的 `ImageView.assetId` 指向 manifest 的 asset id。
- 內建程序化家具不會出現在素材包中（它們屬於程式碼）。

## 2. 完整備份 `.pocketbackup`（ZIP）

```
manifest.json            { kind: "pocket-rooms/backup", formatVersion, schemaVersion, createdAt, counts }
settings.json            kv store（favorites、recents、lastRoom…；不含自動縮圖）
rooms/<roomId>.json      RoomData
furniture/<id>.json      使用者自訂定義
collections/<id>.json    使用者自訂系列
assets/<assetId>.<ext>   封面與家具圖片
```

## 3. 匯入規則（必須遵守）

1. **不執行任何程式碼**：只解析 JSON 與圖片；SVG 不接受（避免腳本）。
2. 檔案大小上限：素材包 200MB、單張圖片 12MB、解壓總量 500MB、檔案數 10,000；超過即拒絕（防 zip bomb）。
3. 圖片以 `createImageBitmap` 實際解碼驗證；MIME 只接受 `image/png`、`image/webp`、`image/jpeg`。
4. 每個 JSON 經過 `sanitize*`；`schemaVersion` 較新時拒絕並提示更新網站，較舊時遷移。
5. **重複 id**：
   - 內容相同（sha256 / 深比較）→ 略過。
   - 內容不同 → 讓使用者用自訂對話框選擇「保留兩者（重新編號）」或「取代」；預設保留兩者。永不無聲覆蓋。
   - 重新編號時同步改寫房間與定義中的參照。
6. 匯入是交易式：先在記憶體驗證全部，再一次寫入 IndexedDB；失敗時不留下半套資料。
7. 錯誤以 toast / 對話框顯示，網站不崩潰。

## 4. 匯出規則

- 匯出某系列：該系列的所有自訂定義 + 被引用的素材。
- 完整備份：所有 stores；自動縮圖不匯出（可重建）。
- 檔名使用房間 / 系列名稱，非法字元替換為 `_`。
