"""Gunicorn settings for the TrustWise backend (legacy/app.py).

Run from the project root:
    gunicorn -c setup/gunicorn.conf.py legacy.app:app
"""
import os

bind = f"{os.getenv('BACKEND_HOST', '0.0.0.0')}:{os.getenv('BACKEND_PORT', '5000')}"

# One worker process: the app keeps in-memory run state and writes to a local
# SQLite file. Concurrency comes from threads instead.
workers = int(os.getenv("GUNICORN_WORKERS", "1"))
threads = int(os.getenv("GUNICORN_THREADS", "8"))
worker_class = "gthread"

# A full research run (planning, crawling, synthesis) can take minutes.
timeout = int(os.getenv("GUNICORN_TIMEOUT", "600"))
graceful_timeout = 30
keepalive = 5

accesslog = "-"
errorlog = "-"
loglevel = os.getenv("LOG_LEVEL", "info").lower()
