.PHONY: install build run dev test docker-build docker-run docker-up docker-down clean

# ── Local development ──────────────────────────────────────────────────────────

install:
	@echo "→ Installing Python dependencies..."
	pip install -r backend/requirements.txt
	@echo "→ Installing frontend dependencies..."
	cd frontend && npm install
	@echo "✓ Done. Run 'make build' then 'make run'."

build:
	@echo "→ Building frontend..."
	cd frontend && npm run build
	@echo "✓ Frontend built into frontend/dist/"

run:
	@echo "→ Starting LifeSim on http://localhost:8000"
	OLLAMA_BASE_URL=$${OLLAMA_BASE_URL:-http://localhost:11434} \
	  cd backend && uvicorn main:app --host 0.0.0.0 --port 8000

# Hot-reload dev mode (runs backend + frontend dev server separately)
dev:
	@echo "→ Starting backend with reload on :8000"
	@echo "→ Starting frontend dev server on :5173"
	@trap 'kill 0' EXIT; \
	  (cd backend && OLLAMA_BASE_URL=$${OLLAMA_BASE_URL:-http://localhost:11434} \
	    uvicorn main:app --host 0.0.0.0 --port 8000 --reload) & \
	  (cd frontend && npm run dev) & \
	  wait

test:
	@echo "→ Running backend test suite..."
	cd backend && python3 -m pytest tests/ -v

# ── Docker ────────────────────────────────────────────────────────────────────

docker-build:
	@echo "→ Building Docker image..."
	docker build -t lifesim:latest .
	@echo "✓ Image built: lifesim:latest"

docker-run:
	@echo "→ Running container on http://localhost:8000"
	docker run --rm -p 8000:8000 \
	  -e OLLAMA_BASE_URL=$${OLLAMA_BASE_URL:-http://host.docker.internal:11434} \
	  -v lifesim-saves:/app/backend/saves \
	  lifesim:latest

docker-up:
	@echo "→ Starting with docker compose..."
	docker compose up --build

docker-down:
	docker compose down

# ── Public repo sync ──────────────────────────────────────────────────────────

sync-public:
	@echo "→ Syncing to ../lifesim2d/ ..."
	@rsync -av --delete \
	  --exclude='.git/' \
	  --exclude='.claude/' \
	  --exclude='docs/' \
	  --exclude='CONTRIBUTING.md' \
	  --exclude='node_modules/' \
	  --exclude='frontend/dist/' \
	  --exclude='backend/__pycache__/' \
	  --exclude='backend/saves/' \
	  $(CURDIR)/ \
	  $(CURDIR)/../lifesim2d/
	@echo "✓ Sync done. cd ../lifesim2d && git diff to review, then commit and push."

# ── Cleanup ───────────────────────────────────────────────────────────────────

clean:
	rm -rf frontend/dist frontend/node_modules
	find backend -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
	@echo "✓ Cleaned build artifacts"
