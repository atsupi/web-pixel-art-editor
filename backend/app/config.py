# backend/app/config.py
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    openai_api_key: str
    openai_model: str = "gpt-6-luna"

    max_stored_examples: int = 100
    default_few_shot_count: int = 4
    max_few_shot_count: int = 8

    storage_file: Path = Path("data/examples.json")
    data_bucket_name: str | None = None
    data_s3_prefix: str = "pixel-art"

    allowed_origins: list[str] = ["http://localhost:5173"]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
