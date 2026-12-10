# Deploying TrustWise

In production TrustWise runs as four containers on one server:

| Service | What it is | Public? |
|---|---|---|
| `caddy` | HTTPS front door: gets and renews certificates automatically | Yes (ports 80, 443) |
| `frontend` | Node/Express: serves the UI and proxies `/api/*` to the backend | No |
| `backend` | Flask API and research pipeline (gunicorn, Chromium crawler) | No |
| `freellmapi` | [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi), the LLM gateway used for plans and summaries | No (dashboard via SSH tunnel) |

`setup/docker-compose.yml` defines the app. `setup/docker-compose.prod.yml` adds
FreeLLMAPI and Caddy for a real server. `scripts/deploy.sh` runs both together.

## Where to host

**Use AWS: one EC2 or Lightsail server.** TrustWise needs long-running
containers, research runs that take minutes, a headless browser, and a disk
for its SQLite database and FreeLLMAPI's keys.

**Vercel won't work.** It runs static sites and short serverless functions, with
no Docker, no persistent disk and a cap on how long requests can run. The same
applies to AWS App Runner and Lambda. Managed container services such as ECS
Fargate can work, but they need a shared database and more setup for no benefit
at this scale.

## Deploy on AWS

### 1. Create the server

Either option works. Lightsail is simpler; EC2 is more flexible.

- **Lightsail:** create an instance with the **Ubuntu 24.04** blueprint and the
  **4 GB RAM** plan. Attach a **static IP**. Under *Networking*, allow
  **HTTPS (443)** alongside the default SSH (22) and HTTP (80).
- **EC2:** launch **Ubuntu 24.04** on a **t3.medium** (4 GB RAM) with a 30 GB
  gp3 disk, and attach an **Elastic IP**. In the security group, allow inbound
  **22** (your IP only), **80** and **443** (anywhere).

Don't open ports 3001, 5000 or 5001. Those stay private.

Less than 4 GB RAM is not recommended: Chromium, the image build and FreeLLMAPI
together need the headroom.

### 2. Point your domain at it

At your DNS provider, create an **A record** for your domain (for example
`trustwise.example.com`) pointing at the server's static IP. Caddy needs this to
get the HTTPS certificate.

### 3. Install Docker

```bash
ssh ubuntu@<server-ip>
git clone https://github.com/AnushkGG/TrustWise.git
cd TrustWise
bash scripts/aws-bootstrap.sh
exit   # log back in so docker works without sudo
```

### 4. Bring your FreeLLMAPI data

This copies your provider keys and FreeLLMAPI API key from your computer, so
nothing has to be re-entered. On your computer (PowerShell, in a folder of your choice):

```powershell
docker run --rm -v freellmapi_freellmapi-data:/data -v ${PWD}:/backup alpine tar czf /backup/freellmapi-data.tgz -C /data .
scp freellmapi-data.tgz ubuntu@<server-ip>:~/TrustWise/
```

On the server:

```bash
cd ~/TrustWise
docker volume create setup_freellmapi-data
docker run --rm -v setup_freellmapi-data:/data -v "$PWD":/backup alpine tar xzf /backup/freellmapi-data.tgz -C /data
rm freellmapi-data.tgz
```

Delete the `.tgz` on your computer too: it holds your (encrypted) provider keys.

*Starting fresh instead?* Skip this step, deploy, then open the FreeLLMAPI
dashboard (see below), add your provider keys, create an API key, put it in
`.env` as `FREELLMAPI_API_KEY`, and run `scripts/deploy.sh` again.

### 5. Configure

```bash
cp setup/.env.example .env
nano .env
```

Set:

- `DOMAIN`: your domain from step 2.
- `FREELLMAPI_ENCRYPTION_KEY`: the `ENCRYPTION_KEY` from your FreeLLMAPI
  install's `.env`. It must match, or the copied keys can't be decrypted.
- `FREELLMAPI_API_KEY`: the same key you use locally.
- `FLASK_SECRET_KEY`: `python3 -c "import secrets;print(secrets.token_hex(32))"`
- `OPENALEX_MAILTO`: a real contact address for the OpenAlex polite pool.

You don't need to set `FREELLMAPI_BASE_URL` or `ALLOW_MOCK_FALLBACK`. The
production setup points the backend at the bundled FreeLLMAPI and turns mock
fallback off, so an outage shows as an error instead of template results.

### 6. Start it

```bash
bash scripts/deploy.sh
```

The first build takes several minutes. Then open `https://<your-domain>`. The
status pill in the top right should show `freellmapi · <model>` with a green dot.

### Updating

Push your changes to GitHub, then on the server:

```bash
cd ~/TrustWise && bash scripts/deploy.sh
```

It pulls the latest code, rebuilds and restarts. Data volumes are kept.

## Running it

- **FreeLLMAPI dashboard:** it's only reachable from the server itself. From
  your computer run `ssh -L 3001:localhost:3001 ubuntu@<server-ip>`, then open
  `http://localhost:3001`.
- **Logs:** `docker compose --env-file .env -f setup/docker-compose.yml -f setup/docker-compose.prod.yml logs -f backend`
- **Status:** `docker compose --env-file .env -f setup/docker-compose.yml -f setup/docker-compose.prod.yml ps`
- **Backups:** everything that matters is in the `setup_trustwise-data` and
  `setup_freellmapi-data` volumes. The easiest backup is automatic snapshots of
  the whole server (Lightsail: *Snapshots*; EC2: Data Lifecycle Manager for the volume).
- **If FreeLLMAPI is down:** the status pill turns red, and queries fail with
  "The AI service (FreeLLMAPI) is unavailable".

## Access

There is no login. Anyone with the URL can run queries, which use your
FreeLLMAPI quota, so keep the URL private.

## Running locally

With FreeLLMAPI already running on your computer (port 3001):

```bash
cp setup/.env.example .env   # set FREELLMAPI_API_KEY
docker compose -f setup/docker-compose.yml up -d --build
```

Open `http://localhost:5001`. Containers reach your FreeLLMAPI through
`host.docker.internal:3001`.

For live code reloading (source mounted, Flask debug server, backend on :5000):

```bash
docker compose -f setup/docker-compose.yml -f setup/docker-compose.dev.yml up --build
```

Without Docker: `python legacy/app.py` for the backend, and
`cd frontend && npm ci && npm start` for the UI on :5001.

## Operational notes

- **One server.** Run state is held in memory and storage is a local SQLite
  file, so keep `GUNICORN_WORKERS=1` and scale with `GUNICORN_THREADS` or a
  bigger server. Several backend replicas would need a shared database first.
- **Timeouts.** `GUNICORN_TIMEOUT` (backend) and `PROXY_TIMEOUT_MS` (frontend)
  both default to 10 minutes. Caddy applies no proxy timeout.
- **Health checks.** `GET /healthz` on the backend and frontend is a cheap
  liveness probe. `GET /api/status` also checks that FreeLLMAPI is reachable.
- **Image size.** The backend image includes Chromium, so expect roughly
  1.5-2 GB. Keep about 10 GB of disk free for rebuilds.

## Pre-deploy checklist

- [ ] Server has 4 GB RAM; only ports 22, 80 and 443 are open
- [ ] Domain's A record points at the server's static IP
- [ ] `.env` has `DOMAIN`, `FREELLMAPI_ENCRYPTION_KEY`, `FREELLMAPI_API_KEY`, `FLASK_SECRET_KEY`
- [ ] FreeLLMAPI data copied, or provider keys added in its dashboard
- [ ] CI green on `main`
- [ ] `https://<domain>` loads, the status pill is green, and a test query completes
- [ ] Server snapshots turned on
