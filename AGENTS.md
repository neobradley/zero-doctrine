# AGENTS.md — 《Zero Doctrine：特勤將軍》專案開發與交接指南

這份文件會在桌面版 **Google Antigravity App** 開啟 `C:\dev\gh\zero-doctrine` 時自動載入，作為本專案架構、驗證指令、技術不變量與地端 MCP 模型分工的單一參考來源。

## 1. 專案總覽

- **名稱**：《Zero Doctrine：特勤將軍》（v3.2）
- **類型**：Three.js 3D 戰術自動戰鬥 + 戰役經營 PWA（支援 RWD 手機／平板／桌面，並可編譯為單檔 HTML）
- **技術棧**：Three.js `0.188` + Vite `8` + TypeScript `~7.1` + Vanilla CSS + `vite-plugin-pwa` + Vitest `5`
- **本機開發目錄**：`C:\dev\gh\zero-doctrine`（Windows 11 Pro ARM64）
- **Shell 注意事項**：提供的所有 PowerShell 腳本必須相容 **Windows PowerShell 5.1**（禁用 `??`、三元 `?:`、`Out-File -Encoding utf8` BOM；寫入 JSON/文字請使用 `UTF8Encoding($false)`）。

## 2. 程式碼架構地圖

```text
src/
├── audio/
│   ├── sfx.ts                      # Web Audio 合成音效（12 招大招 / 警示 / 環境音）
│   └── sfx.test.ts                 # 音效引擎單元測試
├── data/
│   ├── types.ts                    # 核心型別（干員、將軍、任務、協議、晶片、事件）
│   ├── operators.ts                # 可編成特勤干員
│   ├── generals.ts                 # 4 位可遊玩將軍（含 GEN. IRONCLAD）與大招
│   ├── synergies.ts                # 將軍↔干員適配與隊員搭檔特性實戰矩陣
│   ├── missions.ts                 # 戰役與章節整合匯出（對應 missions/ 子模組）
│   ├── missions/                   # 第 1–4 章、Apex Boss Raid 與無盡模式拆分模組
│   ├── protocols.ts                # 陣營協議 / 局勢修正
│   ├── chips.ts                    # 晶片、mythic 稀有度與情報日誌定義
│   └── events.ts                   # 劇情抉擇事件（含 silicon / corridor accord）
├── sim/
│   ├── stats.ts                    # 屬性彙總、機動/穿甲/護盾/晶片/羈絆加成計算
│   ├── battleEngine.ts             # 無 DOM 依賴的戰鬥模擬引擎
│   └── battleEngine.test.ts        # 33 項 Vitest 單元與平衡測試
├── render/
│   ├── proceduralTextures.ts       # 程序化 PBR CanvasTexture（甲板、貨櫃、紐澤西護欄、天空球）
│   ├── unitMeshFactory.ts          # 12 款重建 3D 角色模型與資源釋放
│   ├── helideckDiorama.ts          # 艦艇飛行甲板場景與 22×22 動態海浪
│   ├── generalDiorama.ts           # 4 位將軍專屬 3D 指揮中心背景
│   ├── sceneManager.ts             # Three.js 場景（battle/roster/general）、IBL、陰影與大招運鏡
│   ├── vfxSystem.ts                # 彈道、爆炸與特寫視覺效果
│   └── renderLifecycle.test.ts     # 3D 模型、VFX 與將軍背景釋放測試
├── store/saveStore.ts              # localStorage 存檔與晶片軍械庫狀態
├── ui/
│   ├── battleHud.ts                # 戰鬥 HUD、銘牌防重疊、大招動畫切入
│   ├── campaignView.ts             # 戰役地圖與第 1–4 章／Apex／無盡選擇
│   ├── rosterView.ts               # 「將軍」與「小隊」雙分頁視圖與養成面板
│   ├── chipArmoryModal.ts          # 晶片軍械庫、+0..+5 強化、一鍵裝備與批次拆解
│   ├── intelView.ts                # 情報檔案與故事日誌
│   └── portraits.ts                # 8 張分層戰術干員半身 SVG（零 <defs> ID）
├── main.ts                         # 入口、4 分頁路由與捲動位置保留
├── pwa.ts / pwaStandalone.ts       # PWA 與單檔 HTML 模式切換
└── styles.css                      # RWD 戰術介面樣式（含手機橫向矮螢幕適配）

scripts/build-standalone.mjs        # 產出單檔 HTML 的打包腳本
vite.standalone.config.ts           # 單檔模式 Vite 設定
tools/local-lmstudio-mcp/           # 零依賴 Python 3.12 stdio MCP Server + PS 5.1 安裝器
docs/GDD.md                         # 遊戲設計文件（MVP 規格）
docs/HANDOFF.md                     # v1.0 → v3.2 版本演進與建議下一步
```

## 3. 驗證與建置指令

```powershell
# 單元測試與平衡驗證（目前應為 37/37 passed；Vitest 5 請勿加 --reporter=basic）
npx vitest run

# TypeScript 型別檢查（已啟用 strict: true，應為 0 errors）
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

## 5. 地端 LM Studio MCP 自動判定與觸發規則（`local-lmstudio`）

只要本機桌面版 Antigravity App 已掛載 `tools/local-lmstudio-mcp/` 提供的 `local-lmstudio` MCP Server，主控 Agent 在開發過程中**必須自動判定任務性質並主動觸發對應的地端工具**，無須等待使用者每次手動指定：

### Step A｜派工前健康檢查（Pre-flight）
- 每次會話首次準備派工給地端模型前，先呼叫 `local_llm_list_models` 確認連線端點（預設 `1234`、備援 `1235`）與目標模型已載入。
- 若偵測到重複載入實例（例如同時存在 `model` 與 `model:2`）導致記憶體壓力或推論降速，應主動提醒使用者於 LM Studio 卸載重複實例。

### Step B｜自動派工決策矩陣
- **自動觸發 `local_llm_write_zh`**（預設 `qwen/qwen4-35b-a3b`）：
  - 適用：台灣繁體中文劇情、任務簡報、情報日誌（`INTEL_LOGS`）、外交抉擇文案、干員／將軍背景設定與小批次結構化 JSON 草稿（`json_mode: true`）。
  - 參數規範：單次聚焦 1–2 筆資料、`max_tokens: 1024–2048`，避免單次整章巨量輸出造成逾時。
- **自動觸發 `local_llm_code`**（預設 `mistralai/mistral-5-nano-preview`）：
  - 適用：獨立純函式實作（公式、格式化、資料轉換）、新 Vitest 單元測試草稿、單檔局部重構建議與離線 Code Review。
  - 參數規範：`max_tokens` 設為 `1536–2048`（為 reasoning token 預留足夠額度，避免 `content` 為空）。
- **自動觸發 `local_llm_semantic_rank` / `local_llm_embed`**（預設 `text-embedding-nomic-embed-text-v1.5`）：
  - 適用：5 筆以上設計文件片段、情報日誌或程式碼模組的語意檢索、相關度排序與文案去重比對。
- **主控 Agent 直接保留（不委派地端）**：
  - 跨多檔架構重構、Three.js 3D 場景／幾何與 WebGL 除錯、CSS RWD 細調、即時互動修補、檔案實際寫入，以及最終驗收（`tsc` / `vitest` / `build` / 瀏覽器 QA）。

### Step C｜逾時與空回應自動降級護欄（Auto-Fallback）
- 若地端呼叫發生離線、逾時（超過 240s）、回傳 `(模型未輸出 content 內容)` 或 `json_valid=false`，**立即自動降級由主控 Agent 接手完成**，絕不空等或卡死開發流程。

### Step D｜驗收與透明回報
- **寫入前驗收**：地端產出寫入專案前，主控 Agent 必須核對型別（`npx tsc --noEmit`）、執行測試（`npx vitest run`），並確認繁體中文文案符合 Grounded Fiction 原則（零真實國名或軍隊番號）。
- **協作摘要**：每次開發只要有自動觸發（或因逾時／空回應自動降級）地端模型，回覆末段須附上一行「地端模型協作摘要」（包含使用工具、耗時／速率、採納或降級原因）。
