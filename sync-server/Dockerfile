# syntax=docker/dockerfile:1
FROM rust:1-slim-bookworm AS builder
WORKDIR /build
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc libc6-dev \
    && rm -rf /var/lib/apt/lists/*
COPY Cargo.toml Cargo.lock ./
COPY src src
COPY migrations migrations
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN useradd --system --uid 10001 --home-dir /nonexistent --shell /usr/sbin/nologin ngysync
COPY --from=builder /build/target/release/ngy-sync-server /app/ngy-sync-server
COPY deploy/healthcheck.sh /app/healthcheck.sh
WORKDIR /app
USER 10001:10001
ENV NGY_SYNC_BIND=0.0.0.0:18091 \
    NGY_SYNC_DB=/data/ngy-sync.sqlite
EXPOSE 18091
ENTRYPOINT ["/app/ngy-sync-server"]
