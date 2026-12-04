# backend/app/main.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from app.config import get_settings
from app.schemas import GenerateRequest, GeneratedPixelArt, PixelArtData, StoredExample
from app.storage import storage
from app.selector import build_generation_input
import base64

app = FastAPI(title="Pixel Art Few-Shot Generator API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(
    api_key=get_settings().openai_api_key,
    timeout=120.0,
    max_retries=0,
)

@app.get("/health")
def health():
    return {"status": "ok"}

def normalize_base64_pixels(b64_str: str) -> str:
    cleaned = "".join(b64_str.split())
    pad = (-len(cleaned)) % 4
    try:
        raw = base64.b64decode(cleaned + ("=" * pad))
    except Exception:
        raw = b""
    # 512バイトに切り詰め（不足時は0埋め）して再エンコード -> 必ず末尾 '=' 付きの684文字になる
    fixed = raw[:512].ljust(512, b"\x00")
    return base64.b64encode(fixed).decode("ascii")

@app.get("/api/examples", response_model=list[StoredExample])
def get_examples():
    # 新しい順で返す
    return list(reversed(storage.list_all()))


@app.post("/api/examples", response_model=StoredExample)
def create_example(payload: PixelArtData):
    return storage.add_fifo(payload)


@app.delete("/api/examples/{example_id}")
def delete_example(example_id: str):
    if not storage.delete(example_id):
        raise HTTPException(status_code=404, detail="Example not found")
    return {"deleted": True}


@app.post("/api/generate", response_model=PixelArtData)
def generate_pixel_art(req: GenerateRequest):
    examples = storage.list_all()
    input_items = build_generation_input(req.prompt, examples, req.few_shot_count)

    try:
        res = client.responses.parse(
            model=get_settings().openai_model,
            input=input_items,
            text_format=GeneratedPixelArt,
            reasoning={"effort": "medium"},
            max_output_tokens=16384,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"OpenAI API error: {e}")

    parsed = res.output_parsed
    if not parsed:
        raise HTTPException(status_code=500, detail="Failed to parse structured output")

    return PixelArtData(
        name=parsed.name,
        comment="",
        width=32,
        height=32,
        palette=[c.upper() for c in parsed.palette],
        encoding="base64",
        data=normalize_base64_pixels(parsed.data),
    )