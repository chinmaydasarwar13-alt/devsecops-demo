# PageTurn Books — HARDENED Dockerfile
# ------------------------------------
# Fixes VULN-D1..D5: pinned minimal base, npm ci, non-root user, no baked-in
# secrets, and a health check. Multi-stage so build tools stay out of runtime.

# ---------- Stage 1: build the frontend ----------
FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---------- Stage 2: backend runtime ----------
FROM node:22-alpine
WORKDIR /srv/app
ENV NODE_ENV=production

RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY app/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=appuser:appgroup app/ ./
COPY --chown=appuser:appgroup --from=frontend-build /build/frontend/dist /srv/frontend/dist

USER appuser

EXPOSE 3000

# No secrets in the image — JWT_SECRET is injected at runtime.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
