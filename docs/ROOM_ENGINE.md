# 房間引擎與座標系統

程式：`src/engine/*`（純函式、無 DOM），測試：`tests/engine.test.ts`。

## 1. 世界座標

| 軸 | 意義 | 單位 |
| --- | --- | --- |
| x | 沿著「右牆」方向（往畫面右下） | 格（tile） |
| y | 沿著「左牆」方向（往畫面左下） | 格 |
| z | 高度 | 「高度單位」= 1 格邊長 |

- 房間地板佔 `[0,w] × [0,d]`。
- **右牆** = 平面 `y = 0`；**左牆** = 平面 `x = 0`。玩家從 `(+∞,+∞,+∞)` 方向看進房間（+x、+y、+z 都朝向觀看者）。
- 牆高 `ENGINE.wallHeight = 3.1`。

## 2. 投影（`iso.ts`）

```
TILE_W = 96, TILE_H = 48, zPx = 48   (src/engine/config.ts)
screen.x = (x − y) × 48
screen.y = (x + y) × 24 − z × 48
```

- 2:1 等角（菱形格 96×48 px，1 高度單位 = 48 px）。
- `screenToGrid(sx, sy, z)` 是在指定高度平面上的反投影（承載面命中時用桌面高度反投影）。
- `screenToWall(sx, sy, side)` 把螢幕點反投影到牆面，得到 `{ along, z }`。
- 所有吸附都在世界座標做 → **與縮放倍率無關**（測試 #1）。

## 3. 旋轉

`Rotation = 0 | 1 | 2 | 3`，每一步把局部座標 `(x, y) → (y, −x)`（從上方看順時針 90°）。

| rotation | 家具正面朝向 |
| --- | --- |
| 0 | +y（朝左下的觀看者） |
| 1 | +x（朝右下） |
| 2 | −y（背對，朝左牆） |
| 3 | −x（背對，朝右牆） |

- 占地 `w×d` 在 rotation 1/3 時變成 `d×w`（`rotatedSize`）。
- 壁掛：rotation 0 = 掛在右牆（y=0），rotation 1 = 掛在左牆（x=0）。壁掛只有這兩個方向。
- 子物件的 `rotation` 是**相對於父家具**；絕對方向 = (父絕對方向 + 自身) mod 4。

## 4. 解析（`resolve.ts`）

`resolveRoom(room, catalog)` 把每個 instance 轉成 `ResolvedInstance`：

```
{ inst, def, missing, absRot, box: AABB(world), wall?, parentId?, level }
```

- 根物件：`position` 是占地最小角落（世界座標）+ z。
- 子物件：`parentInstanceId + surfaceId + localPosition`。`localPosition` 是**子物件占地中心**在父家具「未旋轉局部座標」中的位置；解析時依父家具絕對方向旋轉，z = 父 box.z0 + surface.z。
- 找不到定義 → `MISSING_DEF`（顯示為問號方塊），房間不會崩潰；之後安裝回該家具即恢復（測試 #15 的基礎）。
- 孤兒（父不存在）與循環參照會被當成根物件處理。

## 5. 放置規則（`placement.ts`）

`validatePlacement(shape, resolved, candidate, ignoreIds)` → `{ ok, reason?: 'bounds'|'collision'|'surface'|'wall', blockers }`

| 類型 | 規則 |
| --- | --- |
| 地板家具 (`placementType: floor`, `collisionType: solid`) | 占地不可超出房間；與其他 solid 根物件 xy 重疊即衝突；可以放在地毯上（地毯不參與衝突，測試 #9） |
| 地毯 (`rug`) | 只和其他地毯衝突 |
| 壁掛 (`wall`) | 只能在可見的牆上、不超出牆長與牆高；同面牆的壁掛互相衝突；**突出型**壁掛（深度 > 0.15，例如層架）會和下方的 solid 家具做 3D 衝突 |
| 承載面上的小物 | 定義的 `stackTags` 必須有一個在 `surface.accepts` 裡（測試 #8）；占地需完全在承載面內；只和同一承載面上的兄弟衝突 |
| `collisionType: none` | 永不衝突 |

### 吸附

- 整數占地的家具吸附 1 格；小數占地（小物 0.375 格等）吸附 `ENGINE.subGrid = 0.125`。
- 壁掛的高度吸附 `wallZSnap = 0.125`。

### 決定落點（`computeDrop`）

1. 小物（有 `stackTags`）：依**目前畫面繪製順序由前到後**對每個承載面做命中測試（以承載面高度反投影），命中且能放下 → `surface` 目標。
2. 否則壁掛 → 指標所在的牆；其他 → 地板（以指標為占地中心，吸附後夾進房間）。

## 6. 堆疊與父子關係

- 移動父家具 = 只改父家具的 position/rotation；子物件存的是相對位置，自動跟隨（測試 #6、#7）。
- 移動時整棵子樹被當成 `ignore`，不會和自己衝突。
- 刪除父家具會一併刪除子樹（介面會先用自訂對話框確認件數）。
- 複製 = `cloneSubtree`，整棵樹換新 id，再找最近的合法空位。
- 把小物從桌上拖到地上 → 父子連結自動解除；拖到另一張桌上 → 改接到新父家具。
- Undo/Redo 使用整房快照（`History`），父子連結不會被打亂（測試 #11）。

## 7. 前後遮擋（`depthSort.ts`）

每件家具是一個 AABB。兩個 box 的順序用「第一個分離軸」決定：

- 若 `a.x1 ≤ b.x0` → a 在 b 後面（先畫）；y 同理；
- 若 z 分離 → 低的先畫；
- 沒有分離軸（互相穿插）→ 以中心深度 `x+y+z` 比較。

`depthSort` 只對**螢幕矩形重疊**的配對建邊，再做穩定的拓樸排序；祖先一定先於子孫；循環（美術互相穿插的少數情況）以優先度打破。平貼牆面的壁掛在排序時壓扁到牆面平面，避免和牆前家具誤判。地毯在獨立圖層，永遠在家具之下。

## 8. 場景圖層（`render/scene.ts`）

背景（地板+牆，預先合成）→ 格線 → 地面高亮 → 地毯 → 陰影 → 已排序家具 → 上層高亮。

- 陰影由引擎統一產生（依占地大小的柔和橢圓），家具圖片本身不帶地面陰影。
- 點選使用每張貼圖的 alpha mask，像素精準；由前往後找。
- 相機：滾輪 / 捏合縮放（`minZoom 0.35`–`maxZoom 3`）、拖曳平移、置中顯示整個房間。

## 9. 房間大小

`3 ≤ w, d ≤ 24`。縮小房間時若有家具會超出，會先用自訂對話框詢問；隱藏某面牆時，牆上的物品只是不顯示，牆恢復時就回來。
