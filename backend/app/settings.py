"""Paths and fund constants. Override paths with env vars (tests point them at fixtures)."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

PRICES_PATH = Path(os.getenv("PRICES_PATH", ROOT / "data/cache/prices.parquet"))
PORTFOLIO_PATH = Path(os.getenv("PORTFOLIO_PATH", ROOT / "data/seed/portfolio.csv"))
LIMITS_PATH = Path(os.getenv("LIMITS_PATH", ROOT / "config/limits.yaml"))
FACTORS_PATH = Path(os.getenv("FACTORS_PATH", ROOT / "config/factors.yaml"))

# Same fund identity and NAV as fund_monitor_tab.py.
FUND_NAME = "Cornell Capital Partners · Global Equity Long/Short (fictional)"
FUND_NAV = 500_000_000.0
BENCHMARK = "SPY"
HISTORY_YEARS = 2
CORS_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"]
