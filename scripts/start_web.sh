#!/bin/bash
# Start TrustWise locally: backend API (:5000) + frontend UI/proxy (:5001).
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PYTHON="${TRUSTWISE_PYTHON:-${PYTHON_EXE:-python3}}"

cd "$ROOT"
"$PYTHON" legacy/app.py &
BACKEND_PID=$!
trap 'kill $BACKEND_PID 2>/dev/null' EXIT

cd "$ROOT/frontend"
[ -d node_modules ] || npm ci
echo "Open http://localhost:5001  (Ctrl+C to stop)"
npm start
