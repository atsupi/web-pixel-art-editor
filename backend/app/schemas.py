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
    """ストック保存用の拡張モデル（IDと作成日時を付与）"""
    id: str
    created_at: str


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=200)
    few_shot_count: int = Field(default=4, ge=0, le=8)


class GeneratedPixelArt(BaseModel):
    """gpt-6-luna の Structured Outputs で受け取る構造"""
    name: str = Field(..., description="英語スネークケースの短いスプライト名 (例: fire_sword)")
    palette: list[str] = Field(
        ...,
        min_length=16,
        max_length=16,
        description="16色のHEXカラーコード配列 (例: ['#000000', '#FFFFFF', ...])",
    )
    data: str = Field(
        ...,
        min_length=684,
        max_length=684,
        description="32x32(1024ピクセル)の各パレットインデックス(0-15)を4bitずつパックしBase64エンコードした684文字の文字列",
    )
