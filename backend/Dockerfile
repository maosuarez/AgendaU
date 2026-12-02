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

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY ./app ./app
COPY entrypoint.sh /entrypoint.sh

RUN adduser --disabled-password fastapiuser \
    && chmod +x /entrypoint.sh

USER fastapiuser

EXPOSE 8000

CMD ["/entrypoint.sh"]

