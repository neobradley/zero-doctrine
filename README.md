# Zero Doctrine：特勤將軍

以 **Three.js + Vite + TypeScript + PWA** 打造的 3D 戰術小隊自動戰鬥與戰役經營遊戲（v3.1），支援桌面與行動裝置 RWD 瀏覽及單檔 HTML 打包，並附帶對接本機 **LM Studio** 的零依賴 MCP Server 工具。

## 主要特色

- **3D 戰術場景與模型（v3.1）**：程序化 PBR 材質飛行甲板、動態海浪、`RoomEnvironment` IBL、即時陰影與 12 款倒角重建角色／敵方模型。
- **將軍流派與終局內容**：4 位可遊玩將軍（含 `GEN. IRONCLAD`）、特寫大招動畫、第 1–3 章戰役、劇情抉擇事件與 3 場 Apex Boss Raid（LV.10–30）。
- **晶片軍械庫與強化**：支援 `+0..+5` 強化、一鍵裝備、批次拆解與 `mythic` 稀有度詞條。
- **RWD 與 PWA**：支援行動裝置版面、離線快取與獨立單檔 HTML 建置。
- **地端 AI 工具鏈（`tools/local-lmstudio-mcp/`）**：零外部依賴的 Python 3.12 stdio MCP Server，供桌面版 Google Antigravity App 直接呼叫本機 LM Studio OpenAI 相容端點。

## 快速開始（Windows PowerShell 5.1）

```powershell
# 若尚未安裝 Git 與 Node.js LTS
winget install Git.Git OpenJS.NodeJS.LTS

# 取得專案（建議目錄 C:\dev\gh\zero-doctrine）
mkdir C:\dev\gh -Force
cd C:\dev\gh
git clone https://github.com/neobradley/zero-doctrine.git
cd zero-doctrine

# 安裝依賴並啟動開發伺服器
npm install
npm run dev
```

## 常用指令

```powershell
npx vitest run                                      # 單元與平衡測試（30/30）
npx tsc --noEmit                                    # TypeScript 型別檢查
npm run build                                       # PWA 正式建置
npm run build:standalone                            # 單檔 HTML 建置（dist-standalone/）
python -m unittest -v tools/local-lmstudio-mcp/test_server.py  # MCP 工具測試（5/5）
```

## 文件與工具

- [AGENTS.md](./AGENTS.md)：Antigravity 本機開啟專案時自動載入的架構、不變量與地端 MCP 分工指南。
- [docs/GDD.md](./docs/GDD.md)：遊戲設計文件（MVP 規格）。
- [docs/HANDOFF.md](./docs/HANDOFF.md)：v1.0 → v3.1 開發演進與建議下一步。
- [tools/local-lmstudio-mcp/README.md](./tools/local-lmstudio-mcp/README.md)：零依賴 LM Studio stdio MCP Server 安裝與設定說明。
