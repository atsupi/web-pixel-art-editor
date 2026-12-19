# syntax=docker/dockerfile:1

# ==========================================
# Stage 1: Frontend build (Vite + pnpm)
# ==========================================
FROM node:22-slim AS frontend-builder

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

WORKDIR /app/frontend

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY index.html vite.config.* tsconfig*.json ./
COPY src/ ./src/
COPY public/ ./public/
RUN pnpm run build


# ==========================================
# Stage 2: Backend dependencies (uv)
# ==========================================
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS backend-builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

WORKDIR /app/backend

COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY backend/ ./
RUN uv sync --frozen --no-dev


# ==========================================
# Stage 3: Production runtime
# ==========================================
FROM python:3.12-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/backend/.venv/bin:$PATH" \
    STATIC_DIR="/app/static"

RUN groupadd --system app && useradd --system --gid app app

WORKDIR /app/backend

COPY --from=backend-builder --chown=app:app /app/backend/.venv /app/backend/.venv
COPY --from=backend-builder --chown=app:app /app/backend/app /app/backend/app
COPY --from=frontend-builder --chown=app:app /app/frontend/dist /app/static

USER app

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
