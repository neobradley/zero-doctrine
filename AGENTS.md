# AGENTS.md — 《Zero Doctrine：特勤將軍》專案開發與交接指南

這份文件會在桌面版 **Google Antigravity App** 開啟 `C:\dev\gh\zero-doctrine` 時自動載入，作為本專案架構、驗證指令、技術不變量與地端 MCP 模型分工的單一參考來源。

## 1. 專案總覽

- **名稱**：《Zero Doctrine：特勤將軍》（v3.1）
- **類型**：Three.js 3D 戰術自動戰鬥 + 戰役經營 PWA（支援 RWD 手機／平板／桌面，並可編譯為單檔 HTML）
- **技術棧**：Three.js `0.188` + Vite `8` + TypeScript `~7.1` + Vanilla CSS + `vite-plugin-pwa` + Vitest `5`
- **本機開發目錄**：`C:\dev\gh\zero-doctrine`（Windows 11 Pro ARM64）
- **Shell 注意事項**：提供的所有 PowerShell 腳本必須相容 **Windows PowerShell 5.1**（禁用 `??`、三元 `?:`、`Out-File -Encoding utf8` BOM；寫入 JSON/文字請使用 `UTF8Encoding($false)`）。

## 2. 程式碼架構地圖

```text
src/
├── audio/sfx.ts                    # Web Audio 合成音效
├── data/
│   ├── types.ts                    # 核心型別（干員、將軍、任務、協議、晶片、事件）
│   ├── operators.ts                # 可編成特勤干員
│   ├── generals.ts                 # 4 位可遊玩將軍（含 GEN. IRONCLAD）與大招
│   ├── missions.ts                 # 第 1–3 章戰役 + 3 場 Apex Boss Raid
│   ├── protocols.ts                # 陣營協議 / 局勢修正
│   ├── chips.ts                    # 晶片與 mythic 稀有度定義
│   └── events.ts                   # 劇情抉擇事件（含 silicon accord）與情報日誌
├── sim/
│   ├── stats.ts                    # 屬性彙總、機動/穿甲/護盾/晶片強化計算
│   ├── battleEngine.ts             # 無 DOM 依賴的戰鬥模擬引擎
│   └── battleEngine.test.ts        # 30 項 Vitest 單元與平衡測試
├── render/
│   ├── proceduralTextures.ts       # 程序化 PBR CanvasTexture（甲板、貨櫃、紐澤西護欄、天空球）
│   ├── unitMeshFactory.ts          # 12 款重建 3D 角色與敵方模型
│   ├── helideckDiorama.ts          # 艦艇飛行甲板場景與 22×22 動態海浪
│   ├── sceneManager.ts             # Three.js 場景、IBL、陰影、動畫與大招運鏡
│   └── vfxSystem.ts                # 彈道、爆炸與特寫視覺效果
├── store/saveStore.ts              # localStorage 存檔與晶片軍械庫狀態
├── ui/
│   ├── battleHud.ts                # 戰鬥 HUD、銘牌防重疊、大招動畫切入
│   ├── campaignView.ts             # 戰役地圖與章節選擇
│   ├── rosterView.ts               # 小隊編成與 LV.10–30 養成
│   ├── chipArmoryModal.ts          # 晶片軍械庫、+0..+5 強化、一鍵裝備與批次拆解
│   ├── intelView.ts                # 情報檔案與故事日誌
│   └── portraits.ts                # 8 張分層戰術干員半身 SVG（零 <defs> ID）
├── main.ts                         # 入口與畫面路由
├── pwa.ts / pwaStandalone.ts       # PWA 與單檔 HTML 模式切換
└── styles.css                      # RWD 戰術介面樣式

scripts/build-standalone.mjs        # 產出單檔 HTML 的打包腳本
vite.standalone.config.ts           # 單檔模式 Vite 設定
tools/local-lmstudio-mcp/           # 零依賴 Python 3.12 stdio MCP Server + PS 5.1 安裝器
docs/GDD.md                         # 遊戲設計文件（MVP 規格）
docs/HANDOFF.md                     # v1.0 → v3.1 版本演進與建議下一步
```

## 3. 驗證與建置指令

```powershell
# 單元測試與平衡驗證（目前應為 30/30 passed；Vitest 5 請勿加 --reporter=basic）
npx vitest run

# TypeScript 型別檢查（應為 0 errors）
npx tsc --noEmit

# PWA 正式建置
npm run build

# 單檔可攜 HTML 建置（輸出至 dist-standalone/）
npm run build:standalone

# 本機 MCP Server 自動化測試（應為 5/5 passed）
python -m unittest -v tools/local-lmstudio-mcp/test_server.py
```

## 4. 關鍵技術不變量（勿隨意破壞）

1. **`src/render/sceneManager.ts` 的 `'YXZ'` Euler 順序**：必須保留 `'YXZ'`，避免 `lookAt` + `rotation.x` 導致我方 3D 模型倒立或掉到甲板下。
2. **`src/render/helideckDiorama.ts` / `sceneManager.ts` 的效能限制**：海面網格維持 `22×22` 並節流更新法線（約 6Hz），`RoundedBoxGeometry` bevel segments 保持精簡，以確保行動裝置與軟體 WebGL 順暢。
3. **`src/ui/portraits.ts` SVG 零 `<defs>` ID**：所有 SVG 不得使用 `<defs>` ID，防止同頁多張卡片或 HUD 共存時發生 DOM ID 碰撞導致漸層／遮罩消失。
4. **公開 Repo 資安衛生**：絕不可提交 API Key、Token、私人憑證或個人電腦使用者名稱／絕對路徑（文件與腳本請統一使用 `%USERPROFILE%` 或 `C:\dev\gh\zero-doctrine`）。

## 5. 地端 LM Studio MCP 分工規範（`local-lmstudio`）

若本機桌面版 Antigravity App 已掛載 `tools/local-lmstudio-mcp/` 提供的 `local-lmstudio` MCP Server，可依任務性質派工：

- **`local_llm_list_models`**：檢查本機 LM Studio Bionic 目前連到哪個埠（預設 `1234`、自動備援 `1235`）及已載入模型清單。
- **`local_llm_code`**（預設 `mistralai/mistral-5-nano-preview`）：
  - 適合單檔函式實作、Vitest 測試草稿、局部重構與離線 Code Review。
  - **驗收**：回傳程式碼寫入專案前，主控 Agent 必須核對型別並執行 `npx tsc --noEmit` 與 `npx vitest run`。
- **`local_llm_write_zh`**（預設 `qwen/qwen4-35b-a3b`）：
  - 適合高速生成台灣繁體中文劇情、情報日誌、任務簡報、對話，或搭配 `json_mode: true` 產出結構化遊戲資料草稿（注意檢查回應頁尾的 `json_valid=true`）。
- **`local_llm_semantic_rank` / `local_llm_embed`**（預設 `text-embedding-nomic-embed-text-v1.5`）：
  - 適合在本機對大量設計文件或程式碼片段做語意排序與檢索。
