"""Paths and fund constants. Override paths with env vars (tests point them at fixtures)."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

PRICES_PATH = Path(os.getenv("PRICES_PATH", ROOT / "data/cache/prices.parquet"))
PORTFOLIO_PATH = Path(os.getenv("PORTFOLIO_PATH", ROOT / "data/seed/portfolio.csv"))
LIMITS_PATH = Path(os.getenv("LIMITS_PATH", ROOT / "config/limits.yaml"))
FACTORS_PATH = Path(os.getenv("FACTORS_PATH", ROOT / "config/factors.yaml"))
SCENARIOS_PATH = Path(os.getenv("SCENARIOS_PATH", ROOT / "config/scenarios.yaml"))
SECURITIES_PATH = Path(os.getenv("SECURITIES_PATH", ROOT / "data/seed/securities.csv"))
# Editable working portfolio (gitignored). Absent = use the seed portfolio unchanged.
PORTFOLIO_STORE_PATH = Path(os.getenv("PORTFOLIO_STORE_PATH", ROOT / "data/portfolio.json"))
# Metadata for tickers added from the UI (looked up via yfinance on add); lives beside the cache.
SECURITIES_EXTRA_PATH = Path(os.getenv("SECURITIES_EXTRA_PATH", ROOT / "data/cache/securities_extra.json"))
# Long history (2007+) for historical stress replay; separate so the main cache stays small.
HISTORY_PATH = Path(os.getenv("HISTORY_PATH", ROOT / "data/cache/prices_history.parquet"))
HISTORY_START = "2007-01-01"

# Same fund identity and NAV as fund_monitor_tab.py.
FUND_NAME = "Cornell Capital Partners · Global Equity Long/Short (fictional)"
FUND_NAV = 500_000_000.0
BENCHMARK = "SPY"
HISTORY_YEARS = 2
CORS_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"]

# Natural-language scenarios (Phase 4): any OpenAI-compatible chat server. Default: local Ollama + Llama 3.2 3B.
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "llama3.2:3b")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")  # sent as a bearer token only if set
LLM_TIMEOUT_S = float(os.getenv("LLM_TIMEOUT_S", "60"))
