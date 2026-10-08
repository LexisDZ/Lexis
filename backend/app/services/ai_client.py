"""Multi-provider AI client: mock, OpenAI-compatible, Anthropic, Ollama.

Configure via environment variables:
    LEXIS_AI_PROVIDER  — mock | openai | anthropic | ollama       (default: mock)
    LEXIS_AI_BASE_URL  — base URL for the provider's chat endpoint
    LEXIS_AI_API_KEY   — API key / bearer token
    LEXIS_AI_MODEL     — model ID string

The client exposes a single async method: chat(messages, **kwargs) -> str.
Messages use the OpenAI shape: [{"role": "user", "content": "..."}, ...]
Each provider reformats as needed internally.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Literal

ProviderName = Literal["mock", "openai", "anthropic", "ollama"]


@dataclass
class AiClient:
    provider: ProviderName = "mock"
    base_url: str = "http://127.0.0.1:11434/v1"
    api_key: str = ""
    model: str = ""

    _mock_state: list[dict[str, str]] = field(default_factory=list, repr=False)

    @classmethod
    def from_env(cls) -> AiClient:
        return cls(
            provider=os.getenv("LEXIS_AI_PROVIDER", "mock"),  # type: ignore[arg-type]
            base_url=os.getenv("LEXIS_AI_BASE_URL", "http://127.0.0.1:11434/v1"),
            api_key=os.getenv("LEXIS_AI_API_KEY", ""),
            model=os.getenv("LEXIS_AI_MODEL", ""),
        )

    def chat(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        if self.provider == "mock":
            return self._mock_chat(messages, **kwargs)
        raise NotImplementedError(
            f"Provider '{self.provider}' requires httpx or aiohttp. "
            "Install with: uv run --project backend pip install httpx"
        )

    # ------------------------------------------------------------------
    # mock provider — returns the last user message as structured JSON
    # ------------------------------------------------------------------
    def _mock_chat(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        self._mock_state.extend(messages)
        last_user = ""
        for msg in reversed(messages):
            if msg.get("role") == "user":
                last_user = msg["content"]  # type: ignore[assignment]
                break
        return last_user


# ------------------------------------------------------------------
# Async variant — requires httpx
# ------------------------------------------------------------------
class AsyncAiClient:
    """Async multi-provider client. Falls back to sync mock if httpx is unavailable."""

    def __init__(self) -> None:
        self._sync = AiClient.from_env()
        self._http = self._build_http()

    def _build_http(self):
        try:
            import httpx

            return httpx.AsyncClient(timeout=60.0)
        except ImportError:
            return None

    @property
    def provider(self) -> ProviderName:
        return self._sync.provider

    @property
    def model(self) -> str:
        return self._sync.model

    async def close(self) -> None:
        if self._http:
            await self._http.aclose()

    async def chat(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        provider = self._sync.provider
        if provider == "mock" or self._http is None:
            return self._sync.chat(messages, **kwargs)

        if provider == "openai":
            return await self._chat_openai(messages, **kwargs)
        if provider == "anthropic":
            return await self._chat_anthropic(messages, **kwargs)
        if provider == "ollama":
            return await self._chat_ollama(messages, **kwargs)
        return self._sync.chat(messages, **kwargs)

    # ------------------------------------------------------------------
    # OpenAI-compatible (also used as fallback for ollama if /v1/chat)
    # ------------------------------------------------------------------
    async def _chat_openai(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        url = f"{self._sync.base_url.rstrip('/')}/chat/completions"
        model = self._sync.model or kwargs.pop("model", "gpt-4o-mini")
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": kwargs.pop("temperature", 0.3),
            "max_tokens": kwargs.pop("max_tokens", 2048),
        }
        payload.update(kwargs)
        return await self._post_json(url, payload)

    # ------------------------------------------------------------------
    # Anthropic Messages API
    # ------------------------------------------------------------------
    async def _chat_anthropic(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        base = self._sync.base_url.rstrip("/") or "https://api.anthropic.com"
        url = f"{base}/v1/messages"
        model = self._sync.model or "claude-opus-4-7"

        system_blocks: list[dict] = []
        user_messages: list[dict] = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "system":
                system_blocks.append({"type": "text", "text": content})
            else:
                user_messages.append({"role": role, "content": content})

        payload: dict[str, Any] = {
            "model": model,
            "max_tokens": kwargs.pop("max_tokens", 4096),
            "messages": user_messages,
        }
        if system_blocks:
            payload["system"] = system_blocks
        payload.update(kwargs)

        headers = {
            "x-api-key": self._sync.api_key,
            "anthropic-version": "2023-06-01",
        }
        return await self._post_json(url, payload, extra_headers=headers)

    # ------------------------------------------------------------------
    # Ollama (Ollama has its own /api/chat endpoint, different from /v1/chat)
    # ------------------------------------------------------------------
    async def _chat_ollama(self, messages: list[dict[str, str]], **kwargs: Any) -> str:
        base = self._sync.base_url.rstrip("/")
        if base.endswith("/v1"):
            base = base[: -len("/v1")]
        url = f"{base}/api/chat"
        model = self._sync.model or "llama3.2"
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "stream": False,
        }
        payload.update(kwargs)
        return await self._post_json(url, payload)

    # ------------------------------------------------------------------
    # HTTP helper
    # ------------------------------------------------------------------
    async def _post_json(
        self,
        url: str,
        payload: dict[str, Any],
        extra_headers: dict[str, str] | None = None,
    ) -> str:
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if self._sync.api_key and extra_headers is None:
            headers["Authorization"] = f"Bearer {self._sync.api_key}"
        if extra_headers:
            headers.update(extra_headers)

        assert self._http is not None
        resp = await self._http.post(url, json=payload, headers=headers)
        if resp.status_code >= 400:
            body = (await resp.aread()).decode(errors="replace")[:800]
            raise RuntimeError(
                f"AI provider {self._sync.provider} returned {resp.status_code}: {body}"
            )

        data = resp.json()

        # Normalize response to text
        if self.provider == "anthropic":
            blocks = data.get("content", [])
            parts = [b.get("text", "") for b in blocks if b.get("type") == "text"]
            return "\n".join(parts)
        if self.provider == "ollama":
            return data.get("message", {}).get("content", "")

        # OpenAI-compatible
        choices = data.get("choices", [])
        if choices:
            return choices[0].get("message", {}).get("content", "")
        return ""


# Global singleton (lazily initialized)
_client: AsyncAiClient | None = None


def get_ai_client() -> AsyncAiClient:
    global _client
    if _client is None:
        _client = AsyncAiClient()
    return _client
