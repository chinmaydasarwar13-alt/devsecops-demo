# PageTurn Books — HARDENED Dockerfile (3-stage minimal runtime)
# ---------------------------------------------------------------
# Fixes VULN-D1..D5: pinned minimal base, npm ci, OS packages upgraded,
# unused package managers (npm/corepack/yarn) stripped from runtime,
# non-root user, no baked-in secrets, and a native health check.

# ---------- Stage 1: build the frontend ----------
FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---------- Stage 2: install production backend deps ----------
FROM node:22-alpine AS backend-deps
WORKDIR /build/app
COPY app/package*.json ./
RUN npm ci --omit=dev

# ---------- Stage 3: minimal runtime ----------
FROM node:22-alpine
WORKDIR /srv/app
ENV NODE_ENV=production

# Patch base OS packages, remove unused build/package managers (eliminates
# bundled npm/tar/etc. CVEs from the runtime attack surface), and add appuser.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /opt/yarn* \
            /usr/local/bin/npm /usr/local/bin/npx \
            /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
  && addgroup -S appgroup && adduser -S appuser -G appgroup

COPY --chown=appuser:appgroup --from=backend-deps /build/app/node_modules ./node_modules
COPY --chown=appuser:appgroup app/ ./
COPY --chown=appuser:appgroup --from=frontend-build /build/frontend/dist /srv/frontend/dist

USER appuser

EXPOSE 3000

# No secrets in the image — JWT_SECRET is injected at runtime.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
