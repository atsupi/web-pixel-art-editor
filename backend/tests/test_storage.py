# backend/tests/test_storage.py
from io import BytesIO
from pathlib import Path

from botocore.exceptions import ClientError

from app.schemas import PixelArtData
from app.storage import ExampleStorage, LocalJsonBlobStore, S3JsonBlobStore


def make_sample(name: str) -> PixelArtData:
    return PixelArtData(
        name=name,
        comment="test",
        width=32,
        height=32,
        palette=["#000000"] * 16,
        encoding="hex",
        data="0" * 1024,
    )


class FakeS3Client:
    """テスト用のインメモリ S3 クライアント"""

    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], bytes] = {}

    def get_object(self, Bucket: str, Key: str) -> dict:
        key = (Bucket, Key)
        if key not in self.objects:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "Not found"}},
                "GetObject",
            )
        return {"Body": BytesIO(self.objects[key])}

    def put_object(self, Bucket: str, Key: str, Body: bytes, ContentType: str) -> None:
        self.objects[(Bucket, Key)] = Body


def test_local_storage_fifo_and_delete(tmp_path: Path) -> None:
    store = LocalJsonBlobStore(tmp_path / "examples.json")
    storage = ExampleStorage(store=store, max_items=3)

    assert storage.list_all() == []

    first = storage.add_fifo(make_sample("a"))
    second = storage.add_fifo(make_sample("b"))
    third = storage.add_fifo(make_sample("c"))
    fourth = storage.add_fifo(make_sample("d"))

    # max_items=3 なので先頭の "a" が押し出されていること
    names = [ex.name for ex in storage.list_all()]
    assert names == ["b", "c", "d"]

    # 存在する ID の削除と、存在しない ID の削除
    assert storage.delete(second.id) is True
    assert storage.delete(first.id) is False
    assert [ex.id for ex in storage.list_all()] == [third.id, fourth.id]


def test_s3_storage_roundtrip_and_missing_key() -> None:
    fake_client = FakeS3Client()
    store = S3JsonBlobStore(
        bucket="test-bucket",
        key="pixel-art/examples.json",
        client=fake_client,
    )
    storage = ExampleStorage(store=store, max_items=10)

    # 初期状態（NoSuchKey）は空リストを返す
    assert storage.list_all() == []

    saved = storage.add_fifo(make_sample("s3_sprite"))
    loaded = storage.list_all()
    assert len(loaded) == 1
    assert loaded[0].id == saved.id
    assert loaded[0].name == "s3_sprite"
