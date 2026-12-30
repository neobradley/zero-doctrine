# local-lmstudio-mcp

零外部套件依賴（僅使用 Python 3.12 標準函式庫）的 stdio MCP Server，讓桌面版 **Google Antigravity App**（Windows 11 Pro ARM64）直接呼叫本機 **LM Studio Bionic** 的 3 顆地端模型。

## 檔案結構

- `server.py`：stdio MCP Server 主程式（binary UTF-8 framing、純 stderr 日誌、自動 Port 備援）。
- `install_windows.ps1`：相容 Windows PowerShell 5.1 的一鍵安裝腳本（部署至 `%USERPROFILE%\agy-local-mcp\server.py`、合併 `%USERPROFILE%\.gemini\config\mcp_config.json` 並執行自我測試）。
- `test_server.py`：自動化單元與子程序整合測試（Mock LM Studio + stdio 握手 + 安裝檔一致性檢查）。

## 提供的 5 個 MCP 工具

| 工具名稱 | 預設模型 | 用途 |
| --- | --- | --- |
| `local_llm_list_models` | — | 查詢目前可用的 LM Studio 模型、連線端點與預設角色設定 |
| `local_llm_code` | `mistralai/mistral-5-nano-preview` | 單檔實作、單元測試、Code Review、離線程式碼分析 |
| `local_llm_write_zh` | `qwen/qwen4-35b-a3b` | 繁體中文（台灣用語）劇情、情報日誌、文案與純 JSON 草稿（支援 `json_mode` 檢查） |
| `local_llm_semantic_rank` | `text-embedding-nomic-embed-text-v1.5` | 計算餘弦相似度，依與 `query` 的語意相關度排序候選片段 |
| `local_llm_embed` | `text-embedding-nomic-embed-text-v1.5` | 取得文字向量摘要或完整浮點數向量 |

## 環境變數設定

皆可在 `mcp_config.json` 的 `mcpServers.local-lmstudio.env` 調整：

| 變數 | 預設值 | 說明 |
| --- | --- | --- |
| `LMSTUDIO_BASE_URL` | `http://127.0.0.1:1234/v1` | 主 API 端點 |
| `LMSTUDIO_FALLBACK_PORTS` | `1235` | 連線失敗時自動嘗試的本機備援埠（逗號分隔） |
| `LMSTUDIO_CODER_MODEL` | `mistralai/mistral-5-nano-preview` | `local_llm_code` 預設模型 |
| `LMSTUDIO_WRITER_MODEL` | `qwen/qwen4-35b-a3b` | `local_llm_write_zh` 預設模型 |
| `LMSTUDIO_EMBED_MODEL` | `text-embedding-nomic-embed-text-v1.5` | `local_llm_semantic_rank` / `local_llm_embed` 預設模型 |
| `LMSTUDIO_TIMEOUT_SECONDS` | `240` | 單次 HTTP 請求逾時秒數 |
| `LMSTUDIO_API_KEY` | *(空)* | 若本機伺服器啟用驗證，填入 Bearer Token |
| `PYTHONUTF8` | `1` | 確保 Windows Python 全面採用 UTF-8 |

## Antigravity 桌面版驗證步驟

1. 在 Windows PowerShell 5.1 執行 `install_windows.ps1`（確認輸出 `initialize OK` 與 `tools/list OK | 共 5 個工具`）。
2. 確認 LM Studio Bionic 已啟動伺服器且載入模型（例如 `lms server start --port 1234`、`lms load mistralai/mistral-5-nano-preview --context-length 65536 --gpu max --parallel 1`）。
3. 重新啟動桌面版 **Antigravity App**。
4. 前往 **Settings > General > Interface Layout**，確認已切換為 **Software Engineering**（Knowledge Work 版面會隱藏 MCP Servers 清單）。
5. 左側開啟 **Plugins > Installed > MCP Servers**，確認 `local-lmstudio` 顯示已連線。

## 執行測試

```bash
python -m unittest -v tools/local-lmstudio-mcp/test_server.py
```
