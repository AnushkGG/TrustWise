# TrustWise backend: Python pipeline + Flask API served by gunicorn.
# Build from the project root:
#   docker build -f setup/Dockerfile -t trustwise-backend .

FROM python:3.11-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    BACKEND_PORT=5000

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates libatomic1 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY setup/requirements.txt .
RUN pip install -r requirements.txt

# Crawl4AI uses Playwright for headless browsing: install Chromium and its OS deps.
RUN python -m playwright install --with-deps chromium \
  && rm -rf /var/lib/apt/lists/*

COPY . .

RUN useradd --create-home --uid 10001 trustwise \
  && mkdir -p /app/data /app/logs \
  && chown -R trustwise:trustwise /app/data /app/logs /app/config
USER trustwise

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${BACKEND_PORT}/healthz" || exit 1

CMD ["gunicorn", "-c", "setup/gunicorn.conf.py", "legacy.app:app"]
