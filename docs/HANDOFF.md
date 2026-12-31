# 《Zero Doctrine：特勤將軍》開發交接紀錄（HANDOFF）

本文件彙整從雲端開發階段交接至本機 `C:\dev\gh\zero-doctrine` 之前的版本演進、已驗證狀態與建議後續里程碑。原始 MVP 規格請參閱 [docs/GDD.md](./GDD.md)。

## 版本演進

- **v1.0（MVP）**：確立 Three.js + Vite + TypeScript + PWA 核心框架、模擬戰鬥引擎、戰役流程、小隊編成與基本 3D 飛行甲板場景。
- **v2.0（平衡與第二章）**：調整難度曲線（`OPS 1-2` 掛機必敗）、修正敵方後排名牌重疊、修復機動／穿甲／護盾公式生效問題，新增第二章與新任務類型。
- **v3.0（LV.10–30 終局內容與體驗升級）**：
  - 修正我方 3D 單位倒立問題（`sceneManager.ts` 統一使用 `'YXZ'` Euler 順序）。
  - 新增第 3 章（`m3_1..m3_3` 與抉擇事件 `dilemma_silicon_accord`）、3 場 Apex Boss Raid（`apex_1..apex_3`，掉落 `mythic` 晶片）、第 4 位可遊玩將軍 `GEN. IRONCLAD` 與第 3 章 5 筆情報日誌。
  - 實作晶片軍械庫與強化系統（`+0..+5`、`src/ui/chipArmoryModal.ts`），支援自動裝備、批次拆解與數值差異預覽。
  - 加入將軍大招與干員 S2 特寫動畫（運鏡拉近、邊緣光染色、微頓幀與開關切換）。
- **v3.1（畫面精緻化，目前 HEAD）**：
  - 新增 `src/render/proceduralTextures.ts`：程序化 PBR CanvasTexture（甲板標線、波紋貨櫃、黃黑警示紐澤西護欄、防彈布凹凸貼圖、全息名冊底座、情緒天空球）。
  - 重建 `src/render/unitMeshFactory.ts`：全部 12 款 3D 單位模型升級為 `RoundedBoxGeometry` / `CapsuleGeometry` 倒角結構、多零件武器、旋轉四軸旋翼與待機呼吸／掃視關節。
  - 升級 `src/render/helideckDiorama.ts` 與 `src/render/sceneManager.ts`：斜角護欄、欄杆、艦橋狹縫窗、探照燈光錐、嵌入式 LED、22×22 動態海浪（法線節流 ~6Hz）、`RoomEnvironment` IBL 與 1024×1024 `PCFSoftShadowMap`。
  - 升級 `src/ui/portraits.ts`：8 張分層戰術干員半身 SVG（零 `<defs>` ID，防止 DOM 碰撞）。
- **v3.2（工程加固 × 第 4 章《灰色海峽》 × 音效強化）**：
  - `tsconfig.json` 啟用 `"strict": true`；`unitMeshFactory.ts` / `vfxSystem.ts` / `sceneManager.ts` 補齊 WebGL 幾何／材質釋放與共享貼圖保護，並新增 `src/render/renderLifecycle.test.ts`。
  - 模組化拆分 `src/data/missions/`（`shared.ts`、`chapter1..4.ts`、`apex.ts`、`endless.ts`），新增第 4 章《灰色海峽》（`m4_1..m4_3`，LV.19–25）、外交抉擇 `dilemma_corridor_charter` 與 5 筆情報日誌（`log_m4_1..log_m4_3`、`log_c4_choice_a/b`）。
  - 升級 `src/audio/sfx.ts`：補齊全部 12 招將軍大招獨立合成音效（含敵方音高區分）、Boss/增援/波次/ROE 警示音、分頁隱藏靜音與甲板／海面環境音，並新增 `src/audio/sfx.test.ts`。

## 交接前已驗證項目

- `npx vitest run`：30/30 passed
- `npx tsc --noEmit`：0 errors
- `npm run build`：PWA 建置成功
- `npm run build:standalone`：單檔 HTML 建置驗證通過（約 870 KB）
- `python -m unittest -v tools/local-lmstudio-mcp/test_server.py`：5/5 passed
- 桌面 `1280×720` 與行動 `390×844` RWD 瀏覽器 QA：0 console/page error、0 橫向溢出、`.unit-plate` 無重疊。

## 建議下一步方向

1. **第 4 章劇情擴充（台海與東盟／南亞灰色地帶）**：結合地端 `local_llm_write_zh`（`qwen/qwen4-35b-a3b`，啟用 `json_mode: true`）快速生成任務簡報、情報日誌與搖擺地帶抉擇事件草稿，再由主控 Agent 審核整合至 `src/data/missions.ts` 與 `src/data/events.ts`。
2. **音效與打擊感補強**：擴充 `src/audio/sfx.ts` 的大招音效與低音量環境海風／警示音，並確認行動裝置瀏覽器首次點擊解鎖 `AudioContext`。
3. **實機行動端／平板 PWA 測試**：在真實手機／平板安裝 PWA，驗證觸控操作、幀率與離線快取更新。
4. **地端工作流整合**：透過 `tools/local-lmstudio-mcp/` 以 `local_llm_code` 分攤新單元測試草稿與單檔 Code Review。
