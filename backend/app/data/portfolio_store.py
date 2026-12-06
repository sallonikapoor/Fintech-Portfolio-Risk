"""File store for the editable working portfolio and the security master. No network.

The seed (data/seed/portfolio.csv) is never modified. While no working portfolio is saved, the
app uses the seed weights exactly as before; saving writes data/portfolio.json (shares are the
source of truth); reset deletes it.
"""

import hashlib
import json
import math
from datetime import UTC, datetime
from typing import Any

import pandas as pd

from app import settings

DEFAULT_VERSION = "default"


def securities_master() -> pd.DataFrame:
    """Known securities: the seed master plus any added from the UI. Index ticker."""
    master = pd.read_csv(settings.SECURITIES_PATH).set_index("ticker")
    extra = load_extra()
    if extra:
        add = pd.DataFrame.from_dict(extra, orient="index")
        master = pd.concat([master, add.loc[~add.index.isin(master.index)]])
    master.index.name = "ticker"
    return master


def load_extra() -> dict[str, dict[str, Any]]:
    p = settings.SECURITIES_EXTRA_PATH
    return json.loads(p.read_text()) if p.exists() else {}


def save_extra(ticker: str, meta: dict[str, Any]) -> None:
    extra = load_extra()
    extra[ticker] = meta
    _atomic_write(settings.SECURITIES_EXTRA_PATH, json.dumps(extra, indent=2, sort_keys=True))


def load_working() -> dict[str, Any] | None:
    p = settings.PORTFOLIO_STORE_PATH
    return json.loads(p.read_text()) if p.exists() else None


def is_custom() -> bool:
    return settings.PORTFOLIO_STORE_PATH.exists()


def holdings_version() -> str:
    p = settings.PORTFOLIO_STORE_PATH
    if not p.exists():
        return DEFAULT_VERSION
    return hashlib.sha256(p.read_bytes()).hexdigest()[:12]


def load_working_versioned() -> tuple[str, dict[str, Any] | None]:
    """(version, document) from ONE read of the file, so a cache key can never describe other content."""
    p = settings.PORTFOLIO_STORE_PATH
    try:
        raw = p.read_bytes()
    except FileNotFoundError:
        return DEFAULT_VERSION, None
    return hashlib.sha256(raw).hexdigest()[:12], json.loads(raw)


def save_working(positions: list[dict[str, Any]], nav: float) -> str:
    """Persist positions [{ticker, side, shares, name, sector, asset_class}]. Returns the new version."""
    doc = {
        "schema": 1,
        "nav": nav,
        "saved_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "positions": positions,
    }
    _atomic_write(settings.PORTFOLIO_STORE_PATH, json.dumps(doc, indent=2))
    return holdings_version()


def reset() -> None:
    settings.PORTFOLIO_STORE_PATH.unlink(missing_ok=True)


def working_fund(doc: dict[str, Any]) -> pd.DataFrame:
    """Working portfolio as a fund frame (index ticker; name, sector, asset_class, side, shares)."""
    rows = doc.get("positions", [])
    cols = ["ticker", "name", "sector", "asset_class", "side", "shares"]
    df = pd.DataFrame(rows, columns=cols).set_index("ticker")
    df["shares"] = df["shares"].astype(float)
    return df


def duration_of(master: pd.DataFrame, ticker: str) -> float | None:
    if ticker not in master.index or "duration" not in master.columns:
        return None
    v = master.loc[ticker, "duration"]
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)


def _atomic_write(path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(text)
    tmp.replace(path)
