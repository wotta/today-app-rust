# syntax=docker/dockerfile:1.7

# --- Frontend assets: npm run build -> public/build ---
FROM node:24-bookworm-slim AS assets
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY vite.config.ts tsconfig.json ./
COPY resources ./resources
COPY public ./public
RUN npm run build

# --- Rust release binary (migrations are compiled in) ---
FROM rust:1.100-bookworm AS server
WORKDIR /app

# Keep build output inside the image instead of .cargo/config.toml's shared cache dir.
ENV CARGO_BUILD_BUILD_DIR=/app/target \
    CARGO_TARGET_DIR=/app/target

COPY Cargo.toml Cargo.lock build.rs ./
COPY .cargo ./.cargo
COPY src ./src
COPY database ./database
COPY resources/views ./resources/views

RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/target \
    cargo build --release --locked \
    && cp target/release/today-app /usr/local/bin/today-app

# --- Runtime: the binary next to public/, resources/views/ and storage/ ---
FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --create-home --home-dir /app --uid 10001 today

WORKDIR /app

COPY --from=server /usr/local/bin/today-app /app/today-app
COPY --from=assets /app/public ./public
COPY resources/views ./resources/views
COPY docker/entrypoint.sh /app/entrypoint.sh

RUN mkdir -p storage/app/public storage/app/private storage/logs \
    && chown -R today:today /app/storage \
    && chmod +x /app/entrypoint.sh

USER today

ENV APP_ENV=production \
    APP_DEBUG=false \
    SERVER_HOST=0.0.0.0 \
    SERVER_PORT=8000 \
    LOG_CHANNEL=stderr

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${SERVER_PORT}/up" || exit 1

ENTRYPOINT ["/app/entrypoint.sh"]
