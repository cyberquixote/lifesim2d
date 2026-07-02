#!/usr/bin/env bash
set -e
cd "$(dirname "$0")/backend"
# OLLAMA_BASE_URL can be overridden: OLLAMA_BASE_URL=http://other-host:11434 ./run_lifesim.sh
OLLAMA_BASE_URL="${OLLAMA_BASE_URL:-http://localhost:11434}" uvicorn main:app --host 0.0.0.0 --port 8000
