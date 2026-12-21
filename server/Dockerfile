# The server imports src/lib and shared from the app, so build from the repo root:
#   docker build -f server/Dockerfile -t purnima-server .
FROM oven/bun:1.5-alpine
WORKDIR /app
COPY shared ./shared
COPY src/lib ./src/lib
COPY server/package.json ./server/
COPY server/src ./server/src
COPY server/core ./server/core
WORKDIR /app/server
RUN mkdir /data && chown bun:bun /data
ENV THITHI_DB=/data/thithi.db PORT=8787
VOLUME /data
EXPOSE 8787
USER bun
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/healthz || exit 1
CMD ["bun", "src/index.ts"]
