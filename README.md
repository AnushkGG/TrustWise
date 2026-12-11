# TrustWise: Trust-First AI Intelligence Pipeline

TrustWise is a professional-grade research engine that converts natural language queries into verifiable technology intelligence. Unlike standard LLM chat interfaces, TrustWise enforces a **Zero-Trust** validation layer, ensuring every insight is backed by academic-grade or reputable web sources.

---

## 🚀 Key Features

- **Strategic Planning**: Decomposes complex queries into multi-step research missions.
- **Academic Fanout**: Concurrent retrieval from 10+ sources (OpenAlex, Semantic Scholar, arXiv, etc.).
- **Zero-Trust Validation**: Proprietary scoring based on domain authority, relevance, and content integrity.
- **RAG Synthesis**: Insight generation with inline citations and "Consensus Discovery" across providers.
- **Privacy-First**: Local SQLite persistence and query caching; no third-party data tracking.
- **Docker-First**: One-command deployment via Docker Compose.

---

## 🏗️ System Architecture & Process Flow

TrustWise operates as a 7-stage linear pipeline, coordinated by a Python backend and a TypeScript/Express gateway.

```mermaid
graph TD
  User((User)) -->|Query| WebUI[TypeScript React UI]
  WebUI -->|JSON| Express[Express Server]
  Express -->|stdin| Bridge[api_bridge.py]
  
  subgraph Pipeline [TrustWise Core Pipeline]
    Bridge --> Stage1[1. Orchestration: Plan Generation]
    Stage1 --> Stage2[2. Decomposition: Chunker & Scheduler]
    Stage2 --> Stage3[3. Collection: Multi-Agent Fanout]
    Stage3 --> Stage4[4. Normalization: Cleaner]
    Stage4 --> Stage5[5. Validation: Zero-Trust Scoring]
    Stage5 --> Stage6[6. Persistence: SQLite Storage]
    Stage6 --> Stage7[7. Synthesis: RAG Insights]
  end
  
  Stage7 -->|stdout JSON| Express
  Express -->|Result| WebUI
```

### The 7-Stage Lifecycle

1.  **Orchestration**: The `orchestrator` invokes the LLM (via FreeLLMAPI) to produce a structured JSON execution plan.
2.  **Decomposition**: The `chunker` breaks the plan into actionable tasks, and the `scheduler` routes them to specialized agents.
3.  **Collection**: 
    - **Research Agent**: Queries academic APIs (OpenAlex, Semantic Scholar, Crossref).
    - **Web Agent**: Uses `Crawl4AI` (headless browser) and `DuckDuckGo` for high-signal web scraping.
4.  **Normalization**: The `cleaner` maps diverse source schemas into a unified TrustWise record format.
5.  **Validation**: Every record is scored (0.0 to 1.0). Items below the threshold are dropped.
6.  **Persistence**: Validated items are hashed (for deduplication) and stored in local SQLite.
7.  **Synthesis**: The `insights` generator performs RAG, identifying consensus points across multiple sources.

---

## 📦 Module Reference

### Core Packages

| Module | Core Function | Responsibility |
| :--- | :--- | :--- |
| **`orchestrator`** | `generate_plan()` | Strategic decomposition of user intent into JSON. |
| **`agents`** | `run()` | The execution layer. Handles API fanout and web crawling. |
| **`trust`** | `validate_structured_data()` | The Zero-Trust scoring engine. Filters by domain & proximity. |
| **`insights`** | `generate_insights()` | LLM-driven synthesis with inline citation mapping. |
| **`storage`** | `save_trusted_items()` | SQLite persistence and content-hash deduplication. |
| **`cleaner`** | `normalize_results()` | Transforms raw JSON/Markdown into the unified internal schema. |
| **`utils`** | `Config` / `Logger` | Global environment management and structured audit logging. |

### Entry Points

- **`main.py`**: The CLI entry point for direct pipeline execution.
- **`api_bridge.py`**: The secure JSON-over-stdin interface used by the Express server.

---

## 🛠️ Technology Stack

### Backend (Python 3.11+)
- **LLM**: [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi), an OpenAI-compatible gateway, via the `openai` client.
- **Collection**: `crawl4ai` (Headless Chromium), `duckduckgo_search`, `feedparser`.
- **Infrastructure**: `SQLAlchemy` (SQLite), `python-dotenv`, `requests`.

### Frontend (Node.js 20+)
- **Gateway**: `Express.js` (TypeScript).
- **Runtime**: `Node.js` (Child Process management for the Python bridge).
- **UI**: Vanilla TypeScript/HTML5 with a focused CSS design system.

---

## 🚦 Operational Guide

### Quick Start (Recommended: Automated)

TrustWise provides automated setup scripts for all platforms.

#### Windows (PowerShell)
```powershell
.\setup\setup.ps1
```

#### Linux/macOS (Bash)
```bash
bash setup/setup.sh
```

### Docker Deployment
```bash
cp setup/.env.example .env   # fill in your LLM provider keys
docker compose -f setup/docker-compose.yml up -d --build
```
Access the dashboard at `http://localhost:5001`. See [DEPLOYMENT.md](DEPLOYMENT.md) for production setup.

### Local Verification
```bash
# Run basic connectivity tests
python test_basic.py

# Run full implementation audit
python scripts/run_implementation_tests.py --ci
```

---

## Using the AI server

TrustWise's LLM calls go to a self-hosted FreeLLMAPI on an AWS EC2 instance
(`freellmapi`, ca-central-1) at a permanent address:
`https://trustwise-llm.duckdns.org/v1`. On every boot the server updates its
DuckDNS record to its new public IP, so the URL never changes and no code or
env var needs editing.

**Start**
1. AWS console → EC2 → Instances → `freellmapi` → **Instance state → Start**.
2. Wait about 1 minute: DuckDNS updates, then HTTPS (Caddy) and FreeLLMAPI come up.
3. TrustWise AI works. Same URL every time.

**Stop when done**: **Instance state → Stop**. TrustWise keeps working
otherwise, but AI calls show "AI server is offline. Start it in AWS..." until
you start the instance again.

**If SSH stops working because your home IP changed**
1. EC2 → Instances → `freellmapi` → **Security** tab → security group `launch-wizard-1`.
2. **Edit inbound rules** → the SSH (port 22) rule → Source: **My IP** → **Save rules**.
3. Leave the HTTP (80) and HTTPS (443) rules as they are. Never set SSH to `0.0.0.0/0`.

The HTTPS endpoint does not need your IP. It works from anywhere and is
protected by the FreeLLMAPI API key. The dashboard is not public: open it
through a tunnel, `ssh -L 3001:127.0.0.1:3001 ubuntu@<current-ip>`, then
browse to `http://localhost:3001`.

**Monthly cost** (approximate on-demand prices, ca-central-1)
- **Always, even when stopped:** the EBS disk, about $0.09 per GB-month (an 8 GB disk is about $0.70/month).
- **Only while running:** t3.small compute (about $0.023/hour) plus the public IPv4 address ($0.005/hour). 40 hours a month is about $1.10.
- **Free:** DuckDNS, Let's Encrypt certificates, Caddy. No Elastic IP, load balancer or NAT gateway is used.

## Frontend demo on Vercel

The frontend can be deployed on its own as a static portfolio demo, with no backend.
In demo mode it never calls the API: runs show sample results from
`frontend/public/demo/sample-results.json` and the navbar shows a "Demo — sample data" badge.

Demo mode is on when `DEMO_MODE=true`, or when `BACKEND_URL` is not set at build time.

**Deploy:**

1. On [vercel.com/new](https://vercel.com/new), import this GitHub repository.
2. Set **Root Directory** to `frontend`. Everything else comes from `frontend/vercel.json`
   (no framework, build command `node scripts/build-config.js`, output directory `public`).
3. Optionally add the environment variable `DEMO_MODE=true` to make the choice explicit.
4. Deploy.

**Try demo mode locally:**

```bash
cd frontend
DEMO_MODE=true npm start                                   # Express server
node scripts/build-config.js && npx serve public           # same static files Vercel serves
```

To point a static deployment at a real backend later, set `BACKEND_URL` (and leave `DEMO_MODE` unset).
The browser then calls that URL directly, so the backend's `CORS_ORIGINS` must include the site's origin.

## 📄 Documentation Index

Explore the detailed sub-documentation for deep dives:
- 🗺️ [Architecture Diagrams](docs/ARCHITECTURE.md)
- 📋 [Product Requirements (PRD)](docs/PRD.md)
- 💼 [Business Requirements (BRD)](docs/BRD.md)
- 🌐 [API Specifications](FRONTEND.md)
- 🛠️ [Implementation Status](IMPLEMENTATION.md)

---

## ⚖️ License
Distributed under the MIT License. See `LICENSE` for more information.
