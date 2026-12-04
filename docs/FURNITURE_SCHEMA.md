# 家具與房間資料格式

型別定義：`src/model/types.ts`。房間 `SCHEMA_VERSION = 1`；家具定義 `FURNITURE_SCHEMA_VERSION = 2`（STAGE 3 只新增可選欄位，所有版本 1 的定義原樣即為合法的版本 2）。驗證程式：`src/model/furnitureSchema.ts`（瀏覽器與 `npm run furniture:validate` 共用）。所有持久化紀錄都有穩定 id 與 `schemaVersion`；讀取時經過 `migrateRoom` / `sanitizeRoom`。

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
| `interactionPoints?` | `[]` | 預留（STAGE 5+），目前只接受空陣列 |
| `shadow?` | boolean | 地面接觸陰影，預設 `true`；玻璃板、懸空裝飾可設 `false` |
| `archived?` | boolean | 封存：從收藏欄隱藏，但已布置的房間照常顯示與操作 |
| `creator?` / `source?` | string | 製作者、來源（例如「AI 協作」與工具名稱） |
| `environmentTags?` / `materialTags?` | string[] | 預留：環境（室內 / 戶外 / 水邊）與材質（木 / 玻璃 / 布）標籤，供未來天氣、音效、搜尋使用 |
| `abilities?` | (`decorative`/`animated`/`interactive`/`functional`)[] | 家具能力，可並存；未填 = 純裝飾。見下方「功能性家具（預留）」 |
| `functions?` | `FurnitureFunctionBinding[]` | 預留（STAGE 5.2） |
| `limits?` | `FurnitureLimits` | 預留（STAGE 5.2）：放置 / 啟用限制 |
| `createdAt`, `updatedAt` | number | `updatedAt` 參與貼圖快取 key，改了定義就會重畫 |

### SurfaceDef（承載面）

```ts
{ id: 'top', rect: { x0, y0, x1, y1 }, z: 0.74, accepts: ['small', 'appliance', 'soft'] }
```

- `rect` 是 rotation 0 局部座標（原點 = 占地最小角落）中的可用範圍。
- `z` 是承載面距家具底部的高度。
- 目前使用的承載面 id：`top`（桌面、櫃面、層架、床面、積木頂面）、`seat`（椅面、沙發座）。
- `name?`：工坊顯示名稱（最多 30 字）。`enabled?: false`：不再接受新物件，已放的物件保留（引擎的 `resolvedSurfaces` 略過停用的承載面）。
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
| { kind: 'procedural'; model: string }   // 內建：程序化 SVG，model 註冊於 art/models.ts（匯入時只接受 builtin.*）
| { kind: 'part' }                          // 自訂建築零件：圖由 footprint × height 產生（美術 = 碰撞 = 承載面）
| { kind: 'image'; views: { 0?: ImageView, 1?: ..., 2?: ..., 3?: ... } }  // 圖片家具（FURNITURE LAB）
ImageView = { assetId?: string; mirrorOf?: Rotation; anchor: { x, y }; scale: number; source?: ImageRecipe }
ImageRecipe = { original: assetId; w; h; key?: { color, tolerance }; flipX?; crop?: { x, y, w, h }; pad? }
```

- `anchor`：圖片中「占地中心、家具底面」那一點的像素位置（壁掛同樣是占地中心、底部）。
- `scale`：圖片像素 → 世界像素；2x 素材用 `0.5`。
- `mirrorOf`：此方向用另一方向的圖水平翻轉。是否鏡像由製作者決定（不對稱家具鏡像後左右會相反）。鏡像來源本身不能是鏡像。
- `availableRotations` 只能列出有圖（或鏡像）的方向；驗證器不會假裝缺少的方向存在。
- `source`：非破壞式處理紀錄。原圖另存為一個 asset，`assetId` 是處理後的結果；順序為「去背 → 翻轉 → 裁切 → 加邊」。重新編輯時從原圖重做，錨點換算見 `src/lab/imageOps.ts`。

### VariantDef

```ts
{ id: 'pink', swatch: '#f4a7b9', params: { body: '#f4a7b9', ... } }
```

`params` 傳給程序化 model（顏色參數）；建築零件用 `params = { c, a }`。

圖片家具的變體可以有自己的圖：`views?: { 0?: ImageView, ... }`；某方向沒有變體圖時使用定義本身的圖。`name?` 是顯示名稱。所有變體**共用**占地、碰撞與承載面，所以換色永遠不會讓房間擺放失效。

## 資料版本策略

- 新功能優先以**可選欄位**加入；不提升版本、不需要遷移。STAGE 3 的所有新欄位都是這一類。
- 讀取端接受 `schemaVersion ≤ FURNITURE_SCHEMA_VERSION`；更新的版本明確回報「不支援的資料版本」，不猜測內容。
- 不相容變更才提升版本，並在 `furnitureSchema.ts` / `validate.ts` 加入遷移步驟；舊資料永遠在讀取時遷移、不在背景改寫。
- 未知欄位：丟棄並提出警告（不會讓整件家具失敗）。
- 浮點雜訊（`0.1 + 0.2`）在驗證時清除到 1e-6，避免接觸面判斷誤差；不會把使用者的明確數值吸附到其他格點。

## 功能性家具（預留，STAGE 5.2 實作）

家具能力分為 Decorative、Animated、Interactive、Functional，可以並存（例如會動又能播放音樂的唱機）。STAGE 3 只保存資料，**不執行任何功能**。

```ts
FurnitureFunctionBinding = {
  functionId: string;                         // 內建 Function Registry 的 id，例如 'room.bgm'
  params?: Record<string, string | number | boolean>;  // 只接受純值
  trigger?: 'tap' | 'place' | 'always';       // 欣賞模式的觸發方式；編輯模式一律是選取
  scope?: 'instance' | 'room' | 'world';      // 狀態存在哪裡
  onRemove?: 'stop' | 'keep';                 // 家具移除時效果停止或保留
}
FurnitureLimits = { placement?: UsageLimit[]; activation?: UsageLimit[] }
UsageLimit = { scope: 'furniture' | 'room' | 'world' | 'functionType'; max: number; functionId?: string }
```

- **只能放置一件**（`placement`）與**只能啟用一件**（`activation`）是不同的限制。沒有限制 = 無限。
- `functionType` 以 `functionId` 計數：CD 播放器、唱機、音樂盒都是 `room.bgm`，同一房間同時只啟用一個時寫 `activation: [{ scope: 'functionType', max: 1, functionId: 'room.bgm' }]`。
- 狀態：`FurnitureInstance.customState`（個體）、`RoomData.functionState`（房間，匯入時保留，上限 64KB）；世界層級狀態屬於 STAGE 5.2。
- 安全：匯入的 JSON、SVG、素材包只能**指名**內建功能並傳入純值，永遠不執行任何程式碼；參數若是物件或函式會被拒絕。
- 不得把功能做成強迫經營、每日任務或照顧義務；世界管理類必要功能永遠保留一般 UI 入口，移除家具不會造成操作死鎖。
- 觸發的接點已預留：`studio/functions.ts` 的 `FunctionHost` 介面與 `Studio.functionHost`。欣賞模式點一下有 `functions` 的家具時呼叫 `functionHost.activate(...)`；編輯模式點一下永遠是選取。目前沒有註冊任何功能，所以功能性家具的行為和一般家具完全相同。
- 工坊、匯入、匯出會原樣保留 `abilities`、`functions`、`limits`（不提供編輯介面，見 FURNITURE_LAB §10）。
- STAGE 4.7 確認：家具包、房間複製（`functionState` / `customState` 內的實例 id 會重新對應）、藍圖（`customState`）、世界備份與合併、家具版本更新都保留這些欄位。尚未有「功能槽位」欄位，也沒有任何地方檢查 `limits`；見 ROADMAP STAGE 5.2 第 9、10 點。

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

## IndexedDB（`pocket-rooms`，version 2）

版本 2（STAGE 3）只新增 `drafts`、`materials` 兩個 store；升級不改寫既有資料。

| store | key | 內容 |
| --- | --- | --- |
| `rooms` | id | RoomData |
| `furniture` | id | 使用者自訂 FurnitureDefinition（STAGE 3） |
| `collections` | id | 使用者自訂系列 |
| `assets` | id | `{ id, blob, type, createdAt }`（封面、自訂家具圖）。工坊圖片以內容雜湊為 id（`img-` + SHA-256 前 32 字），同一張圖只存一次 |
| `drafts` | id | 工坊草稿 `{ id, kind: furniture/floor/wallpaper, data, publishedId?, savedAt }`；房間永遠不讀草稿 |
| `materials` | id | 已發布的自訂地板 / 壁紙 `CustomMaterial` |
| `kv` | key | `favorites`、`recents`、`lastRoom`、`seeded`、`seedLevel`（已送出的範例房間批次，2 = 空中積木實驗室）、`thumb:<roomId>`（自動縮圖） |

## 修改定義時的相容規則

- **不要改既有 id**。要淘汰家具時用 `archived: true` 封存（收藏欄隱藏、房間照常使用）。
- 改占地 / 承載面可能讓既有擺放變得不合法：引擎仍會顯示，只是在下次移動時才套用新規則。
- 刪除定義 → 房間顯示問號方塊，不會壞檔；放回定義即恢復。
- 不相容的格式變更：提升 `SCHEMA_VERSION`，在 `validate.ts` 的 `migrateRoom` 加遷移步驟。

## CustomMaterial（自訂地板 / 壁紙）

```ts
{
  id, kind: 'floor' | 'wallpaper', name, swatch, custom: true, schemaVersion,
  assetId,              // 平面圖（已投影的等角磁磚在匯入時轉回平面）
  repeat,               // 一張圖覆蓋幾格（0.25–8）
  mode: 'flat' | 'iso', // 原始素材的畫法，供重新編輯
  fit?: 'repeat' | 'stretch',  // 壁紙：垂直重複，或拉伸成整面牆高
  source?,              // 原始上傳（ImageRecipe.original），assetId 由它重新產生
  mirror?: true,        // 原圖鏡射成 2×2，保證無縫重複
  collectionId?, tags?, archived?, createdAt, updatedAt
}
```

`assetId` 永遠是**平面**圖：引擎把每格地板畫成正方形再一次投影（`render/backdrop.ts`），牆面也是一格一段的平面條帶再投影，左右牆共用同一套公式。`mode: 'iso'` 的原圖是菱形地磚，工坊用投影的反函數（`lab/materialOps.ts` 的 `unprojectIso`）轉成平面正方形後存成 `assetId`。

房間的 `floorData.tiles` 與 `wallData.*.wallpaper` 直接存材質 id；自訂材質遺失時退回第一個內建材質顯示，房間資料不變。
