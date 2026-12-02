# 家具與房間資料格式

型別定義：`src/model/types.ts`。目前 `SCHEMA_VERSION = 1`。所有持久化紀錄都有穩定 id 與 `schemaVersion`；讀取時經過 `migrateRoom` / `sanitizeRoom`。

## FurnitureDefinition（家具定義）

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `id` | string | 全域唯一、穩定。內建家具用 `<系列前綴>-<名稱>`，例如 `mfr-bed` |
| `schemaVersion` | number | |
| `name` | string | 顯示名稱（繁中） |
| `category` | `table`/`sofa`/`bed`/`storage`/`plant`/`light`/`food`/`appliance`/`small`/`wall`/`rug`/`block` | 收藏欄分類（`rug` 顯示在「地板」分頁；`block` 是積木分頁） |
| `collectionId` | string | 所屬系列 |
| `tags` | string[] | 搜尋用 |
| `description?` | string | |
| `art` | `ArtSource` | 見下 |
| `footprint` | `{ w, d }` | 占地（格），rotation 0 時的 x、y 長度；可為小數（小物 0.375） |
| `height` | number | 高度（高度單位，1 = 一格邊長） |
| `availableRotations` | Rotation[] | 可用方向；壁掛為 `[0, 1]` |
| `placementType` | `floor`/`wall`/`rug` | |
| `collisionType` | `solid`/`rug`/`none` | |
| `stackTags` | string[] | 可以被放在哪些承載面（例如 `small`、`appliance`、`soft`）；空陣列 = 不能放到其他家具上 |
| `surfaces` | `SurfaceDef[]` | 這件家具提供的承載面 |
| `variants` | `VariantDef[]` | 顏色 / 款式；第一個是預設 |
| `wallElevation?` | number | 壁掛預設離地高度 |
| `placementModes?` | (`ground`/`surface`/`wall`/`spatial`)[] | 放置模式；未指定時由 `placementType` + `stackTags` 推得（見 ROOM_ENGINE §5）。積木為 `['spatial']` |
| `collisionVolumes?` | `LocalBox[]` | 碰撞體積（局部座標，與美術圖分開）；未指定 = 一個「占地 × 高度」的箱子 |
| `walkableSurfaces?` | `{ id, rect, z }[]` | **角色**可站立的面（預留）。與 `surfaces`（可擺放家具的面）刻意分開 |
| `standable?` / `jumpable?` | boolean | 角色可站上 / 可跳上（預留） |
| `animation?` | `{ frames, fps } \| null` | 共用貼圖影格的輕量循環動效；不影響放置、碰撞或房間存檔 |
| `interactionPoints?` | | 預留（STAGE 5+） |
| `createdAt`, `updatedAt` | number | `updatedAt` 參與貼圖快取 key，改了定義就會重畫 |

### SurfaceDef（承載面）

```ts
{ id: 'top', rect: { x0, y0, x1, y1 }, z: 0.74, accepts: ['small', 'appliance', 'soft'] }
```

- `rect` 是 rotation 0 局部座標（原點 = 占地最小角落）中的可用範圍。
- `z` 是承載面距家具底部的高度。
- 目前使用的承載面 id：`top`（桌面、櫃面、層架、床面、積木頂面）、`seat`（椅面、沙發座）。
- `kind?: 'items' | 'ground'`：`items`（預設）只接受 `stackTags` 符合 `accepts` 的小物；`ground` 像一塊地板，接受任何地板家具（不含地毯、壁掛、空間物件），`accepts` 可留空。

### LocalBox（碰撞體積）

```ts
{ x0, y0, z0, x1, y1, z1 }   // 局部、未旋轉座標；x、y 以占地最小角為原點，z 從家具底部起算
```

一件家具可以有多個箱子（例如未來的拱門：兩根柱子 + 橫樑，中間可通過）。旋轉時由引擎換算。

### 積木（BLOCK STUDIO）

積木由 `src/content/furniture/block-studio/index.ts` 的 `blockDef(size)` 從**同一組尺寸**產生，所以美術厚度 = 碰撞厚度 = 頂面承載高度 = 可站立高度 = `h`（測試 spatial #15）。尺寸是資料，不寫在引擎裡：

| id | 名稱 | w × d × h |
| --- | --- | --- |
| `blk-cube` | 方塊 | 1 × 1 × 1 |
| `blk-half` | 半方塊 | 1 × 1 × 0.5 |
| `blk-plate` | 薄板 | 1 × 1 × 0.125 |
| `blk-long-plate` | 長薄板 | 2 × 1 × 0.125 |
| `blk-big-plate` | 大薄板 | 2 × 2 × 0.125 |
| `blk-brick` | 長方塊 | 2 × 1 × 1 |
| `blk-pillar` | 柱 | 1 × 1 × 2 |

新增尺寸 = 在 `BLOCK_SIZES` 加一列。材質是 variant：`params = { c: 顏色, a: 不透明度 }`，不透明（`a = 1`）、半透明（`0.58`）、透明（`0.3`，仍高於點選門檻 40/255）。半透明的 `swatch` 用 `#rrggbbaa`，介面會畫在棋盤格上。

### ArtSource

```ts
| { kind: 'procedural'; model: string }          // 內建：程序化 SVG，model 註冊於 art/models.ts
| { kind: 'image'; views: { 0?: ImageView, 1?: ..., 2?: ..., 3?: ... } }  // STAGE 3 自訂家具
ImageView = { assetId?: string; mirrorOf?: Rotation; anchor: { x, y }; scale: number }
```

- `anchor`：圖片中「占地中心、地面高度」那一點的像素位置。
- `scale`：圖片像素 → 世界像素。
- `mirrorOf`：此方向用另一方向的圖水平翻轉（只在家具左右對稱時使用，見美術規範）。

### VariantDef

```ts
{ id: 'pink', swatch: '#f4a7b9', params: { body: '#f4a7b9', ... } }
```

`params` 傳給程序化 model（顏色參數）；圖片型家具未來可用 `params.assetSet` 選擇另一組圖。

## FurnitureInstance（房間中的家具個體）

| 欄位 | 說明 |
| --- | --- |
| `instanceId` | 房間內唯一 |
| `furnitureId` | 指向定義 |
| `rotation` | 根物件：絕對方向；子物件：相對父家具 |
| `position` | 根物件：占地最小角落 `{x, y, z}`（壁掛：沿牆最小角與高度；空間物件：任意高度 `0 ≤ z ≤ 12`，可為 1/8 等分數） |
| `variant?` | |
| `parentInstanceId?` / `surfaceId?` / `localPosition?` | 堆疊時使用；`localPosition` = 子物件占地中心在父家具未旋轉局部座標中的位置 |
| `customState?` | 預留 |

## RoomData

```ts
{
  id, schemaVersion, name,
  size: { w, d },
  floorData: { tiles: string[] },          // w*d 個材質 id，索引 = y*w + x
  wallData: { left: { wallpaper, visible }, right: { wallpaper, visible }, height },
  furnitureInstances: FurnitureInstance[],
  environmentSettings: { background, exterior? }, // CSS 色碼、可選外景 ID
  thumbnail?: string,                      // 封面 asset id
  createdAt, updatedAt
}
```

房間彼此獨立，不依賴全域場景（未來小鎮的每個場所 = 一個房間）。

## 匯出格式（單一房間）

```json
{ "kind": "pocket-rooms/room", "schemaVersion": 1, "room": { ...RoomData } }
```

匯入時：驗證結構、尺寸、id 格式、數量上限（5000 件、20MB）；修補長度錯誤的地板陣列；移除重複 instance；斷掉的父子連結改為落地；`position.z` 夾在 `0 … maxBuildHeight`（非數字 → 0）；id 已存在時**建立新房間**而不覆蓋。

空間欄位全部是**可選**的新欄位，舊房間與舊定義不需要遷移，`SCHEMA_VERSION` 維持 1。

## IndexedDB（`pocket-rooms`，version 1）

| store | key | 內容 |
| --- | --- | --- |
| `rooms` | id | RoomData |
| `furniture` | id | 使用者自訂 FurnitureDefinition（STAGE 3） |
| `collections` | id | 使用者自訂系列 |
| `assets` | id | `{ id, blob, type, createdAt }`（封面、自訂家具圖） |
| `kv` | key | `favorites`、`recents`、`lastRoom`、`seeded`、`seedLevel`（已送出的範例房間批次，2 = 空中積木實驗室）、`thumb:<roomId>`（自動縮圖） |

## 修改定義時的相容規則

- **不要改既有 id**。要淘汰家具時保留定義（可加 tag `retired` 未來從收藏欄隱藏）。
- 改占地 / 承載面可能讓既有擺放變得不合法：引擎仍會顯示，只是在下次移動時才套用新規則。
- 刪除定義 → 房間顯示問號方塊，不會壞檔；放回定義即恢復。
- 不相容的格式變更：提升 `SCHEMA_VERSION`，在 `validate.ts` 的 `migrateRoom` 加遷移步驟。
