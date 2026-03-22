"""
AI API connectivity test script.
Run: python test_ai.py
Reads API config from app/.env automatically.
"""

import asyncio
import os
import sys

# Load .env from app/.env
def load_env(path: str):
    if not os.path.exists(path):
        print(f"[WARN] .env not found at {path}")
        return
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            os.environ.setdefault(key.strip(), value.strip())

load_env(os.path.join(os.path.dirname(__file__), "app", ".env"))

API_KEY     = os.environ.get("APP_AI_KEY", "")
BASE_URL    = os.environ.get("APP_AI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
CHAT_MODEL  = os.environ.get("APP_AI_MODEL", "gpt-4.1")
CODE_MODEL  = os.environ.get("APP_AI_CODE_MODEL", "") or CHAT_MODEL

if not API_KEY:
    print("[ERROR] APP_AI_KEY is not set in app/.env")
    sys.exit(1)

print(f"  base_url   : {BASE_URL}")
print(f"  chat model : {CHAT_MODEL}")
print(f"  code model : {CODE_MODEL}")
print()

try:
    from openai import AsyncOpenAI
except ImportError:
    print("[ERROR] openai package not installed. Run: pip install openai")
    sys.exit(1)

client = AsyncOpenAI(api_key=API_KEY, base_url=BASE_URL)

SEPARATOR = "-" * 60


async def test_chat(model: str, prompt: str) -> bool:
    print(f"[TEST] chat/completions  model={model}")
    try:
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=50,
        )
        text = resp.choices[0].message.content or ""
        print(f"  OK  → {text[:120]!r}")
        return True
    except Exception as e:
        print(f"  FAIL → {e}")
        return False


async def test_chat_stream(model: str, prompt: str) -> bool:
    print(f"[TEST] chat/completions stream  model={model}")
    try:
        stream = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=50,
            stream=True,
        )
        chunks = []
        async for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                chunks.append(delta)
        text = "".join(chunks)
        print(f"  OK  → {text[:120]!r}")
        return True
    except Exception as e:
        print(f"  FAIL → {e}")
        return False


async def test_completions(model: str, prompt: str) -> bool:
    print(f"[TEST] completions  model={model}")
    try:
        resp = await client.completions.create(
            model=model,
            prompt=prompt,
            max_tokens=50,
        )
        text = resp.choices[0].text or ""
        print(f"  OK  → {text[:120]!r}")
        return True
    except Exception as e:
        print(f"  FAIL → {e}")
        return False


async def test_completions_stream(model: str, prompt: str) -> bool:
    print(f"[TEST] completions stream  model={model}")
    try:
        stream = await client.completions.create(
            model=model,
            prompt=prompt,
            max_tokens=50,
            stream=True,
        )
        chunks = []
        async for chunk in stream:
            text = chunk.choices[0].text
            if text:
                chunks.append(text)
        print(f"  OK  → {''.join(chunks)[:120]!r}")
        return True
    except Exception as e:
        print(f"  FAIL → {e}")
        return False


async def main():
    results = {}

    # 1. Test chat model via /v1/chat/completions
    print(SEPARATOR)
    print(f"Section 1: Chat model ({CHAT_MODEL})")
    print(SEPARATOR)
    results["chat_nonstream"] = await test_chat(CHAT_MODEL, "Say hello in one sentence.")
    results["chat_stream"]    = await test_chat_stream(CHAT_MODEL, "Count from 1 to 5.")

    # 2. Test code model via /v1/chat/completions first
    print()
    print(SEPARATOR)
    print(f"Section 2: Code model via CHAT endpoint ({CODE_MODEL})")
    print(SEPARATOR)
    results["code_chat_nonstream"] = await test_chat(CODE_MODEL, "Write: hello world in HTML.")
    results["code_chat_stream"]    = await test_chat_stream(CODE_MODEL, "Write: hello world in HTML.")

    # 3. Test code model via /v1/completions
    print()
    print(SEPARATOR)
    print(f"Section 3: Code model via COMPLETIONS endpoint ({CODE_MODEL})")
    print(SEPARATOR)
    results["code_comp_nonstream"] = await test_completions(CODE_MODEL, "Write a hello world HTML page:\n\n")
    results["code_comp_stream"]    = await test_completions_stream(CODE_MODEL, "Write a hello world HTML page:\n\n")

    # Summary
    print()
    print(SEPARATOR)
    print("Summary")
    print(SEPARATOR)
    for name, ok in results.items():
        status = "✅ PASS" if ok else "❌ FAIL"
        print(f"  {status}  {name}")

    print()
    # Recommendation
    chat_ok = results["chat_nonstream"] or results["chat_stream"]
    code_via_chat = results["code_chat_nonstream"] or results["code_chat_stream"]
    code_via_comp = results["code_comp_nonstream"] or results["code_comp_stream"]

    print("Recommendation:")
    if code_via_chat:
        print(f"  → Code model works via /v1/chat/completions. Remove 'codex' from model name detection, or rename model in .env.")
    elif code_via_comp:
        print(f"  → Code model only works via /v1/completions. Current config is correct.")
    else:
        print(f"  → Code model failed on both endpoints. Check model name or API key permissions.")

    if not chat_ok:
        print(f"  → Chat model ({CHAT_MODEL}) is not working. Check model name.")


asyncio.run(main())
