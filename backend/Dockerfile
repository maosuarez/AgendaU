FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1

# Runtime configuration (ENV, DB_ENGINE, DATABASE_URL, SECRET_KEY, ...) is NOT
# baked into the image: it is passed at run time (docker-compose.yml
# `environment:`), so secrets never end up in image layers and the code's own
# defaults apply when a variable is unset.

WORKDIR /app

# Dependencies are managed with uv (pyproject.toml + uv.lock). The pinned uv
# binary is copied from its official image; --frozen fails the build if
# uv.lock is out of date, and --no-dev skips the test tooling. Every locked
# dependency ships a prebuilt manylinux wheel, so no C toolchain is needed.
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
# Alembic config + revisions, so migrations run inside the container:
#   docker compose exec backend alembic upgrade head
COPY alembic.ini ./
COPY ./alembic ./alembic
COPY entrypoint.sh /entrypoint.sh

RUN adduser --disabled-password fastapiuser \
    && chmod +x /entrypoint.sh

USER fastapiuser

EXPOSE 8000

CMD ["/entrypoint.sh"]

