import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from app.config import get_settings
from app.schemas import PixelArtData, StoredExample


class LocalJsonStorage:
    def __init__(self, file_path: Path = get_settings().storage_file, max_items: int = get_settings().max_stored_examples):
        self.file_path = file_path
        self.max_items = max_items
        self.file_path.parent.mkdir(parents=True, exist_ok=True)

    def list_all(self) -> list[StoredExample]:
        if not self.file_path.exists():
            return []

        content = self.file_path.read_text(encoding="utf-8").strip()
        if not content:
            return []
        
        raw = json.loads(self.file_path.read_text(encoding="utf-8"))
        return [StoredExample(**item) for item in raw]

    def add_fifo(self, item: PixelArtData) -> StoredExample:
        examples = self.list_all()
        new_entry = StoredExample(
            **item.model_dump(),
            id=uuid.uuid4().hex[:12],
            created_at=datetime.now(timezone.utc).isoformat(),
        )
        examples.append(new_entry)
        # 最大100件を超えた分は古い順（先頭）から自動押し出し
        examples = examples[-self.max_items :]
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
        self.file_path.write_text(
            json.dumps(serialized, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )


storage = LocalJsonStorage()
