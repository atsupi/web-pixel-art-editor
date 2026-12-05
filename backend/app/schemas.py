from typing import Literal
from pydantic import BaseModel, Field, field_validator
import base64


class PixelArtData(BaseModel):
    """フロントエンドの src/utils/encoder.ts の PixelArtData と完全互換"""
    name: str = Field(..., min_length=1, max_length=100)
    comment: str = Field(default="", max_length=150)
    width: Literal[32] = 32
    height: Literal[32] = 32
    palette: list[str] = Field(..., min_length=16, max_length=16)
    encoding: Literal["base64", "hex"] = "base64"
    data: str

    @field_validator("palette")
    @classmethod
    def validate_hex_colors(cls, v: list[str]) -> list[str]:
        for color in v:
            if not color.startswith("#") or len(color) != 7:
                raise ValueError(f"Invalid HEX color: {color}")
        return [c.upper() for c in v]

    @field_validator("data")
    @classmethod
    def validate_pixel_data_length(cls, v: str, info) -> str:
        if info.data.get("encoding") == "base64":
            raw = base64.b64decode(v)
            if len(raw) != 512:
                raise ValueError(f"Base64 decoded length must be 512 bytes, got {len(raw)}")
        return v


class StoredExample(PixelArtData):
    id: str
    created_at: str


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=200)
    few_shot_count: int = Field(default=4, ge=0, le=8)


class GeneratedPixelArt(BaseModel):
    """gpt-6-luna には空間構造が認識できる32行×32文字のHexグリッドを生成させる"""
    name: str = Field(..., description="英語スネークケースの短いスプライト名 (例: blue_slime)")
    palette: list[str] = Field(
        ...,
        min_length=16,
        max_length=16,
        description="16色のHEXカラーコード配列。インデックス0は必ず背景色(#000000など)にすること",
    )
    rows: list[str] = Field(
        ...,
        min_length=32,
        max_length=32,
        description="32行分のピクセル行。各行は0-9およびa-f(パレットインデックス0〜15)からなるちょうど32文字の文字列",
    )