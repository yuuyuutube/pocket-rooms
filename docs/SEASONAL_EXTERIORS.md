# 溫泉與新年專屬外景

整合更新（2026-12-04）：兩款外景與空中樓閣範例房已整合 Stage 4 master，保留 Stage 4 的場景效能、圖層、相簿、備份與房間管理功能。下列獨立分支資訊為原始製作紀錄；正式站沿用既有 GitHub Pages 工作流程發布。

## 工作區隔離

- 分支：`art/seasonal-exteriors`，起點為已提交的 master `6df3bd1`。
- 工作區：`E:\projects\yuuyuutube\pocket-rooms-exteriors`。
- 獨立預覽：`http://localhost:5193/`。不同 origin 的 IndexedDB 不會影響 master 的 `5188`。
- 獨立製作期間未修改 Stage 4 的原工作區、未提交內容與分支狀態；完成後依使用者指示整合。

## 兩款新造型

| 外景 ID | 名稱／系列 | 原創造型與動效 |
|---|---|---|
| `onsen-snow-garden` | 薄暮雪見庭園／雪見溫泉旅館 | 藍灰暮空、弦月、層疊雪岸、低矮石砌露天池、竹籬與竹叢、雪帽石燈籠、疏梅與庭松；池面有緩升湯煙 |
| `new-year-shrine` | 晨光初詣參道／綿羊迎春・福氣小町 | 奶油金色晨空、遠丘、上翹鳥居、雙坡神社屋簷、紙燈籠、配對門松、庭松與前側石板參道；四片紙垂維持上端接點並輕晃 |

兩套均為專屬幾何，沒有換色重用聖誕外景。沿用 2:1 投影與無描邊色塊；不使用貼圖、濾鏡或漸層。

主景依房間尺寸排列；後排建物保持在牆頂輪廓外，側景維持在畫布邊界內。外景是背景裝飾，不會產生可操作家具或改變碰撞。

## 檢視與使用

- 外景畫廊：`http://localhost:5193/gallery.html?only=exterior`。
- 單系列畫廊：加上 `&collection=snowview-inn` 或 `&collection=sheep-new-year`。
- 遊戲：「房間外景」、各自「主題系列」與「新品 NEW」皆能選取兩款外景。
- NEW 現收錄 44 件家具與 5 款外景。
- 新建兩個系列示範房會預設套用對應外景，既有儲存房間不會被自動修改。
- 畫廊／縮圖固定在第 0 幀；實際房間播放湯煙、紙垂與薄雲。沿用減少動態效果、隱藏分頁暫停及拍照凍結機制。
- `node scripts/preview-seasonal-scenery.mjs` 可輸出 11 款場景物件的雙方向檢查圖；預設輸出於 worktree 旁 `tmp/seasonal-exteriors`。

## 實作接點與 Stage 4 合併

- 幾何與配置集中在 `src/art/exteriors/models.ts`、`src/art/exteriors/seasonal.ts`；既有 `src/art/exterior.ts` 只增加兩款 ID 的分派。
- 註冊接點為 `src/content/exteriors.ts`、`src/content/releases.ts`；兩個示範房只改預設外景 ID。
- `src/dev/gallery.ts` 讓單系列檢視也能顯示該系列外景。
- **`src/render/scene.ts` 僅需保留 `paintSky()` 的小幅擴充：motion shape 有 `points` 時使用 `Graphics.poly(points,true)`，其餘繼續使用 ellipse，最後共用 fill。合併時保留 Stage 4 對場景的其餘修改，不整份覆蓋。**
- 不更動資料 schema、儲存系統、家具模型、favicon、OG 圖、套件依賴與部署設定。

## 驗證

`tests/seasonalExteriors.test.ts` 檢查註冊、NEW、新建房預設、JSON 交換、全部場景模型的雙方向幾何、小房／大房／長形房／高牆的邊界、動效幾何及紙垂固定接點。另執行完整測試、TypeScript、正式 build 與建置資源檢查，並在瀏覽器檢查兩個示範房及外景畫廊。
