# TrustWise Quick Start (Web)

## Prerequisites

- Complete Python setup first (`pip install -r requirements.txt`).
- Node.js 18+.

## Start Web App (Recommended: Docker)

```bash
copy setup\.env.example .env
# Edit .env and set your LLM provider keys

docker compose -f setup/docker-compose.yml up --build
```
Open `http://localhost:5001`. Production details: [DEPLOYMENT.md](DEPLOYMENT.md).

## Start Web App (Native)

```bash
python legacy/app.py          # backend API on :5000
cd frontend && npm ci && npm start   # UI on :5001, proxies /api to :5000
```

Open `http://127.0.0.1:5001` (override with `PORT` / `BACKEND_URL`; see `frontend/server.js`).

## Optional Launch Scripts

- Windows: `scripts/start_web.bat`
- Linux/macOS: `scripts/start_web.sh`

## API Smoke Checks

```bash
curl http://127.0.0.1:5001/api/status
curl http://127.0.0.1:5001/api/plans
```

Bridge smoke:

```bash
echo '{"action":"status"}' | python api_bridge.py
```

## Notes

- The Express server delegates execution to `api_bridge.py`.
- Set `PYTHON_EXE` or `TRUSTWISE_PYTHON` when PATH points to the wrong Python interpreter.
- Planning and summaries use FreeLLMAPI. Set `FREELLMAPI_API_KEY` in `.env` (never commit it). With `ALLOW_MOCK_FALLBACK=true`, the planner uses a synthetic mock plan when FreeLLMAPI is unavailable; keep it `false` in production so failures are visible.
- After a submit, inspect `execution` and `results` in the JSON response; for empty data or errors, use the symptom table in [implementationtest.md](implementationtest.md).

For endpoint details see [FRONTEND.md](FRONTEND.md). CLI-oriented setup is in [QUICKSTART.md](QUICKSTART.md).

