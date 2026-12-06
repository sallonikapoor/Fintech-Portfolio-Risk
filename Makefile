# Portfolio Risk Room: lean API (backend/) + Next.js dashboard (frontend/).
# The Streamlit app (app.py) is unchanged: run it with `streamlit run app.py`.
.PHONY: install data data-history api web types dev test lint

install:  ## backend deps (uv) + frontend deps (pnpm)
	cd backend && uv sync
	cd frontend && pnpm install

data:  ## download ~2y of daily prices into data/cache/prices.parquet (network)
	cd backend && uv run python -m app.data.cli

data-history:  ## download daily prices since 2007 into data/cache/prices_history.parquet for stress replays (network)
	cd backend && uv run python -m app.data.cli --full-history

api:  ## FastAPI on http://localhost:8000
	cd backend && uv run fastapi dev app/main.py --port 8000

web:  ## Next.js on http://localhost:3000
	cd frontend && pnpm dev

types:  ## regenerate frontend/lib/api/schema.d.ts from the API's OpenAPI document
	cd backend && uv run python -c "import json; from app.main import app; print(json.dumps(app.openapi()))" > ../frontend/lib/api/openapi.json
	cd frontend && pnpm exec openapi-typescript lib/api/openapi.json -o lib/api/schema.d.ts

dev:  ## API + web together
	$(MAKE) -j2 api web

test:  ## backend pytest (+ frontend vitest when present)
	cd backend && uv run pytest -q
	@if [ -f frontend/package.json ]; then cd frontend && pnpm test; fi

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
	@if [ -f frontend/package.json ]; then cd frontend && pnpm lint && pnpm typecheck; fi
