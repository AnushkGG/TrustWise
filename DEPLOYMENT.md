# Deploying TrustWise

TrustWise runs as two services:

| Service | What it is | Port | Public? |
|---|---|---|---|
| `frontend` | Node/Express: serves the UI and proxies `/api/*` to the backend | 5001 | Yes |
| `backend` | Flask API + research pipeline, served by gunicorn | 5000 | No (internal only) |

The browser only ever talks to the frontend. It calls `/api/...` on the same
origin, and `frontend/server.js` forwards those requests to `BACKEND_URL`. No
CORS setup is needed and the backend is never exposed to the internet.

## 1. Configure

```bash
cp setup/.env.example .env
```

Set at least:

- `LLM_PROVIDER` and the matching credentials (`GEMINI_API_KEY`, `FREELLMAPI_API_KEY`, or a reachable `OLLAMA_BASE_URL`).
- `FLASK_SECRET_KEY`: a long random value (`python -c "import secrets;print(secrets.token_hex(32))"`).
- `OPENALEX_MAILTO`: a real contact address for the OpenAlex polite pool.
- `APP_PASSWORD`: the shared password people type on the sign-in page.
- `SESSION_SECRET`: a long random value (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), so sign-ins survive restarts.

Never commit `.env`; it is gitignored and excluded from Docker images.

## 2. Run with Docker Compose (recommended)

From the project root:

```bash
docker compose -f setup/docker-compose.yml up -d --build
```

Open `http://<server>:5001` (change the host port with `FRONTEND_PUBLISH_PORT`).

- Data (SQLite DB, plans, raw/trusted outputs) is kept in the `trustwise-data` named volume and survives rebuilds.
- Both containers have health checks (`/healthz`); the frontend waits for a healthy backend.
- Logs: `docker compose -f setup/docker-compose.yml logs -f`.
- Ollama on the Docker host is reached through `host.docker.internal` by default.

Development mode (source mounted, Flask debug server, backend on :5000):

```bash
docker compose -f setup/docker-compose.yml -f setup/docker-compose.dev.yml up --build
```

## 3. Run without Docker

Backend (Linux/macOS; gunicorn does not run on Windows):

```bash
pip install -r setup/requirements.txt
python -m playwright install --with-deps chromium
gunicorn -c setup/gunicorn.conf.py legacy.app:app
```

Frontend:

```bash
cd frontend
npm ci --omit=dev
BACKEND_URL=http://127.0.0.1:5000 PORT=5001 node server.js
```

On Windows, `python legacy/app.py` runs the backend on Flask's development server for local use.

## 4. Login

The whole site, including the API, is behind a sign-in page with one shared
password (`APP_PASSWORD`). People stay signed in for `SESSION_DAYS` (default 7)
and can sign out from the navbar.

- In production (`NODE_ENV=production`, set by the Docker image) the frontend
  **refuses to start** without `APP_PASSWORD`. Set `AUTH_DISABLED=true` only if
  something else (VPN, proxy auth) already protects the site.
- Locally, with no `APP_PASSWORD`, login is off and a warning is logged.
- To sign everyone out, change `SESSION_SECRET` and restart. Changing
  `APP_PASSWORD` alone does not end existing sessions.
- After 10 wrong passwords from one IP (or 100 across all IPs) sign-in is
  blocked for 15 minutes. Already signed-in users are not affected.

## 5. Behind a reverse proxy / HTTPS

Put nginx, Caddy, or your platform's load balancer in front of the frontend
port only, and terminate TLS there. Research runs can take several minutes, so
raise the proxy's read timeout (for example `proxy_read_timeout 600s;` in nginx).

Set `TRUST_PROXY=1` (one proxy hop) so the frontend sees real client IPs for
the sign-in attempt limit and marks cookies `Secure` over HTTPS. Leave it
`false` when nothing sits in front of the frontend.

## Operational notes

- **Single backend worker.** Run state is held in memory and storage is a local
  SQLite file, so keep `GUNICORN_WORKERS=1` and scale with `GUNICORN_THREADS`.
  Running several backend replicas would need a shared database first.
- **Timeouts.** `GUNICORN_TIMEOUT` (backend) and `PROXY_TIMEOUT_MS` (frontend)
  both default to 10 minutes.
- **Health checks.** `GET /healthz` on either service is a cheap liveness probe.
  `GET /api/status` also checks the LLM provider and is slower.
- **CORS.** Only needed if another site calls the backend directly; list those
  origins in `CORS_ORIGINS`.
- **Image size.** The backend image includes Chromium for Crawl4AI, so expect
  roughly 1.5-2 GB.

## Pre-deploy checklist

- [ ] `.env` filled in on the server, with `FLASK_SECRET_KEY`, `APP_PASSWORD` and `SESSION_SECRET` set
- [ ] CI green (tests + both Docker image builds)
- [ ] `curl http://<server>:5001/healthz` and `curl http://<server>:5001/api/status` respond
- [ ] Sign-in works, and `/api/status` returns 401 when signed out
- [ ] A test query completes through the UI
- [ ] Backup plan for the `trustwise-data` volume
