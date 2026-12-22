# ==========================================
# Stage 1: Frontend build (Node.js + pnpm)
# ==========================================
FROM node:22-slim AS frontend-builder

RUN npm install -g pnpm@10.34.10 --fetch-timeout=300000

WORKDIR /app/frontend
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --fetch-timeout=300000

COPY index.html vite.config.* tsconfig*.json ./
COPY public/ ./public/
COPY src/ ./src/
RUN pnpm build

# ==========================================
# Stage 2: Backend dependencies (uv)
# ==========================================
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS backend-builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_HTTP_TIMEOUT=300 \
    UV_PYTHON=3.12 \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY backend/ ./
RUN uv sync --frozen --no-dev

# ==========================================
# Stage 3: Runtime
# ==========================================
FROM python:3.12-slim-bookworm AS runtime

RUN groupadd --system app && useradd --system --gid app app

WORKDIR /app/backend

COPY --from=backend-builder --chown=app:app /app/backend /app/backend
COPY --from=frontend-builder --chown=app:app /app/frontend/dist /app/frontend/dist

# ストレージ用ディレクトリの作成と権限付与
RUN mkdir -p /app/backend/data && chown -R app:app /app/backend/data

ENV PATH="/app/backend/.venv/bin:$PATH" \
    STATIC_DIR="/app/frontend/dist"

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]