# backend/tests/test_config.py
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config import Settings


def test_settings_uses_defaults() -> None:
    settings = Settings(_env_file=None, openai_api_key="test-key")

    assert settings.openai_model == "gpt-6-luna"
    assert settings.max_stored_examples == 100
    assert settings.default_few_shot_count == 4
    assert settings.max_few_shot_count == 8
    assert settings.storage_file == Path("data/examples.json")
    assert settings.allowed_origins == ["http://localhost:5173"]


def test_settings_accepts_overrides() -> None:
    settings = Settings(
        _env_file=None,
        openai_api_key="test-key",
        openai_model="test-model",
        max_stored_examples=20,
        storage_file=Path("tmp/examples.json"),
        allowed_origins=["https://example.com"],
    )

    assert settings.openai_model == "test-model"
    assert settings.max_stored_examples == 20
    assert settings.storage_file == Path("tmp/examples.json")
    assert settings.allowed_origins == ["https://example.com"]


def test_settings_requires_api_key() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
