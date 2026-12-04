# backend/app/selector.py
import json
import re
from app.schemas import StoredExample

SYSTEM_PROMPT = """
あなたは32x32ピクセル・16色パレットのドット絵データを生成する専門AIです。
出力は必ず指定されたJSONスキーマに従ってください。
- palette: 16個のHEXカラーコード（#RRGGBB形式）。インデックス0は背景色（透過想定の単色）として一貫させてください。
- data: 32x32=1024ピクセル分のパレットインデックス（0〜15）を2ピクセル=1バイト（上位4bit・下位4bit）で512バイトにパックし、Base64エンコードした文字列（684文字）。
過去の成功例（お題と評価コメント、およびそのJSON出力）が提示される場合は、その配色センス・輪郭の描き方・ピクセル密度の品質基準を強く踏襲してください。
""".strip()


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

    # スコア降順 -> 登録が新しい順
    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in scored[:limit]]


def build_generation_input(prompt: str, examples: list[StoredExample], limit: int) -> list[dict]:
    """
    gpt-6-luna (Responses API) 向けの input 配列を構築する
    """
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

        assistant_msg = json.dumps(
            {
                "name": ex.name,
                "palette": ex.palette,
                "data": ex.data,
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