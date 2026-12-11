import json
from typing import Optional

from utils.config import Config
from utils.logger import setup_logger
from orchestrator.prompts import SYSTEM_PROMPT, USER_PROMPT_TEMPLATE

logger = setup_logger(__name__)

# Shown to users when the EC2 instance running FreeLLMAPI is stopped.
OFFLINE_MESSAGE = "AI server is offline. Start it in AWS, wait about a minute, then try again."

# A stopped instance drops packets, so fail fast instead of hanging.
CONNECT_TIMEOUT_SECONDS = 5.0


def get_llm_client(read_timeout: float = 120.0):
    """
    The one place TrustWise builds an LLM client: an OpenAI-compatible client
    pointed at FreeLLMAPI (FREELLMAPI_BASE_URL + FREELLMAPI_API_KEY).
    Server-side only; the key never reaches the browser.
    """
    try:
        import httpx
        import openai
    except ImportError:
        logger.error("openai package not installed. Run: pip install openai")
        raise ImportError("openai package required for FreeLLMAPI. Install with: pip install openai")

    config_error = Config.freellmapi_config_error()
    if config_error:
        raise RuntimeError(config_error)

    return openai.OpenAI(
        api_key=Config.FREELLMAPI_API_KEY,
        base_url=Config.FREELLMAPI_BASE_URL,
        timeout=httpx.Timeout(read_timeout, connect=CONNECT_TIMEOUT_SECONDS),
        max_retries=1,
    )


def is_offline_error(exc: BaseException) -> bool:
    """True when the AI server could not be reached at all (stopped, DNS, refused)."""
    try:
        import httpx
        import openai
    except ImportError:
        return False
    seen = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout)):
            return True
        if isinstance(exc, openai.APIConnectionError) and not isinstance(exc, openai.APITimeoutError):
            return True
        exc = exc.__cause__ or exc.__context__
    return False


def _truncate(text: str, max_len: int) -> str:
    text = text.strip()
    if len(text) <= max_len:
        return text
    return text[: max_len - 3].rstrip() + "..."


def build_mock_plan(user_query: str) -> dict:
    """
    Build a minimal valid plan when no LLM is available (no API key, FreeLLMAPI down, etc.).
    Incorporates the user query into goal and task prompts so runs are distinguishable.
    """
    q = (user_query or "").strip() or "General research query"
    goal = _truncate(q, 280)
    snippet = _truncate(q, 800)
    words = [
        w.lower().strip(".,;:!?")
        for w in q.replace("/", " ").split()
        if len(w.strip(".,;:!?")) > 2
    ]
    seen = []
    for w in words:
        if w not in seen:
            seen.append(w)
        if len(seen) >= 4:
            break
    domains = seen[:4] if seen else ["general_research"]

    return {
        "goal": goal,
        "domains": domains,
        "time_range": "latest",
        "sources": ["web", "research_papers"],
        "plan_source": "mock",
        "tasks": [
            {
                "task_id": "task_web_1",
                "source_type": "web",
                "agent": "web_agent",
                "prompt": (
                    "Find recent web sources, news, and documentation related to: " + snippet
                ),
            },
            {
                "task_id": "task_paper_1",
                "source_type": "research_papers",
                "agent": "research_agent",
                "prompt": (
                    "Search academic papers and preprints related to: " + snippet
                ),
            },
        ],
    }


def mock_plan_json(user_query: str) -> str:
    """JSON string for mock plan (UTF-8 safe)."""
    return json.dumps(build_mock_plan(user_query), ensure_ascii=False)


def _maybe_mock_or_raise(user_query: str, reason: str) -> str:
    """Return mock plan only when explicitly allowed; otherwise raise."""
    if Config.ALLOW_MOCK_FALLBACK:
        logger.warning("%s Using mock plan because ALLOW_MOCK_FALLBACK=true.", reason)
        return mock_plan_json(user_query)
    raise RuntimeError(f"{reason} Set ALLOW_MOCK_FALLBACK=true to enable synthetic fallback.")


def call_llm(user_query: str) -> str:
    """
    Generate a structured execution plan with FreeLLMAPI, an OpenAI-compatible
    gateway (requires FREELLMAPI_API_KEY and a reachable FREELLMAPI_BASE_URL).

    Falls back to a mock plan only when ALLOW_MOCK_FALLBACK=true.
    """
    config_error = Config.freellmapi_config_error()
    if config_error:
        return _maybe_mock_or_raise(user_query, config_error)

    user_prompt = USER_PROMPT_TEMPLATE.format(query=user_query)

    try:
        return _call_freellmapi(user_prompt)
    except Exception as e:
        if is_offline_error(e):
            return _maybe_mock_or_raise(user_query, f"FreeLLMAPI unreachable. {OFFLINE_MESSAGE}")
        error_str = str(e).lower()
        if "401" in error_str or "403" in error_str or "authentication" in error_str:
            return _maybe_mock_or_raise(user_query, "FreeLLMAPI authentication failed.")
        if "429" in error_str or "rate" in error_str:
            return _maybe_mock_or_raise(user_query, f"FreeLLMAPI rate limit hit ({e}).")
        if "timeout" in error_str or "timed out" in error_str:
            return _maybe_mock_or_raise(user_query, f"FreeLLMAPI request timed out ({e}).")
        if "connect" in error_str:
            return _maybe_mock_or_raise(user_query, f"FreeLLMAPI unreachable ({e}).")
        logger.error("LLM call failed: %s", e)
        raise


def freellmapi_reachable(timeout: float = 2.0) -> bool:
    """True when FreeLLMAPI answers GET /models with the configured key."""
    if not Config.freellmapi_configured():
        return False
    try:
        import requests

        resp = requests.get(
            f"{Config.FREELLMAPI_BASE_URL}/models",
            headers={"Authorization": f"Bearer {Config.FREELLMAPI_API_KEY}"},
            timeout=timeout,
        )
        return resp.status_code == 200
    except Exception:
        return False


def _call_freellmapi(user_prompt: str, model_override: Optional[str] = None) -> str:
    """Call FreeLLMAPI via OpenAI-compatible /v1/chat/completions endpoint."""
    client = get_llm_client(read_timeout=120.0)
    import openai

    model_name = model_override or Config.get_freellmapi_model()
    base_url = Config.FREELLMAPI_BASE_URL
    logger.info("Calling FreeLLMAPI model %s at %s...", model_name, base_url)

    try:
        response = client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=Config.LLM_TEMPERATURE,
            max_tokens=Config.LLM_MAX_TOKENS,
            response_format={"type": "json_object"},
        )
    except openai.AuthenticationError:
        logger.error("FreeLLMAPI authentication failed (invalid API key)")
        raise
    except openai.RateLimitError:
        logger.error("FreeLLMAPI rate limit exceeded")
        raise
    except openai.APITimeoutError:
        logger.error("FreeLLMAPI request timed out")
        raise
    except openai.APIConnectionError:
        logger.error("Failed to connect to FreeLLMAPI at %s", base_url)
        raise

    if hasattr(response, "model") and response.model:
        Config.set_active_model(response.model)

    content = response.choices[0].message.content or ""
    if not content:
        raise ValueError("FreeLLMAPI returned empty response")

    logger.info("FreeLLMAPI response received using model: %s", getattr(response, "model", model_name))
    return content
