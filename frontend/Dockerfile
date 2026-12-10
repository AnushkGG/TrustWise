# TrustWise frontend: static UI + /api proxy to the backend.
# Build from the project root:
#   docker build -f frontend/Dockerfile -t trustwise-frontend .

FROM node:20-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5001

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY frontend/server.js frontend/auth.js ./
COPY frontend/views ./views
COPY frontend/public ./public

USER node
EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

CMD ["node", "server.js"]
