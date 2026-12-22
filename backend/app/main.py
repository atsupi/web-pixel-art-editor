# backend/app/main.py
import base64
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from app.config import get_settings
from app.schemas import GenerateRequest, GeneratedPixelArt, PixelArtData, StoredExample
from app.storage import ExampleStorage, get_storage
from app.selector import build_generation_input, symbol_rows_to_base64
import os
from pathlib import Path
from fastapi.staticfiles import StaticFiles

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

def rows_to_base64(rows: list[str]) -> str:
    """32行×32文字のHexグリッドを4bitパックBase64(684文字)へエンコードする"""
    normalized_rows: list[str] = []
    for r in rows[:32]:
        # 0-9, a-f 以外の文字が混入しても '0' にフォールバックし、ちょうど32文字に揃える
        clean = "".join(ch.lower() if ch.lower() in "0123456789abcdef" else "0" for ch in r)
        normalized_rows.append(clean[:32].ljust(32, "0"))
    while len(normalized_rows) < 32:
        normalized_rows.append("0" * 32)

    flat = "".join(normalized_rows)  # 1024文字
    buf = bytearray(512)
    for i in range(512):
        high = int(flat[i * 2], 16)
        low = int(flat[i * 2 + 1], 16)
        buf[i] = (high << 4) | low
    return base64.b64encode(bytes(buf)).decode("ascii")

StorageDep = Annotated[ExampleStorage, Depends(get_storage)]

@app.get("/api/examples", response_model=list[StoredExample])
def get_examples(storage: StorageDep):
    # 新しい順で返す
    return list(reversed(storage.list_all()))

@app.post("/api/examples", response_model=StoredExample)
def create_example(payload: PixelArtData, storage: StorageDep):
    return storage.add_fifo(payload)

@app.delete("/api/examples/{example_id}")
def delete_example(example_id: str, storage: StorageDep):
    if not storage.delete(example_id):
        raise HTTPException(status_code=404, detail="Example not found")
    return {"deleted": True}

@app.post("/api/generate", response_model=PixelArtData)
def generate_pixel_art(req: GenerateRequest, storage: StorageDep):
    examples = storage.list_all()
    input_items = build_generation_input(req.prompt, examples, req.few_shot_count)

    try:
        res = client.responses.parse(
            model=get_settings().openai_model,
            input=input_items,
            text_format=GeneratedPixelArt,
            reasoning={"effort": "medium"},  # "high" から引き下げて推論トークン消費を抑制
            max_output_tokens=32768,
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
        data=symbol_rows_to_base64(parsed.rows),
    )

static_dir_env = os.getenv("STATIC_DIR", "").strip()
if static_dir_env:
    static_dir = Path(static_dir_env)
    if static_dir.is_dir():
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
