from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from openai import AsyncOpenAI
import base64

from app.config import get_settings
from app.schemas import (
    GenerateRequest,
    GeneratedPixelArt,
    PixelArtData,
    StoredExample,
)
from app.selector import build_generation_messages
from app.storage import storage

app = FastAPI(title="Pixel Art Few-Shot Generator API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = AsyncOpenAI(api_key=get_settings().openai_api_key)

def normalize_base64_pixels(b64_str: str) -> str:
    # 空白や改行を除去し、パディング不足も補ってデコード
    cleaned = "".join(b64_str.split())
    pad = (-len(cleaned)) % 4
    try:
        raw = base64.b64decode(cleaned + ("=" * pad))
    except Exception:
        raw = b""
    # 32x32ピクセル = 512バイトに厳密に揃える（超過分はカット、不足分は0埋め）
    fixed = raw[:512].ljust(512, b"\x00")
    return base64.b64encode(fixed).decode("ascii")

@app.get("/health")
async def health_check() -> dict[str, str]:
    """ECS Fargate ALB ヘルスチェック用"""
    return {"status": "ok"}

@app.post("/api/generate", response_model=PixelArtData)
async def generate_pixel_art(req: GenerateRequest) -> PixelArtData:
    """Few-shotを注入してピクセルアートを生成する"""
    examples = storage.list_all()
    messages = build_generation_messages(
        prompt=req.prompt,
        examples=examples,
        limit=req.few_shot_count,
    )

    try:
        completion = await client.beta.chat.completions.parse(
            model=get_settings().openai_model,
            messages=messages,
            response_format=GeneratedPixelArt,
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"OpenAI API error: {e}") from e

    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise HTTPException(status_code=502, detail="Model returned empty structured output")

    return PixelArtData(
        name=parsed.name,
        comment="",
        width=32,
        height=32,
        palette=[c.upper() for c in parsed.palette],
        encoding="base64",
        data=normalize_base64_pixels(parsed.data),
    )

@app.get("/api/examples", response_model=list[StoredExample])
async def list_examples() -> list[StoredExample]:
    """登録済みの成功例一覧を新しい順で返す"""
    return list(reversed(storage.list_all()))


@app.post("/api/examples", response_model=StoredExample)
async def save_example(payload: PixelArtData) -> StoredExample:
    """プレビュー・コメント付与済みの作品をFew-shot成功例として登録（最大100件FIFO）"""
    if payload.encoding != "base64":
        raise HTTPException(status_code=400, detail="Few-shot examples must use base64 encoding")
    return storage.add_fifo(payload)


@app.delete("/api/examples/{example_id}")
async def delete_example(example_id: str) -> dict[str, bool]:
    """不要になった成功例を削除"""
    deleted = storage.delete(example_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Example not found")
    return {"deleted": True}
