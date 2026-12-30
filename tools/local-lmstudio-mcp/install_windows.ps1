#requires -Version 5.1
# Antigravity Desktop App - Local LM Studio MCP Server Installer (Windows PowerShell 5.1)
$ErrorActionPreference = "Stop"

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

Write-Host "=== 1. 檢查 Python 3.10+ ===" -ForegroundColor Cyan
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    throw "找不到 python 指令。請先安裝 Python 3.10+（並加入 PATH）後再執行。"
}
$pythonExe = $pythonCmd.Source
$pyVerRaw = (& $pythonExe -c "import sys; print(str(sys.version_info.major) + '.' + str(sys.version_info.minor))" 2>&1).Trim()
if ($LASTEXITCODE -ne 0 -or -not ($pyVerRaw -match '^(\d+)\.(\d+)$')) {
    throw "無法取得 Python 版本資訊（輸出：$pyVerRaw）。"
}
$pyMajor = [int]$Matches[1]
$pyMinor = [int]$Matches[2]
if ($pyMajor -lt 3 -or ($pyMajor -eq 3 -and $pyMinor -lt 10)) {
    throw "需要 Python 3.10 以上版本，目前偵測到 $pyVerRaw ($pythonExe)。"
}
Write-Host "使用 Python $pyVerRaw : $pythonExe" -ForegroundColor Green

Write-Host "`n=== 2. 部署 zero-dependency server.py ===" -ForegroundColor Cyan
$installDir = Join-Path $env:USERPROFILE "agy-local-mcp"
if (-not (Test-Path $installDir)) {
    New-Item -ItemType Directory -Path $installDir -Force | Out-Null
}
$serverPath = Join-Path $installDir "server.py"

$serverCode = @'
#!/usr/bin/env python3
"""Zero-dependency stdio MCP server bridging Antigravity to local LM Studio Bionic."""

import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from typing import Any

SERVER_NAME = "local-lmstudio"
SERVER_VERSION = "1.0.0"
DEFAULT_PROTOCOL_VERSION = "2025-06-18"
SUPPORTED_PROTOCOL_VERSIONS = (
    "2024-11-05",
    "2025-03-26",
    "2025-06-18",
    "2025-11-25",
    "2026-07-28",
)

DEFAULT_BASE_URL = "http://127.0.0.1:1234/v1"
DEFAULT_FALLBACK_PORTS = "1235"
DEFAULT_CODER_MODEL = "mistralai/mistral-5-nano-preview"
DEFAULT_WRITER_MODEL = "qwen/qwen4-35b-a3b"
DEFAULT_EMBED_MODEL = "text-embedding-nomic-embed-text-v1.5"
DEFAULT_TIMEOUT_SECONDS = 240.0

DEFAULT_CODER_SYSTEM_PROMPT = (
    "You are an expert software engineer. Produce accurate, clean, minimal, "
    "production-ready code and concise technical explanations. "
    "Preserve types and edge-case handling."
)

DEFAULT_WRITER_SYSTEM_PROMPT = (
    "你是專業的繁體中文（台灣用語）內容與遊戲文案撰寫助手。"
    "請保持敘事自然精準、用語一致，避免中國大陸慣用語與不必要的寒暄。"
)

JSON_MODE_INSTRUCTION = (
    "請只輸出合法且可直接被 JSON.parse 解析的原始 JSON 內容，"
    "不要加上 Markdown 程式碼區塊圍欄（```json）、前言或結語。"
)


def log(message: str) -> None:
    """Write diagnostic logs strictly to stderr so stdout stays pure JSON-RPC."""
    sys.stderr.write(f"[{SERVER_NAME}] {message}\n")
    sys.stderr.flush()


def _parse_timeout(raw: str | None) -> float:
    if not raw:
        return DEFAULT_TIMEOUT_SECONDS
    try:
        value = float(raw.strip())
        if value > 0:
            return value
    except ValueError:
        pass
    log(f"Invalid LMSTUDIO_TIMEOUT_SECONDS={raw!r}, falling back to {DEFAULT_TIMEOUT_SECONDS}")
    return DEFAULT_TIMEOUT_SECONDS


def _normalize_base_url(url: str) -> str:
    cleaned = url.strip().rstrip("/")
    if not cleaned:
        return DEFAULT_BASE_URL
    return cleaned


class LMStudioClient:
    """HTTP client for LM Studio's OpenAI-compatible local API with port fallback."""

    def __init__(self) -> None:
        self.primary_base_url = _normalize_base_url(
            os.environ.get("LMSTUDIO_BASE_URL", DEFAULT_BASE_URL)
        )
        self.fallback_ports = self._parse_fallback_ports(
            os.environ.get("LMSTUDIO_FALLBACK_PORTS", DEFAULT_FALLBACK_PORTS)
        )
        self.coder_model = os.environ.get("LMSTUDIO_CODER_MODEL", DEFAULT_CODER_MODEL).strip()
        self.writer_model = os.environ.get("LMSTUDIO_WRITER_MODEL", DEFAULT_WRITER_MODEL).strip()
        self.embed_model = os.environ.get("LMSTUDIO_EMBED_MODEL", DEFAULT_EMBED_MODEL).strip()
        self.timeout_seconds = _parse_timeout(os.environ.get("LMSTUDIO_TIMEOUT_SECONDS"))
        self.api_key = os.environ.get("LMSTUDIO_API_KEY", "").strip()
        self._active_base_url: str | None = None

    @staticmethod
    def _parse_fallback_ports(raw: str) -> list[int]:
        ports: list[int] = []
        for token in raw.split(","):
            token = token.strip()
            if not token:
                continue
            try:
                port = int(token)
                if 1 <= port <= 65535 and port not in ports:
                    ports.append(port)
            except ValueError:
                log(f"Ignoring invalid fallback port: {token!r}")
        return ports

    def candidate_base_urls(self) -> list[str]:
        ordered: list[str] = []
        if self._active_base_url:
            ordered.append(self._active_base_url)
        if self.primary_base_url not in ordered:
            ordered.append(self.primary_base_url)
        for port in self.fallback_ports:
            url = f"http://127.0.0.1:{port}/v1"
            if url not in ordered:
                ordered.append(url)
        return ordered

    def _build_headers(self, has_body: bool) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        if has_body:
            headers["Content-Type"] = "application/json; charset=utf-8"
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def _request_json(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
        model_hint: str | None = None,
    ) -> tuple[dict[str, Any], str, float]:
        body_bytes: bytes | None = None
        if payload is not None:
            body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")

        headers = self._build_headers(has_body=body_bytes is not None)
        candidates = self.candidate_base_urls()
        connection_errors: list[str] = []

        for base_url in candidates:
            url = f"{base_url}{path}"
            req = urllib.request.Request(
                url=url,
                data=body_bytes,
                headers=headers,
                method=method,
            )
            started = time.perf_counter()
            try:
                with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                    raw = resp.read().decode("utf-8", errors="replace")
                elapsed = time.perf_counter() - started
                self._active_base_url = base_url
                try:
                    data = json.loads(raw)
                except json.JSONDecodeError as exc:
                    raise RuntimeError(
                        f"LM Studio 回傳非 JSON 內容 ({url}): {exc}\n原始內容：{raw[:500]}"
                    ) from exc
                if not isinstance(data, dict):
                    raise RuntimeError(f"LM Studio 回傳格式異常 ({url}): 預期為 JSON 物件")
                return data, base_url, elapsed
            except urllib.error.HTTPError as exc:
                self._active_base_url = base_url
                raw_err = ""
                try:
                    raw_err = exc.read().decode("utf-8", errors="replace")
                except OSError:
                    pass
                hint = ""
                if exc.code in (400, 404):
                    target = model_hint or "<model>"
                    hint = (
                        f"\n提示：請確認模型已載入（例如執行 `lms load {target}` 或在 Bionic UI 載入模型），"
                        "並核對 model identifier 是否正確。"
                    )
                raise RuntimeError(
                    f"LM Studio HTTP {exc.code} 錯誤 ({url}): {raw_err[:800] or exc.reason}{hint}"
                ) from exc
            except (TimeoutError,) as exc:
                raise RuntimeError(
                    f"LM Studio 請求逾時 ({url}，超過 {self.timeout_seconds:g}s): {exc}"
                ) from exc
            except (urllib.error.URLError, OSError) as exc:
                reason = getattr(exc, "reason", exc)
                if isinstance(reason, TimeoutError):
                    raise RuntimeError(
                        f"LM Studio 請求逾時 ({url}，超過 {self.timeout_seconds:g}s): {reason}"
                    ) from exc
                connection_errors.append(f"{base_url} -> {reason}")
                log(f"Connection failed for {base_url}: {reason}")
                continue

        tried = "\n".join(f"- {item}" for item in connection_errors)
        raise RuntimeError(
            "無法連線至任何本機 LM Studio API 端點：\n"
            f"{tried}\n"
            "提示：請先啟動本機伺服器（例如 `lms server start --port 1234`），或確認 Bionic 的 Local Server 已開啟。"
        )

    def list_models(self) -> tuple[list[str], str, float]:
        data, base_url, elapsed = self._request_json("GET", "/models")
        items = data.get("data", [])
        model_ids: list[str] = []
        if isinstance(items, list):
            for entry in items:
                if isinstance(entry, dict) and isinstance(entry.get("id"), str):
                    model_ids.append(entry["id"])
        return model_ids, base_url, elapsed

    def chat_completion(
        self,
        *,
        model: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None,
        max_tokens: int,
    ) -> tuple[dict[str, Any], str, float]:
        messages: list[dict[str, str]] = []
        if system_prompt.strip():
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": user_prompt})

        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "max_tokens": max_tokens,
        }
        if temperature is not None:
            payload["temperature"] = temperature

        return self._request_json("POST", "/chat/completions", payload=payload, model_hint=model)

    def create_embeddings(
        self,
        *,
        model: str,
        texts: list[str],
    ) -> tuple[list[list[float]], str, float, dict[str, Any]]:
        payload: dict[str, Any] = {
            "model": model,
            "input": texts,
        }
        data, base_url, elapsed = self._request_json(
            "POST", "/embeddings", payload=payload, model_hint=model
        )
        raw_items = data.get("data")
        if not isinstance(raw_items, list) or not raw_items:
            raise RuntimeError(f"LM Studio Embeddings 回傳空結果 ({base_url})")

        # Preserve input order using the index field when present.
        indexed: list[tuple[int, list[float]]] = []
        for pos, item in enumerate(raw_items):
            if not isinstance(item, dict) or not isinstance(item.get("embedding"), list):
                raise RuntimeError("LM Studio Embeddings 回傳項目缺少 embedding 陣列")
            idx = item.get("index", pos)
            if not isinstance(idx, int):
                idx = pos
            vector = [float(v) for v in item["embedding"]]
            indexed.append((idx, vector))
        indexed.sort(key=lambda pair: pair[0])
        vectors = [pair[1] for pair in indexed]
        usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
        return vectors, base_url, elapsed, usage


def _cosine_similarity(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for x, y in zip(a, b):
        dot += x * y
        norm_a += x * x
        norm_b += y * y
    denom = math.sqrt(norm_a) * math.sqrt(norm_b)
    if denom == 0.0:
        return 0.0
    return dot / denom


def _require_str(args: dict[str, Any], key: str) -> str:
    val = args.get(key)
    if not isinstance(val, str) or not val.strip():
        raise ValueError(f"參數 '{key}' 必須為非空字串。")
    return val


def _optional_str(args: dict[str, Any], key: str) -> str | None:
    val = args.get(key)
    if val is None:
        return None
    if not isinstance(val, str):
        raise ValueError(f"參數 '{key}' 必須為字串。")
    cleaned = val.strip()
    return cleaned if cleaned else None


def _optional_float(args: dict[str, Any], key: str) -> float | None:
    val = args.get(key)
    if val is None:
        return None
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        raise ValueError(f"參數 '{key}' 必須為數字。")
    return float(val)


def _int_in_range(args: dict[str, Any], key: str, default: int, min_val: int, max_val: int) -> int:
    val = args.get(key, default)
    if isinstance(val, bool) or not isinstance(val, int):
        raise ValueError(f"參數 '{key}' 必須為整數。")
    if val < min_val or val > max_val:
        raise ValueError(f"參數 '{key}' 必須介於 {min_val} 與 {max_val} 之間。")
    return val


def _optional_bool(args: dict[str, Any], key: str, default: bool = False) -> bool:
    val = args.get(key, default)
    if not isinstance(val, bool):
        raise ValueError(f"參數 '{key}' 必須為布林值。")
    return val


def _string_list(args: dict[str, Any], key: str, min_len: int, max_len: int) -> list[str]:
    val = args.get(key)
    if not isinstance(val, list):
        raise ValueError(f"參數 '{key}' 必須為字串陣列。")
    if len(val) < min_len or len(val) > max_len:
        raise ValueError(f"參數 '{key}' 長度必須介於 {min_len} 與 {max_len} 之間。")
    result: list[str] = []
    for i, item in enumerate(val):
        if not isinstance(item, str):
            raise ValueError(f"參數 '{key}[{i}]' 必須為字串。")
        result.append(item)
    return result


def _format_chat_output(
    data: dict[str, Any],
    *,
    model: str,
    base_url: str,
    elapsed: float,
    include_reasoning: bool,
    extra_footer: str | None = None,
) -> str:
    choices = data.get("choices")
    if not isinstance(choices, list) or not choices:
        raise RuntimeError(f"LM Studio 回傳缺少 choices ({base_url})")
    first = choices[0] if isinstance(choices[0], dict) else {}
    message = first.get("message") if isinstance(first.get("message"), dict) else {}
    content = message.get("content")
    content_text = content if isinstance(content, str) else ""
    reasoning = message.get("reasoning_content")
    reasoning_text = reasoning if isinstance(reasoning, str) else ""
    finish_reason = first.get("finish_reason") or "unknown"

    usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
    prompt_tokens = usage.get("prompt_tokens")
    completion_tokens = usage.get("completion_tokens")
    tps_text = "N/A"
    if isinstance(completion_tokens, (int, float)) and elapsed > 0:
        tps_text = f"{completion_tokens / elapsed:.1f}"

    parts: list[str] = []
    if include_reasoning and reasoning_text:
        parts.append(f"<reasoning>\n{reasoning_text}\n</reasoning>")
    parts.append(content_text if content_text else "(模型未輸出 content 內容)")

    footer_items = [
        f"model={model}",
        f"endpoint={base_url}",
        f"elapsed={elapsed:.2f}s",
        f"prompt_tok={prompt_tokens if prompt_tokens is not None else 'N/A'}",
        f"completion_tok={completion_tokens if completion_tokens is not None else 'N/A'}",
        f"speed={tps_text} tok/s",
        f"finish={finish_reason}",
    ]
    if extra_footer:
        footer_items.append(extra_footer)
    parts.append("\n---\n" + " | ".join(footer_items))
    return "\n\n".join(parts)


TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "name": "local_llm_list_models",
        "description": (
            "查詢本機 LM Studio Bionic API 目前可用的模型清單、連線端點與預設角色模型設定"
            "（coder / writer / embed）。自動嘗試主端點 1234 與備援埠 1235。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
    {
        "name": "local_llm_code",
        "description": (
            "呼叫地端程式碼模型（預設 mistralai/mistral-5-nano-preview）進行單檔實作、"
            "單元測試撰寫、Code Review 或離線程式碼分析，不將內容送往雲端。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "prompt": {
                    "type": "string",
                    "description": "要執行的程式碼任務或分析需求。",
                },
                "code_context": {
                    "type": "string",
                    "description": "選填：相關程式碼內容、介面定義或錯誤訊息。",
                },
                "system_prompt": {
                    "type": "string",
                    "description": "選填：覆寫預設工程師系統提示詞。",
                },
                "model": {
                    "type": "string",
                    "description": "選填：覆寫使用的地端模型 ID。",
                },
                "temperature": {
                    "type": "number",
                    "description": "選填：採樣溫度。省略時沿用 Bionic 模型預設參數。",
                },
                "max_tokens": {
                    "type": "integer",
                    "description": "選填：最大輸出 token 數（預設 4096）。",
                    "default": 4096,
                    "minimum": 64,
                    "maximum": 32768,
                },
                "include_reasoning": {
                    "type": "boolean",
                    "description": "選填：是否在回覆前附上模型的 reasoning_content（預設 false）。",
                    "default": False,
                },
            },
            "required": ["prompt"],
            "additionalProperties": False,
        },
    },
    {
        "name": "local_llm_write_zh",
        "description": (
            "呼叫地端高速繁體中文模型（預設 qwen/qwen4-35b-a3b）撰寫台灣繁體中文劇情、"
            "遊戲設定、情報日誌、任務資料或結構化 JSON 草稿。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "prompt": {
                    "type": "string",
                    "description": "文案或 JSON 內容的生成指令。",
                },
                "context": {
                    "type": "string",
                    "description": "選填：背景設定、格式範例或參考資料。",
                },
                "system_prompt": {
                    "type": "string",
                    "description": "選填：覆寫預設繁體中文系統提示詞。",
                },
                "json_mode": {
                    "type": "boolean",
                    "description": "選填：要求輸出純 JSON 並附帶 JSON 可解析性檢查（預設 false）。",
                    "default": False,
                },
                "model": {
                    "type": "string",
                    "description": "選填：覆寫使用的地端模型 ID。",
                },
                "temperature": {
                    "type": "number",
                    "description": "選填：採樣溫度。省略時沿用 Bionic 模型預設參數。",
                },
                "max_tokens": {
                    "type": "integer",
                    "description": "選填：最大輸出 token 數（預設 4096）。",
                    "default": 4096,
                    "minimum": 64,
                    "maximum": 32768,
                },
                "include_reasoning": {
                    "type": "boolean",
                    "description": "選填：是否在回覆前附上模型的 reasoning_content（預設 false）。",
                    "default": False,
                },
            },
            "required": ["prompt"],
            "additionalProperties": False,
        },
    },
    {
        "name": "local_llm_semantic_rank",
        "description": (
            "使用地端 Embedding 模型（預設 text-embedding-nomic-embed-text-v1.5）計算餘弦相似度，"
            "將候選文件片段依照與 query 的語意相關度排序，適合本機專案檢索。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "搜尋問題或語意查詢字串。",
                },
                "documents": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "待排序的文件或程式碼片段陣列（1～100 筆）。",
                    "minItems": 1,
                    "maxItems": 100,
                },
                "top_k": {
                    "type": "integer",
                    "description": "選填：回傳前幾名結果（預設 5）。",
                    "default": 5,
                    "minimum": 1,
                    "maximum": 100,
                },
                "model": {
                    "type": "string",
                    "description": "選填：覆寫使用的 Embedding 模型 ID。",
                },
            },
            "required": ["query", "documents"],
            "additionalProperties": False,
        },
    },
    {
        "name": "local_llm_embed",
        "description": (
            "使用地端 Embedding 模型（預設 text-embedding-nomic-embed-text-v1.5）"
            "產生文字向量或取得維度摘要。"
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "texts": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "要轉成向量的文字陣列（1～64 筆）。",
                    "minItems": 1,
                    "maxItems": 64,
                },
                "include_vectors": {
                    "type": "boolean",
                    "description": "選填：是否回傳完整浮點數向量；false 時僅回傳摘要與前 8 維預覽（預設 false）。",
                    "default": False,
                },
                "model": {
                    "type": "string",
                    "description": "選填：覆寫使用的 Embedding 模型 ID。",
                },
            },
            "required": ["texts"],
            "additionalProperties": False,
        },
    },
]

KNOWN_TOOL_NAMES = {tool["name"] for tool in TOOL_DEFINITIONS}


def _strip_code_fence(text: str) -> str:
    stripped = text.strip()
    if stripped.startswith("```") and stripped.endswith("```"):
        lines = stripped.splitlines()
        if len(lines) >= 3:
            return "\n".join(lines[1:-1]).strip()
    return stripped


def dispatch_tool(client: LMStudioClient, name: str, args: dict[str, Any]) -> str:
    if name == "local_llm_list_models":
        model_ids, base_url, elapsed = client.list_models()
        lines = [
            f"Active Endpoint: {base_url} ({elapsed:.2f}s)",
            f"Default Coder Model: {client.coder_model}",
            f"Default Writer Model: {client.writer_model}",
            f"Default Embed Model: {client.embed_model}",
            "",
            f"Available Models ({len(model_ids)}):",
        ]
        if model_ids:
            lines.extend(f"- {mid}" for mid in model_ids)
        else:
            lines.append("- (目前無可用模型，請先下載或載入模型)")
        return "\n".join(lines)

    if name == "local_llm_code":
        prompt = _require_str(args, "prompt")
        code_context = _optional_str(args, "code_context")
        system_prompt = _optional_str(args, "system_prompt") or DEFAULT_CODER_SYSTEM_PROMPT
        model = _optional_str(args, "model") or client.coder_model
        temperature = _optional_float(args, "temperature")
        max_tokens = _int_in_range(args, "max_tokens", 4096, 64, 32768)
        include_reasoning = _optional_bool(args, "include_reasoning", False)

        user_prompt = prompt
        if code_context:
            user_prompt = f"{prompt}\n\n```text\n{code_context}\n```"

        data, base_url, elapsed = client.chat_completion(
            model=model,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        return _format_chat_output(
            data,
            model=model,
            base_url=base_url,
            elapsed=elapsed,
            include_reasoning=include_reasoning,
        )

    if name == "local_llm_write_zh":
        prompt = _require_str(args, "prompt")
        context = _optional_str(args, "context")
        system_prompt = _optional_str(args, "system_prompt") or DEFAULT_WRITER_SYSTEM_PROMPT
        json_mode = _optional_bool(args, "json_mode", False)
        model = _optional_str(args, "model") or client.writer_model
        temperature = _optional_float(args, "temperature")
        max_tokens = _int_in_range(args, "max_tokens", 4096, 64, 32768)
        include_reasoning = _optional_bool(args, "include_reasoning", False)

        if json_mode:
            system_prompt = f"{system_prompt}\n{JSON_MODE_INSTRUCTION}"

        user_prompt = prompt
        if context:
            user_prompt = f"{prompt}\n\n【參考內容】\n{context}"

        data, base_url, elapsed = client.chat_completion(
            model=model,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )

        extra_footer: str | None = None
        if json_mode:
            choices = data.get("choices") or []
            raw_content = ""
            if isinstance(choices, list) and choices and isinstance(choices[0], dict):
                msg = choices[0].get("message")
                if isinstance(msg, dict) and isinstance(msg.get("content"), str):
                    raw_content = msg["content"]
            candidate = _strip_code_fence(raw_content)
            try:
                json.loads(candidate)
                extra_footer = "json_valid=true"
            except json.JSONDecodeError as exc:
                extra_footer = f"json_valid=false ({exc.msg} at line {exc.lineno})"

        return _format_chat_output(
            data,
            model=model,
            base_url=base_url,
            elapsed=elapsed,
            include_reasoning=include_reasoning,
            extra_footer=extra_footer,
        )

    if name == "local_llm_semantic_rank":
        query = _require_str(args, "query")
        documents = _string_list(args, "documents", 1, 100)
        top_k = _int_in_range(args, "top_k", 5, 1, 100)
        model = _optional_str(args, "model") or client.embed_model

        vectors, base_url, elapsed, _ = client.create_embeddings(
            model=model, texts=[query, *documents]
        )
        if len(vectors) != len(documents) + 1:
            raise RuntimeError(
                f"Embeddings 數量不符：預期 {len(documents) + 1} 筆，實際 {len(vectors)} 筆。"
            )
        query_vec = vectors[0]
        scored = [
            (idx, _cosine_similarity(query_vec, doc_vec), doc)
            for idx, (doc_vec, doc) in enumerate(zip(vectors[1:], documents))
        ]
        scored.sort(key=lambda item: item[1], reverse=True)
        limited = scored[: min(top_k, len(scored))]

        lines = [
            f"Query: {query}",
            f"Ranked Top {len(limited)} of {len(documents)} (model={model}, endpoint={base_url}, elapsed={elapsed:.2f}s):",
            "",
        ]
        for rank, (orig_idx, score, doc) in enumerate(limited, start=1):
            lines.append(f"{rank}. score={score:.4f} | index={orig_idx} | {doc}")
        return "\n".join(lines)

    if name == "local_llm_embed":
        texts = _string_list(args, "texts", 1, 64)
        include_vectors = _optional_bool(args, "include_vectors", False)
        model = _optional_str(args, "model") or client.embed_model

        vectors, base_url, elapsed, usage = client.create_embeddings(model=model, texts=texts)
        dimensions = len(vectors[0]) if vectors else 0
        summary: dict[str, Any] = {
            "model": model,
            "endpoint": base_url,
            "count": len(vectors),
            "dimensions": dimensions,
            "elapsed_seconds": round(elapsed, 3),
            "usage": usage,
        }
        if include_vectors:
            summary["vectors"] = vectors
        else:
            summary["previews"] = [
                {"index": idx, "dimensions": len(vec), "first_8": [round(v, 6) for v in vec[:8]]}
                for idx, vec in enumerate(vectors)
            ]
        return json.dumps(summary, ensure_ascii=False, indent=2)

    raise KeyError(name)


def _send_json(payload: dict[str, Any]) -> None:
    encoded = (json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n").encode(
        "utf-8"
    )
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def _send_error(msg_id: Any, code: int, message: str) -> None:
    _send_json(
        {
            "jsonrpc": "2.0",
            "id": msg_id,
            "error": {"code": code, "message": message},
        }
    )


def handle_message(client: LMStudioClient, msg: Any) -> None:
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
        msg_id = msg.get("id") if isinstance(msg, dict) else None
        _send_error(msg_id, -32600, "Invalid Request")
        return

    method = msg.get("method")
    has_id = "id" in msg
    msg_id = msg.get("id")

    if not isinstance(method, str):
        if has_id:
            _send_error(msg_id, -32600, "Invalid Request: missing method")
        return

    # Notifications have no "id" and must never receive a response.
    if not has_id:
        return

    params = msg.get("params")
    if params is None:
        params = {}
    elif not isinstance(params, dict):
        _send_error(msg_id, -32602, "Invalid params: expected object")
        return

    if method == "initialize":
        requested_version = params.get("protocolVersion")
        if isinstance(requested_version, str) and requested_version in SUPPORTED_PROTOCOL_VERSIONS:
            protocol_version = requested_version
        else:
            protocol_version = DEFAULT_PROTOCOL_VERSION
        _send_json(
            {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "protocolVersion": protocol_version,
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {
                        "name": SERVER_NAME,
                        "version": SERVER_VERSION,
                    },
                },
            }
        )
        return

    if method == "ping":
        _send_json({"jsonrpc": "2.0", "id": msg_id, "result": {}})
        return

    if method == "tools/list":
        _send_json({"jsonrpc": "2.0", "id": msg_id, "result": {"tools": TOOL_DEFINITIONS}})
        return

    if method == "tools/call":
        tool_name = params.get("name")
        if not isinstance(tool_name, str) or tool_name not in KNOWN_TOOL_NAMES:
            _send_error(msg_id, -32602, f"Unknown tool: {tool_name!r}")
            return
        arguments = params.get("arguments")
        if arguments is None:
            arguments = {}
        elif not isinstance(arguments, dict):
            _send_error(msg_id, -32602, "Invalid params: 'arguments' must be an object")
            return
        try:
            text_result = dispatch_tool(client, tool_name, arguments)
            _send_json(
                {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "result": {
                        "content": [{"type": "text", "text": text_result}],
                        "isError": False,
                    },
                }
            )
        except Exception as exc:  # noqa: BLE001
            log(f"Tool '{tool_name}' failed: {exc}")
            _send_json(
                {
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "result": {
                        "content": [{"type": "text", "text": f"Error: {exc}"}],
                        "isError": True,
                    },
                }
            )
        return

    _send_error(msg_id, -32601, f"Method not found: {method}")


def main() -> None:
    client = LMStudioClient()
    log(
        f"Started {SERVER_NAME} v{SERVER_VERSION} "
        f"(primary={client.primary_base_url}, fallbacks={client.fallback_ports})"
    )
    while True:
        raw_line = sys.stdin.buffer.readline()
        if not raw_line:
            break
        line = raw_line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            log(f"Parse error: {exc}")
            _send_error(None, -32700, f"Parse error: {exc}")
            continue
        handle_message(client, msg)


if __name__ == "__main__":
    main()
'@
$serverCode = $serverCode -replace "`r`n", "`n"
[System.IO.File]::WriteAllText($serverPath, $serverCode + "`n", $utf8NoBom)
Write-Host "已寫入: $serverPath" -ForegroundColor Green

Write-Host "`n=== 3. 合併寫入 Antigravity mcp_config.json（UTF-8 無 BOM） ===" -ForegroundColor Cyan
$configDir = Join-Path $env:USERPROFILE ".gemini\config"
if (-not (Test-Path $configDir)) {
    New-Item -ItemType Directory -Path $configDir -Force | Out-Null
}
$configPath = Join-Path $configDir "mcp_config.json"

if (Test-Path $configPath) {
    $backupPath = "$configPath.bak"
    Copy-Item -Path $configPath -Destination $backupPath -Force
    Write-Host "已備份原設定至: $backupPath" -ForegroundColor DarkGray
    $rawConfig = [System.IO.File]::ReadAllText($configPath, [System.Text.Encoding]::UTF8)
    $rawConfig = $rawConfig.TrimStart([char]0xFEFF)
    if ($rawConfig.Trim().Length -gt 0) {
        $configObj = $rawConfig | ConvertFrom-Json
    } else {
        $configObj = New-Object PSObject
    }
} else {
    $configObj = New-Object PSObject
}

$mcpServersProp = $configObj.PSObject.Properties["mcpServers"]
if (-not $mcpServersProp -or $null -eq $mcpServersProp.Value) {
    $configObj | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue (New-Object PSObject) -Force
}

$envObj = [PSCustomObject]@{
    PYTHONUTF8               = "1"
    LMSTUDIO_BASE_URL        = "http://127.0.0.1:1234/v1"
    LMSTUDIO_FALLBACK_PORTS  = "1235"
    LMSTUDIO_CODER_MODEL     = "mistralai/mistral-5-nano-preview"
    LMSTUDIO_WRITER_MODEL    = "qwen/qwen4-35b-a3b"
    LMSTUDIO_EMBED_MODEL     = "text-embedding-nomic-embed-text-v1.5"
    LMSTUDIO_TIMEOUT_SECONDS = "240"
}

$entry = [PSCustomObject]@{
    command        = $pythonExe
    args           = @($serverPath)
    env            = $envObj
    timeoutSeconds = 300
}

$configObj.mcpServers | Add-Member -NotePropertyName "local-lmstudio" -NotePropertyValue $entry -Force
$mergedJson = $configObj | ConvertTo-Json -Depth 20
[System.IO.File]::WriteAllText($configPath, $mergedJson + "`n", $utf8NoBom)
Write-Host "已更新設定檔: $configPath" -ForegroundColor Green

Write-Host "`n=== 4. 執行 stdio MCP 連線自我測試 ===" -ForegroundColor Cyan
function Send-McpLine {
    param(
        [System.Diagnostics.Process]$Process,
        [string]$JsonLine,
        [System.Text.Encoding]$Encoding
    )
    $bytes = $Encoding.GetBytes($JsonLine + "`n")
    $Process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
    $Process.StandardInput.BaseStream.Flush()
}

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $pythonExe
$psi.Arguments = "`"$serverPath`""
$psi.UseShellExecute = $false
$psi.RedirectStandardInput = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.StandardOutputEncoding = $utf8NoBom
$psi.StandardErrorEncoding = $utf8NoBom
$psi.CreateNoWindow = $true
$psi.EnvironmentVariables["PYTHONUTF8"] = "1"

$proc = New-Object System.Diagnostics.Process
$proc.StartInfo = $psi
[void]$proc.Start()

try {
    $initReq = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"ps1-selftest","version":"1.0.0"}}}'
    Send-McpLine -Process $proc -JsonLine $initReq -Encoding $utf8NoBom
    $initRespRaw = $proc.StandardOutput.ReadLine()
    if (-not $initRespRaw) {
        throw "MCP initialize 無回應。stderr: $($proc.StandardError.ReadToEnd())"
    }
    $initResp = $initRespRaw | ConvertFrom-Json
    Write-Host "initialize OK | server=$($initResp.result.serverInfo.name) v$($initResp.result.serverInfo.version) | protocol=$($initResp.result.protocolVersion)" -ForegroundColor Green

    Send-McpLine -Process $proc -JsonLine '{"jsonrpc":"2.0","method":"notifications/initialized"}' -Encoding $utf8NoBom

    Send-McpLine -Process $proc -JsonLine '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' -Encoding $utf8NoBom
    $listRespRaw = $proc.StandardOutput.ReadLine()
    $listResp = $listRespRaw | ConvertFrom-Json
    $toolNames = @($listResp.result.tools | ForEach-Object { $_.name })
    Write-Host "tools/list OK | 共 $($toolNames.Count) 個工具: $($toolNames -join ', ')" -ForegroundColor Green

    Send-McpLine -Process $proc -JsonLine '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"local_llm_list_models","arguments":{}}}' -Encoding $utf8NoBom
    $callRespRaw = $proc.StandardOutput.ReadLine()
    $callResp = $callRespRaw | ConvertFrom-Json
    $callText = $callResp.result.content[0].text
    if ($callResp.result.isError) {
        Write-Host "`n[提示] MCP 協定已正常運作，但目前連不上 LM Studio API（不影響安裝）：" -ForegroundColor Yellow
        Write-Host $callText -ForegroundColor Yellow
        Write-Host "請在需要呼叫地端模型時執行 lms server start --port 1234（或在 Bionic 開啟 Local Server）。" -ForegroundColor Yellow
    } else {
        Write-Host "`n[成功] 已成功連線至本機 LM Studio API：" -ForegroundColor Green
        Write-Host $callText
    }
} finally {
    try {
        $proc.StandardInput.Close()
    } catch {
    }
    if (-not $proc.WaitForExit(3000)) {
        $proc.Kill()
    }
    $proc.Dispose()
}

Write-Host "`n完成！請重啟桌面版 Antigravity App，並確認 Layout 為 Software Engineering，在 Plugins > Installed > MCP Servers 查看 local-lmstudio。" -ForegroundColor Cyan
