FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1

# ============================
# DEFINICIÓN DE ARGUMENTOS
# ============================
ARG ENV
ARG DB_ENGINE
ARG SQLITE_PATH
ARG SQLALCHEMY_TEST_URL
ARG SECRET_KEY
ARG ALGORITHM
ARG ACCESS_TOKEN_EXPIRE_MINUTES

# ============================
# CONVERSIÓN A VARIABLES DE ENTORNO
# ============================
ENV ENV=${ENV}
ENV DB_ENGINE=${DB_ENGINE}

ENV SQLITE_PATH=${SQLITE_PATH}
ENV SQLALCHEMY_TEST_URL=${SQLALCHEMY_TEST_URL}

ENV SECRET_KEY=${SECRET_KEY}
ENV ALGORITHM=${ALGORITHM}
ENV ACCESS_TOKEN_EXPIRE_MINUTES=${ACCESS_TOKEN_EXPIRE_MINUTES}

# ============================

WORKDIR /app

RUN apt-get update && apt-get install -y \
    build-essential \
    gcc \
    && rm -rf /var/lib/apt/lists/*

# Dependencies are managed with uv (pyproject.toml + uv.lock). The pinned uv
# binary is copied from its official image; --frozen fails the build if
# uv.lock is out of date, and --no-dev skips the test tooling.
COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-cache
# Make the venv's python/uvicorn the default ones (used by entrypoint.sh)
ENV PATH="/app/.venv/bin:$PATH"

COPY ./app ./app
COPY entrypoint.sh /entrypoint.sh

RUN adduser --disabled-password fastapiuser \
    && chmod +x /entrypoint.sh

USER fastapiuser

EXPOSE 8000

CMD ["/entrypoint.sh"]

