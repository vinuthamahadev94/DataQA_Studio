"""
DataQA Studio — Python backend
Provider: NVIDIA NIM (OpenAI-compatible endpoint)
"""

import os
import json
from typing import List, Union, Optional

# ── Corporate SSL fix ─────────────────────────────────────────────────────────
try:
    import truststore
    truststore.inject_into_ssl()
    print("[SSL] truststore injected")
except ImportError:
    print("[SSL] truststore not installed — skipping")

# ── NVIDIA config ─────────────────────────────────────────────────────────────
NVIDIA_API_KEY  = os.getenv("NVIDIA_API_KEY",  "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")
NVIDIA_BASE_URL = os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1")
NVIDIA_MODEL    = os.getenv("NVIDIA_MODEL",    "meta/llama-4-maverick-17b-128e-instruct")

VISION_MODELS = [
    {"id": "meta/llama-4-maverick-17b-128e-instruct",  "label": "Llama 4 Maverick 17B",       "vision": True,  "note": "Best all-rounder · 128K context"},
    {"id": "nvidia/llama-3.2-90b-vision-instruct",     "label": "Llama 3.2 Vision 90B",        "vision": True,  "note": "Large · strong SQL + vision"},
    {"id": "meta/llama-3.2-11b-vision-instruct",       "label": "Llama 3.2 Vision 11B",        "vision": True,  "note": "Fast · lighter rate limits"},
    {"id": "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",  "label": "Nemotron Nano VL 8B",         "vision": True,  "note": "NVIDIA · doc intelligence"},
    {"id": "google/gemma-3n-e2b-it",                   "label": "Gemma 3N E2B",                "vision": True,  "note": "Google · text + audio + image"},
    {"id": "openai/gpt-oss-20b",                       "label": "GPT-OSS 20B",                 "vision": False, "note": "OpenAI · smaller MoE · efficient reasoning + math"},
    {"id": "openai/gpt-oss-120b",                      "label": "GPT-OSS 120B",                "vision": False, "note": "OpenAI · large MoE reasoning · text-only"},
]

print("=" * 60)
print(f"  Provider   : NVIDIA NIM")
print(f"  Model      : {NVIDIA_MODEL}")
print(f"  Base URL   : {NVIDIA_BASE_URL}")
print(f"  API Key    : {NVIDIA_API_KEY[:8]}...{NVIDIA_API_KEY[-4:]}")
print("=" * 60 + "\n")

# ── In-memory token counter (resets on server restart) ────────────────────────
_usage = {
    "prompt_tokens":     0,
    "completion_tokens": 0,
    "total_tokens":      0,
    "requests":          0,
}

# ── FastAPI app ───────────────────────────────────────────────────────────────
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from openai import OpenAI

app = FastAPI(title="DataQA Studio API")

@app.middleware("http")
async def log_requests(request: Request, call_next):
    print(f"  --> {request.method} {request.url.path}")
    response = await call_next(request)
    print(f"  <-- {response.status_code}")
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=[f"http://localhost:{p}" for p in range(5173, 5180)],
    allow_methods=["*"],
    allow_headers=["*"],
)

class Message(BaseModel):
    role: str
    content: Union[str, list]  # list for multimodal (image_url + text parts)

class ChatRequest(BaseModel):
    messages: List[Message]
    model: Optional[str] = None  # overrides NVIDIA_MODEL if provided


def _strip_images(messages: List[Message]) -> list:
    """Convert image messages to text-only for models that don't support vision."""
    result = []
    for m in messages:
        if isinstance(m.content, list):
            texts = [p.get("text", "") for p in m.content if p.get("type") == "text"]
            has_image = any(p.get("type") == "image_url" for p in m.content)
            text = " ".join(t for t in texts if t).strip()
            if has_image and not text:
                text = "I pasted a screenshot but you cannot see it — please ask me to describe the error text."
            elif has_image:
                text = f"[Screenshot attached — describe it if you cannot see it] {text}"
            result.append({"role": m.role, "content": text})
        else:
            result.append({"role": m.role, "content": m.content or ""})
    return result


@app.get("/models")
def get_models():
    return {"models": VISION_MODELS, "default": NVIDIA_MODEL}


@app.get("/health")
def health():
    return {
        "status":    "ok",
        "kv_loaded": bool(NVIDIA_API_KEY),
        "provider":  "NVIDIA NIM",
        "model":     NVIDIA_MODEL,
    }


@app.get("/usage")
def get_usage():
    return _usage


@app.post("/chat")
def chat(req: ChatRequest):
    if not NVIDIA_API_KEY:
        raise HTTPException(status_code=500, detail="NVIDIA_API_KEY not configured.")

    active_model = req.model if req.model else NVIDIA_MODEL
    client = OpenAI(base_url=NVIDIA_BASE_URL, api_key=NVIDIA_API_KEY)
    messages_payload = [{"role": m.role, "content": m.content} for m in req.messages]

    def _create_stream(msgs):
        return client.chat.completions.create(
            model=active_model,
            messages=msgs,
            temperature=0.6,
            top_p=0.95,
            max_tokens=4096,
            stream=True,
            stream_options={"include_usage": True},
        )

    def generate():
        print(f"  [chat] streaming {len(messages_payload)} messages → {active_model}")
        try:
            stream = _create_stream(messages_payload)
        except Exception as e:
            err_str = str(e).lower()
            if any(kw in err_str for kw in ("image", "multimodal", "unsupported content", "invalid content")):
                print("  [chat] model rejected images — retrying text-only")
                try:
                    stream = _create_stream(_strip_images(req.messages))
                except Exception as e2:
                    yield f"data: {json.dumps({'type': 'error', 'message': str(e2)})}\n\n"
                    return
            else:
                print(f"  [chat] EXCEPTION: {type(e).__name__}: {e}")
                yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
                return

        for chunk in stream:
            # Usage-only chunk (last chunk when stream_options.include_usage=True)
            if not chunk.choices:
                if chunk.usage:
                    _usage["prompt_tokens"]     += chunk.usage.prompt_tokens     or 0
                    _usage["completion_tokens"] += chunk.usage.completion_tokens or 0
                    _usage["total_tokens"]      += chunk.usage.total_tokens      or 0
                    _usage["requests"]          += 1
                    print(f"  [chat] done — session total: {_usage['total_tokens']} tokens")
                continue
            content = chunk.choices[0].delta.content
            if content:
                yield f"data: {json.dumps({'type': 'chunk', 'content': content})}\n\n"

        yield f"data: {json.dumps({'type': 'done', 'usage': _usage.copy(), 'model': active_model})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
