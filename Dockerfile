# syntax=docker/dockerfile:1.7

# ─────────────────────────────────────────────────────────────────────────────
# Stage 1 — build the frontend bundle
# ─────────────────────────────────────────────────────────────────────────────
FROM node:25-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2 — full-stack Node server (REST API + persistent store + static SPA)
# ─────────────────────────────────────────────────────────────────────────────
FROM node:25-alpine AS runner

WORKDIR /app

LABEL org.opencontainers.image.title="RepoStitch" \
      org.opencontainers.image.description="Full-stack open-source multi-repo studio" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.source="https://github.com/repostitch/repostitch"

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    REPOSTITCH_DATA_FILE=/data/repostitch.db.json

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && mkdir -p /data && chown -R node:node /app /data

COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/bin ./bin

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/api/v1/health || exit 1

CMD ["node", "server/index.mjs"]
