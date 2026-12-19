# backend/app/storage.py
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

import boto3
from botocore.exceptions import ClientError

from app.config import get_settings
from app.schemas import PixelArtData, StoredExample


class JsonBlobStore(Protocol):
    """JSON 文字列の読み書きインターフェース（ローカル / S3 切替用）"""

    def load_text(self) -> str | None: ...
    def save_text(self, content: str) -> None: ...


class LocalJsonBlobStore:
    """ローカル開発・テスト用ストア"""

    def __init__(self, file_path: Path) -> None:
        self._file_path = file_path
        self._file_path.parent.mkdir(parents=True, exist_ok=True)

    def load_text(self) -> str | None:
        if not self._file_path.exists():
            return None
        return self._file_path.read_text(encoding="utf-8")

    def save_text(self, content: str) -> None:
        self._file_path.parent.mkdir(parents=True, exist_ok=True)
        self._file_path.write_text(content, encoding="utf-8")


class S3JsonBlobStore:
    """AWS ECS Fargate 本番用ストア（タスクロールの認証情報を自動利用）"""

    def __init__(self, bucket: str, key: str, client: Any | None = None) -> None:
        self._bucket = bucket
        self._key = key.lstrip("/")
        self._client = client if client is not None else boto3.client("s3")

    def load_text(self) -> str | None:
        try:
            resp = self._client.get_object(Bucket=self._bucket, Key=self._key)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "NoSuchKey":
                return None
            raise
        return resp["Body"].read().decode("utf-8")

    def save_text(self, content: str) -> None:
        self._client.put_object(
            Bucket=self._bucket,
            Key=self._key,
            Body=content.encode("utf-8"),
            ContentType="application/json",
        )


class ExampleStorage:
    """Few-shot サンプルの FIFO 管理（保存先は JsonBlobStore に委譲）"""

    def __init__(self, store: JsonBlobStore, max_items: int = 100) -> None:
        self._store = store
        self._max_items = max_items

    def list_all(self) -> list[StoredExample]:
        content = self._store.load_text()
        if not content or not content.strip():
            return []
        raw = json.loads(content)
        return [StoredExample(**item) for item in raw]

    def add_fifo(self, item: PixelArtData) -> StoredExample:
        examples = self.list_all()
        new_entry = StoredExample(
            **item.model_dump(),
            id=uuid.uuid4().hex[:12],
            created_at=datetime.now(timezone.utc).isoformat(),
        )
        examples.append(new_entry)
        # 最大件数を超えた分は古い順（先頭）から自動押し出し
        examples = examples[-self._max_items :]
        self._save(examples)
        return new_entry

    def delete(self, example_id: str) -> bool:
        examples = self.list_all()
        filtered = [ex for ex in examples if ex.id != example_id]
        if len(filtered) == len(examples):
            return False
        self._save(filtered)
        return True

    def _save(self, examples: list[StoredExample]) -> None:
        serialized = [ex.model_dump() for ex in examples]
        self._store.save_text(json.dumps(serialized, ensure_ascii=False, indent=2))


@lru_cache(maxsize=1)
def get_storage() -> ExampleStorage:
    """環境変数 DATA_BUCKET_NAME の有無でローカル / S3 を自動切替"""
    settings = get_settings()
    if settings.data_bucket_name:
        prefix = settings.data_s3_prefix.strip("/")
        key = f"{prefix}/examples.json" if prefix else "examples.json"
        store: JsonBlobStore = S3JsonBlobStore(
            bucket=settings.data_bucket_name,
            key=key,
        )
    else:
        store = LocalJsonBlobStore(file_path=settings.storage_file)

    return ExampleStorage(store=store, max_items=settings.max_stored_examples)
