# 🎨 Web Pixel Art Editor

A 32×32 (1,024-pixel), 16-color pixel art editor with a **Few-shot & Human-in-the-Loop (HiTL) AI generation pipeline** powered by FastAPI and OpenAI Responses API (Structured Outputs).

## 📚 Technical Articles (Zenn - Japanese)

- **Part 1 (Frontend Architecture, 4-bit Bit-Packing & Testing)**: [React+TSで学ぶドット絵エディタの設計とテスト](https://zenn.dev/atsupi/articles/bc72aaa4efcbb2)
- **Part 2 (FastAPI + LLM Pipeline, Few-shot Retrieval & HiTL Loop)**: [FastAPI + OpenAI Responses API で作る Few-shot × HiTL 型 AIドット絵生成パイプラインの設計](https://zenn.dev/atsupi/articles/aee753f07fa484)

---

## ✨ Key Features

- **32×32 Pixel Art Editor (React 19 + TypeScript + Vite)**
  - Custom 16-color palette, pencil/fill/eyedropper tools, and keyboard shortcuts.
  - Stroke-level Undo/Redo history (`Ctrl+Z` reverts AI-generated canvases as well).
  - Compact JSON import/export using 4-bit bit-packing (2 pixels/byte = 512 bytes / 684-char Base64).
- **Few-shot × HiTL AI Generation (FastAPI + Python)**
  - **Schema Separation**: Uses 4-bit packed Base64 for storage/transfer and a 32×32 Hex grid (`rows`) for LLM spatial reasoning.
  - **Dynamic Few-shot Retrieval**: Selects top matching examples from FIFO local storage (`data/examples.json`, max 100 items) via word + 2-character bigram scoring.
  - **HiTL Feedback Loop**: Refine AI-generated sprites on the canvas and save them with comments to improve subsequent generations.

---

## 🏗 Architecture

```mermaid
flowchart TD
    subgraph Frontend ["Frontend (React 19 + TypeScript + Vite)"]
        UI["Editor UI (src/App.tsx)"]
        History["Undo/Redo History (usePixelHistory.ts)"]
        Thumb["Canvas Thumbnail (PixelThumbnail.tsx)"]
        ApiClient["API Client (pixelArtApi.ts)"]
        UI --> History
        UI --> Thumb
        UI --> ApiClient
    end

    subgraph Backend ["Backend (FastAPI + Python)"]
        Router["API Router (backend/app/main.py)"]
        Selector["Few-shot Selector & Hex Converter (selector.py)"]
        Storage["FIFO Local Storage (storage.py)"]
        JsonFile[("data/examples.json")]
        Router --> Selector
        Router --> Storage
        Selector --> Storage
        Storage --> JsonFile
    end

    subgraph External ["External LLM API"]
        OpenAI["OpenAI Responses API (Structured Outputs)"]
    end

    ApiClient -- "1. POST /api/generate" --> Router
    Selector -- "2. Retrieve & convert to Hex grid" --> Router
    Router -- "3. client.responses.parse" --> OpenAI
    OpenAI -- "4. GeneratedPixelArt (32x32 Hex)" --> Router
    Router -- "5. Normalize to 4-bit Base64" --> ApiClient
    UI -- "6. Manual refinement & comment" --> UI
    ApiClient -- "7. POST /api/examples" --> Router
```

---

## 🛠 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, HTML5 Canvas, Vitest, React Testing Library |
| **Backend** | Python 3.15+, FastAPI, Uvicorn, Pydantic v2, pydantic-settings, uv, pytest |
| **AI / LLM** | OpenAI Python SDK (`client.responses.parse` / Structured Outputs), configurable via `OPENAI_MODEL` |

---

## 🚀 Quick Start

### Prerequisites
- Node.js 20+ & `pnpm`
- Python 3.15+ & `uv`
- OpenAI API Key *(optional if using the standalone drawing editor only)*

### 1. Start Backend (`:8000`)

1. Navigate to the `backend` directory and install dependencies:

   ```bash
   cd backend
   uv sync
   ```

2. Copy the sample file to create your `.env` file:

   ```bash
   cp .env.sample .env
   ```

3. Open the `.env` file and set your OpenAI API key:

   ```env
   OPENAI_API_KEY=sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxx
   OPENAI_MODEL=gpt-6-luna
   ```

   > **⚠️ Warning**
   > Never commit the `.env` file to Git as it contains sensitive information (it is already excluded via `.gitignore`).

4. Start the server:

   ```bash
   uv run uvicorn app.main:app --reload
   ```

   > **Tip:** You can also pass environment variables inline without a `.env` file (e.g., `OPENAI_API_KEY=sk-... OPENAI_MODEL=gpt-4o uv run uvicorn app.main:app --reload`).

### 2. Start Frontend (`:5173`)

In a separate terminal at the repository root (`/api` proxies to `http://localhost:8000`):

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173`. The editor works standalone even when the backend is stopped.

---

## 🧪 Running Tests

```bash
# Frontend tests (Vitest)
pnpm test

# Backend tests (pytest)
cd backend && uv run pytest
```

---

## 📂 Project Structure

```text
.
├── src/                        # React + TypeScript frontend
│   ├── App.tsx                 # Main editor grid, drag state & shortcuts
│   ├── api/                    # pixelArtApi
│   ├── components/             # PixelThumbnail, etc.
│   ├── hooks/                  # usePixelHistory (Undo/Redo state)
│   ├── utils/                  # encoder.ts (4-bit Base64), floodFill.ts
│   └── tests/                  # Vitest test suites
├── backend/                    # FastAPI backend
│   ├── app/
│   │   ├── main.py             # FastAPI endpoints & Base64 normalization
│   │   ├── schemas.py          # Pydantic I/O & Structured Outputs models
│   │   ├── selector.py         # Bigram Few-shot retrieval & Hex decoding
│   │   ├── storage.py          # FIFO local JSON storage
│   │   └── config.py           # pydantic-settings configuration
│   └── tests/                  # pytest unit tests
└── vite.config.ts              # Vite, Vitest & /api proxy config
```

## License
MIT License
