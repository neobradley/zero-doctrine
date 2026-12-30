#!/usr/bin/env python3
"""Automated unit & subprocess integration tests for local-lmstudio-mcp."""

from __future__ import annotations

import http.server
import json
import os
import re
import socket
import subprocess
import sys
import threading
import unittest
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
SERVER_PATH = BASE_DIR / "server.py"
INSTALLER_PATH = BASE_DIR / "install_windows.ps1"

EXPECTED_TOOLS = {
    "local_llm_list_models",
    "local_llm_code",
    "local_llm_write_zh",
    "local_llm_semantic_rank",
    "local_llm_embed",
}


def find_unused_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class MockLMStudioServer:
    """Thread-backed mock OpenAI-compatible LM Studio server."""

    def __init__(self, *, force_404_chat: bool = False) -> None:
        self.requests: list[tuple[str, str, dict[str, Any] | None]] = []
        self.force_404_chat = force_404_chat
        parent = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                pass

            def _send_json(self, code: int, payload: dict[str, Any]) -> None:
                raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self) -> None:  # noqa: N802
                parent.requests.append(("GET", self.path, None))
                if self.path == "/v1/models":
                    self._send_json(
                        200,
                        {
                            "object": "list",
                            "data": [
                                {"id": "mistralai/mistral-5-nano-preview"},
                                {"id": "qwen/qwen4-35b-a3b"},
                                {"id": "text-embedding-nomic-embed-text-v1.5"},
                            ],
                        },
                    )
                    return
                self._send_json(404, {"error": {"message": "Not found"}})

            def do_POST(self) -> None:  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                raw_body = self.rfile.read(length).decode("utf-8")
                body = json.loads(raw_body) if raw_body else {}
                parent.requests.append(("POST", self.path, body))

                if self.path == "/v1/chat/completions":
                    if parent.force_404_chat:
                        self._send_json(404, {"error": {"message": "Model not loaded"}})
                        return
                    user_text = body["messages"][-1]["content"]
                    if "JSON_FIXTURE" in user_text:
                        content = '{"mission_id":"m4_1","title":"海峽封鎖突破"}'
                    elif "繁體中文" in body["messages"][0]["content"]:
                        content = f"收到繁中任務：{user_text.splitlines()[0]}"
                    else:
                        content = "function clamp(v: number, min: number, max: number): number { return Math.min(Math.max(v, min), max); }"
                    self._send_json(
                        200,
                        {
                            "id": "chatcmpl-test",
                            "choices": [
                                {
                                    "index": 0,
                                    "finish_reason": "stop",
                                    "message": {
                                        "role": "assistant",
                                        "reasoning_content": "先確認邊界條件，再回傳結果。",
                                        "content": content,
                                    },
                                }
                            ],
                            "usage": {
                                "prompt_tokens": 42,
                                "completion_tokens": 128,
                                "total_tokens": 170,
                            },
                        },
                    )
                    return

                if self.path == "/v1/embeddings":
                    texts = body.get("input", [])
                    vec_map = {
                        "query_gpu": [1.0, 0.0, 0.0, 0.0],
                        "doc_unrelated": [0.0, 1.0, 0.0, 0.0],
                        "doc_best": [0.98, 0.1, 0.0, 0.0],
                        "doc_partial": [0.6, 0.8, 0.0, 0.0],
                        "doc_opposite": [-1.0, 0.0, 0.0, 0.0],
                    }
                    items = []
                    # Emit reversed order to verify index-based re-sorting in server.py.
                    for idx in range(len(texts) - 1, -1, -1):
                        text = texts[idx]
                        vec = vec_map.get(text, [float(idx + 1), 0.25, 0.5, 0.75])
                        items.append({"object": "embedding", "index": idx, "embedding": vec})
                    self._send_json(
                        200,
                        {
                            "object": "list",
                            "data": items,
                            "usage": {"prompt_tokens": len(texts) * 4, "total_tokens": len(texts) * 4},
                        },
                    )
                    return

                self._send_json(404, {"error": {"message": "Unknown endpoint"}})

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = int(self.server.server_address[1])
        self.base_url = f"http://127.0.0.1:{self.port}/v1"
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    def __enter__(self) -> "MockLMStudioServer":
        self.thread.start()
        return self

    def __exit__(self, *args: Any) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)


class StdioMCPClient:
    """Minimal binary stdio MCP client verifying LF-only pure JSON-RPC output."""

    def __init__(self, env_overrides: dict[str, str]) -> None:
        env = os.environ.copy()
        env["PYTHONUTF8"] = "1"
        env.update(env_overrides)
        self.proc = subprocess.Popen(
            [sys.executable, str(SERVER_PATH)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=env,
        )

    def send_raw(self, raw_line: bytes) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write(raw_line)
        self.proc.stdin.flush()

    def send(self, payload: dict[str, Any]) -> None:
        raw = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
        self.send_raw(raw)

    def read_response(self) -> tuple[dict[str, Any], bytes]:
        assert self.proc.stdout is not None
        raw = self.proc.stdout.readline()
        if not raw:
            stderr = self.proc.stderr.read().decode("utf-8", errors="replace") if self.proc.stderr else ""
            raise AssertionError(f"Unexpected EOF from server. stderr={stderr}")
        if b"\r\n" in raw:
            raise AssertionError(f"Found CRLF in stdout frame: {raw!r}")
        return json.loads(raw.decode("utf-8")), raw

    def close(self) -> str:
        if self.proc.stdin:
            self.proc.stdin.close()
        stderr = self.proc.stderr.read().decode("utf-8", errors="replace") if self.proc.stderr else ""
        self.proc.wait(timeout=3)
        if self.proc.stdout:
            self.proc.stdout.close()
        if self.proc.stderr:
            self.proc.stderr.close()
        return stderr


class TestLocalLMStudioMCP(unittest.TestCase):
    def test_protocol_handshake_and_errors(self) -> None:
        closed_port = find_unused_port()
        client = StdioMCPClient(
            {
                "LMSTUDIO_BASE_URL": f"http://127.0.0.1:{closed_port}/v1",
                "LMSTUDIO_FALLBACK_PORTS": "",
            }
        )
        try:
            # initialize with 2025-06-18
            client.send(
                {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "initialize",
                    "params": {"protocolVersion": "2025-06-18", "capabilities": {}},
                }
            )
            resp, _ = client.read_response()
            self.assertEqual(resp["id"], 1)
            self.assertEqual(resp["result"]["protocolVersion"], "2025-06-18")
            self.assertEqual(resp["result"]["serverInfo"]["name"], "local-lmstudio")

            # notifications/initialized must produce NO reply; verify next response is id=2.
            client.send({"jsonrpc": "2.0", "method": "notifications/initialized"})

            # initialize again with 2025-11-25
            client.send(
                {
                    "jsonrpc": "2.0",
                    "id": 2,
                    "method": "initialize",
                    "params": {"protocolVersion": "2025-11-25", "capabilities": {}},
                }
            )
            resp2, _ = client.read_response()
            self.assertEqual(resp2["id"], 2)
            self.assertEqual(resp2["result"]["protocolVersion"], "2025-11-25")

            # ping
            client.send({"jsonrpc": "2.0", "id": 3, "method": "ping"})
            resp3, _ = client.read_response()
            self.assertEqual(resp3, {"jsonrpc": "2.0", "id": 3, "result": {}})

            # tools/list
            client.send({"jsonrpc": "2.0", "id": 4, "method": "tools/list", "params": {}})
            resp4, _ = client.read_response()
            tools = resp4["result"]["tools"]
            self.assertEqual({t["name"] for t in tools}, EXPECTED_TOOLS)
            for tool in tools:
                self.assertIn("inputSchema", tool)
                self.assertEqual(tool["inputSchema"]["type"], "object")

            # unknown method -> -32601
            client.send({"jsonrpc": "2.0", "id": 5, "method": "foo/bar", "params": {}})
            resp5, _ = client.read_response()
            self.assertEqual(resp5["error"]["code"], -32601)

            # unknown tool -> -32602
            client.send(
                {
                    "jsonrpc": "2.0",
                    "id": 6,
                    "method": "tools/call",
                    "params": {"name": "nonexistent_tool", "arguments": {}},
                }
            )
            resp6, _ = client.read_response()
            self.assertEqual(resp6["error"]["code"], -32602)

            # malformed JSON -> -32700
            client.send_raw(b"{not valid json}\n")
            resp7, _ = client.read_response()
            self.assertEqual(resp7["error"]["code"], -32700)
            self.assertIsNone(resp7["id"])
        finally:
            stderr = client.close()
        self.assertIn("local-lmstudio", stderr)

    def test_all_five_tools_against_mock_lmstudio(self) -> None:
        with MockLMStudioServer() as mock:
            client = StdioMCPClient(
                {
                    "LMSTUDIO_BASE_URL": mock.base_url,
                    "LMSTUDIO_FALLBACK_PORTS": "",
                }
            )
            try:
                # 1. local_llm_list_models
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 10,
                        "method": "tools/call",
                        "params": {"name": "local_llm_list_models", "arguments": {}},
                    }
                )
                r1, _ = client.read_response()
                self.assertFalse(r1["result"]["isError"])
                t1 = r1["result"]["content"][0]["text"]
                self.assertIn(mock.base_url, t1)
                self.assertIn("mistralai/mistral-5-nano-preview", t1)
                self.assertIn("qwen/qwen4-35b-a3b", t1)
                self.assertIn("text-embedding-nomic-embed-text-v1.5", t1)

                # 2a. local_llm_code (temperature omitted, include_reasoning=False)
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 11,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_code",
                            "arguments": {
                                "prompt": "請實作 clamp 函式",
                                "code_context": "export type Num = number;",
                            },
                        },
                    }
                )
                r2a, _ = client.read_response()
                self.assertFalse(r2a["result"]["isError"])
                t2a = r2a["result"]["content"][0]["text"]
                self.assertIn("function clamp", t2a)
                self.assertNotIn("<reasoning>", t2a)
                self.assertIn("prompt_tok=42", t2a)
                self.assertIn("completion_tok=128", t2a)
                self.assertIn("tok/s", t2a)
                last_code_req = mock.requests[-1][2]
                assert last_code_req is not None
                self.assertNotIn("temperature", last_code_req)
                self.assertIn("export type Num = number;", last_code_req["messages"][-1]["content"])

                # 2b. local_llm_code (include_reasoning=True, explicit temperature)
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 12,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_code",
                            "arguments": {
                                "prompt": "再確認邊界值",
                                "temperature": 0.2,
                                "include_reasoning": True,
                            },
                        },
                    }
                )
                r2b, _ = client.read_response()
                self.assertFalse(r2b["result"]["isError"])
                t2b = r2b["result"]["content"][0]["text"]
                self.assertIn("<reasoning>", t2b)
                self.assertIn("先確認邊界條件", t2b)
                self.assertEqual(mock.requests[-1][2]["temperature"], 0.2)

                # 3a. local_llm_write_zh UTF-8 round-trip
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 13,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_write_zh",
                            "arguments": {"prompt": "撰寫特勤隊簡介：台灣海峽夜航"},
                        },
                    }
                )
                r3a, _ = client.read_response()
                self.assertFalse(r3a["result"]["isError"])
                t3a = r3a["result"]["content"][0]["text"]
                self.assertIn("收到繁中任務：撰寫特勤隊簡介：台灣海峽夜航", t3a)

                # 3b. local_llm_write_zh json_mode=True
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 14,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_write_zh",
                            "arguments": {"prompt": "JSON_FIXTURE", "json_mode": True},
                        },
                    }
                )
                r3b, _ = client.read_response()
                self.assertFalse(r3b["result"]["isError"])
                t3b = r3b["result"]["content"][0]["text"]
                self.assertIn('"mission_id":"m4_1"', t3b)
                self.assertIn("json_valid=true", t3b)

                # 4. local_llm_semantic_rank
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 15,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_semantic_rank",
                            "arguments": {
                                "query": "query_gpu",
                                "documents": [
                                    "doc_unrelated",
                                    "doc_opposite",
                                    "doc_best",
                                    "doc_partial",
                                ],
                                "top_k": 2,
                            },
                        },
                    }
                )
                r4, _ = client.read_response()
                self.assertFalse(r4["result"]["isError"])
                t4 = r4["result"]["content"][0]["text"]
                self.assertIn("1. score=", t4)
                self.assertIn("index=2 | doc_best", t4)
                self.assertIn("index=3 | doc_partial", t4)
                self.assertNotIn("doc_opposite", t4)
                self.assertLess(t4.index("doc_best"), t4.index("doc_partial"))

                # 5a. local_llm_embed summary mode
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 16,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_embed",
                            "arguments": {"texts": ["doc_best", "doc_partial"]},
                        },
                    }
                )
                r5a, _ = client.read_response()
                self.assertFalse(r5a["result"]["isError"])
                embed_summary = json.loads(r5a["result"]["content"][0]["text"])
                self.assertEqual(embed_summary["count"], 2)
                self.assertEqual(embed_summary["dimensions"], 4)
                self.assertIn("previews", embed_summary)
                self.assertNotIn("vectors", embed_summary)

                # 5b. local_llm_embed include_vectors=True
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 17,
                        "method": "tools/call",
                        "params": {
                            "name": "local_llm_embed",
                            "arguments": {"texts": ["doc_best"], "include_vectors": True},
                        },
                    }
                )
                r5b, _ = client.read_response()
                self.assertFalse(r5b["result"]["isError"])
                embed_full = json.loads(r5b["result"]["content"][0]["text"])
                self.assertEqual(embed_full["vectors"], [[0.98, 0.1, 0.0, 0.0]])
            finally:
                client.close()

    def test_auto_port_fallback(self) -> None:
        closed_port = find_unused_port()
        with MockLMStudioServer() as fallback_mock:
            client = StdioMCPClient(
                {
                    "LMSTUDIO_BASE_URL": f"http://127.0.0.1:{closed_port}/v1",
                    "LMSTUDIO_FALLBACK_PORTS": str(fallback_mock.port),
                }
            )
            try:
                client.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 20,
                        "method": "tools/call",
                        "params": {"name": "local_llm_list_models", "arguments": {}},
                    }
                )
                resp, _ = client.read_response()
                self.assertFalse(resp["result"]["isError"])
                self.assertIn(fallback_mock.base_url, resp["result"]["content"][0]["text"])
            finally:
                client.close()

    def test_error_resilience_offline_and_http_404(self) -> None:
        closed_a = find_unused_port()
        closed_b = find_unused_port()
        offline_client = StdioMCPClient(
            {
                "LMSTUDIO_BASE_URL": f"http://127.0.0.1:{closed_a}/v1",
                "LMSTUDIO_FALLBACK_PORTS": str(closed_b),
            }
        )
        try:
            offline_client.send(
                {
                    "jsonrpc": "2.0",
                    "id": 30,
                    "method": "tools/call",
                    "params": {"name": "local_llm_list_models", "arguments": {}},
                }
            )
            resp, _ = offline_client.read_response()
            self.assertTrue(resp["result"]["isError"])
            self.assertIn("lms server start", resp["result"]["content"][0]["text"])

            # Process must remain alive after tool error.
            offline_client.send({"jsonrpc": "2.0", "id": 31, "method": "ping"})
            ping_resp, _ = offline_client.read_response()
            self.assertEqual(ping_resp["result"], {})
        finally:
            offline_client.close()

        with MockLMStudioServer(force_404_chat=True) as mock_404:
            client_404 = StdioMCPClient(
                {
                    "LMSTUDIO_BASE_URL": mock_404.base_url,
                    "LMSTUDIO_FALLBACK_PORTS": "",
                }
            )
            try:
                client_404.send(
                    {
                        "jsonrpc": "2.0",
                        "id": 32,
                        "method": "tools/call",
                        "params": {"name": "local_llm_code", "arguments": {"prompt": "hi"}},
                    }
                )
                resp_404, _ = client_404.read_response()
                self.assertTrue(resp_404["result"]["isError"])
                err_text = resp_404["result"]["content"][0]["text"]
                self.assertIn("HTTP 404", err_text)
                self.assertIn("lms load", err_text)
            finally:
                client_404.close()

    def test_installer_consistency_and_ps51_compatibility(self) -> None:
        server_text = SERVER_PATH.read_text(encoding="utf-8")
        ps1_text = INSTALLER_PATH.read_text(encoding="utf-8")

        match = re.search(r"\$serverCode\s*=\s*@'\r?\n(.*?)\r?\n'@", ps1_text, re.DOTALL)
        self.assertIsNotNone(match, "Could not find embedded @' ... '@ serverCode block")
        assert match is not None
        embedded = match.group(1) + "\n"
        self.assertEqual(embedded, server_text)

        # Ensure PS 5.1 UTF-8 no-BOM write and avoid PS7/Core-only APIs.
        self.assertIn("UTF8Encoding($false)", ps1_text)
        self.assertNotIn("Out-File -Encoding utf8", ps1_text)
        self.assertNotIn("StandardInputEncoding", ps1_text)
        self.assertNotIn("??", ps1_text)


if __name__ == "__main__":
    unittest.main()
