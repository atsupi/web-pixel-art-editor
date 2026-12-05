import base64
import json
import re
from app.schemas import StoredExample

SYSTEM_PROMPT = """
あなたは32x32ピクセル・16色パレットのドット絵を描く熟練ピクセルアーティストです。
出力は必ず指定されたJSONスキーマに従ってください。

【描画ルール（厳守）】
1. palette: 16色のHEXカラーコード（#RRGGBB形式）。インデックス 0 は必ず背景色（キャンバス余白）として使ってください。
2. rows: 上から下へ32行分の文字列配列。各行はちょうど32文字で、1文字が1ピクセルのパレットインデックス（0〜9, a〜f）を表します。
3. キャンバス全体を1色で塗りつぶすことは絶対に禁止です。外周（上下左右の端2〜4ピクセル）は背景色(0)を残し、中央に輪郭線・ベース色・ハイライト・影・目などのパーツを描き分けてください。
4. 過去の成功例が提示される場合は、そのドット配置・輪郭の取り方・陰影の付け方を強く参考にしてください。
""".strip()


def base64_to_rows(b64_str: str) -> list[str]:
    """保存済みの4bitパックBase64(512バイト)を32行×32文字のHex文字列リストに戻す"""
    raw = base64.b64decode(b64_str)
    nibbles: list[str] = []
    for byte in raw[:512]:
        nibbles.append(f"{(byte >> 4) & 0x0F:x}")
        nibbles.append(f"{byte & 0x0F:x}")
    flat = "".join(nibbles).ljust(1024, "0")
    return [flat[i * 32 : (i + 1) * 32] for i in range(32)]


def _tokenize(text: str) -> set[str]:
    normalized = re.sub(r"[^\w\sぁ-んァ-ヶ一-龠]", " ", text.lower())
    tokens: set[str] = set()
    words = normalized.split()
    tokens.update(words)

    compact = "".join(words)
    if len(compact) >= 2:
        tokens.update(compact[i : i + 2] for i in range(len(compact) - 1))
    elif compact:
        tokens.add(compact)
    return tokens


def select_few_shots(prompt: str, examples: list[StoredExample], limit: int) -> list[StoredExample]:
    if not examples or limit <= 0:
        return []

    query_tokens = _tokenize(prompt)
    scored: list[tuple[float, int, StoredExample]] = []

    for idx, ex in enumerate(examples):
        name_tokens = _tokenize(ex.name.replace("_", " "))
        comment_tokens = _tokenize(ex.comment)
        score = len(query_tokens & name_tokens) * 2.0 + len(query_tokens & comment_tokens) * 1.5
        scored.append((score, idx, ex))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in scored[:limit]]


def build_generation_input(prompt: str, examples: list[StoredExample], limit: int) -> list[dict]:
    selected = select_few_shots(prompt, examples, limit)
    items: list[dict] = [
        {
            "role": "system",
            "content": [{"type": "input_text", "text": SYSTEM_PROMPT}],
        }
    ]

    for ex in selected:
        user_msg = f"お題: {ex.name}"
        if ex.comment:
            user_msg += f"\n成功のポイント: {ex.comment}"

        # Few-ShotもBase64ではなく32行のHexグリッドに変換して渡す
        assistant_msg = json.dumps(
            {
                "name": ex.name,
                "palette": ex.palette,
                "rows": base64_to_rows(ex.data),
            },
            ensure_ascii=False,
        )
        items.append({
            "role": "user",
            "content": [{"type": "input_text", "text": user_msg}],
        })
        items.append({
            "role": "assistant",
            "content": [{"type": "output_text", "text": assistant_msg}],
        })

    items.append({
        "role": "user",
        "content": [{"type": "input_text", "text": f"お題: {prompt}"}],
    })
    return items