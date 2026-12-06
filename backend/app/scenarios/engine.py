"""Scenario P&L. Pure functions: arrays and frames in, dataclasses out. No network, files or globals.

Per-position return r_i, in order of precedence:
  1. asset shock (historical replay: the position's actual or proxied return over the window),
  2. sector shock (the position's sector is shocked: that shock is its whole return),
  3. factor path: Σ_k β_ik · shock_k over non-rates factors, plus a rates term:
       bond proxies (duration known):  −D_i · Δy          (their Rates beta is excluded: no double count)
       everything else:                 β_i,Rates · (−D_ratesproxy · Δy)
P&L_i = MV_i · r_i (signed market value, so shorts gain when prices fall).
"""

from collections.abc import Mapping
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from app.risk.limits import LimitCheck, make_check

RATES = "Rates"


@dataclass(frozen=True)
class StressBook:
    """The portfolio as stress inputs. All arrays align to `tickers`."""

    tickers: list[str]
    mv: np.ndarray  # signed market value, USD
    sector: list[str]
    asset_class: list[str]
    duration: np.ndarray  # effective duration for bond proxies, NaN otherwise
    betas: pd.DataFrame  # index tickers, columns factor names (may be empty if no factor shocks needed)
    nav: float
    rates_proxy_duration: float  # duration of the Rates factor's ETF (IEF): converts Δy into a factor return

    def __post_init__(self) -> None:
        n = len(self.tickers)
        assert len(self.mv) == len(self.sector) == len(self.asset_class) == len(self.duration) == n
        if len(self.betas.columns):
            assert list(self.betas.index) == list(self.tickers), "betas must align to tickers"


@dataclass(frozen=True)
class ScenarioResult:
    positions: (
        pd.DataFrame
    )  # index ticker: mv, ret, pnl, pnl_pct_nav, source, proxied, note, sector, asset_class
    total_pnl: float
    nav: float
    post_nav: float
    by_sector: pd.Series
    by_asset_class: pd.Series
    long_pnl: float
    short_pnl: float
    warnings: list[str] = field(default_factory=list)

    @property
    def total_pct_nav(self) -> float:
        return self.total_pnl / self.nav


def position_returns(
    book: StressBook,
    factor_shocks: Mapping[str, float],
    *,
    rates_bp: float = 0.0,
    sector_shocks: Mapping[str, float] | None = None,
    asset_shocks: Mapping[str, float] | None = None,
) -> tuple[np.ndarray, list[str]]:
    """Return per position and which rule produced it ('asset' | 'sector' | 'factor')."""
    n = len(book.tickers)
    unknown = set(factor_shocks) - set(book.betas.columns) - {RATES}
    if unknown:
        raise ValueError(f"Unknown factors: {sorted(unknown)}")
    if RATES in factor_shocks:
        raise ValueError("Give rate shocks as rates_bp (basis points), not as a Rates factor return.")
    r = np.zeros(n)
    if factor_shocks:
        ks = list(factor_shocks)
        r = r + book.betas[ks].to_numpy() @ np.array([factor_shocks[k] for k in ks], dtype=float)
    if rates_bp:
        dy = rates_bp / 10_000.0
        bond = np.isfinite(book.duration)
        rates_beta = book.betas[RATES].to_numpy() if RATES in book.betas.columns else np.zeros(n)
        if not bond.all() and RATES not in book.betas.columns:
            raise ValueError("A rates shock needs Rates betas for non-bond positions.")
        r = r + np.where(
            bond, -np.nan_to_num(book.duration) * dy, rates_beta * (-book.rates_proxy_duration * dy)
        )
    source = ["factor"] * n
    sector_shocks = sector_shocks or {}
    asset_shocks = asset_shocks or {}
    for i, (t, s) in enumerate(zip(book.tickers, book.sector, strict=True)):
        if t in asset_shocks:
            r[i], source[i] = float(asset_shocks[t]), "asset"
        elif s in sector_shocks:
            r[i], source[i] = float(sector_shocks[s]), "sector"
    return r, source


def apply_shock(
    book: StressBook,
    factor_shocks: Mapping[str, float],
    asset_shocks: Mapping[str, float] | None = None,
    *,
    rates_bp: float = 0.0,
    sector_shocks: Mapping[str, float] | None = None,
    proxied: Mapping[str, str] | None = None,
) -> ScenarioResult:
    """P&L of `book` under the shocks. `proxied` maps ticker → note for positions whose asset shock is a proxy."""
    r, source = position_returns(
        book, factor_shocks, rates_bp=rates_bp, sector_shocks=sector_shocks, asset_shocks=asset_shocks
    )
    proxied = proxied or {}
    pnl = book.mv * r
    pos = pd.DataFrame(
        {
            "mv": book.mv,
            "ret": r,
            "pnl": pnl,
            "pnl_pct_nav": pnl / book.nav,
            "source": source,
            "proxied": [t in proxied for t in book.tickers],
            "note": [proxied.get(t) for t in book.tickers],
            "sector": book.sector,
            "asset_class": book.asset_class,
        },
        index=pd.Index(book.tickers, name="ticker"),
    )
    total = float(pnl.sum())
    return ScenarioResult(
        positions=pos,
        total_pnl=total,
        nav=book.nav,
        post_nav=book.nav + total,
        by_sector=pos.groupby("sector")["pnl"].sum(),
        by_asset_class=pos.groupby("asset_class")["pnl"].sum(),
        long_pnl=float(pnl[book.mv > 0].sum()),
        short_pnl=float(pnl[book.mv < 0].sum()),
    )


def post_stress_limits(
    result: ScenarioResult,
    limits: Mapping[str, float],
    warn_at: float,
    non_gics: list[str],
) -> list[LimitCheck]:
    """Gross, net, single-name and sector limits on post-stress weights (MV·(1+r) / post-stress NAV)."""
    p = result.positions
    w = p["mv"] * (1 + p["ret"]) / result.post_nav
    checks = [
        make_check(
            "gross_exposure_max", "portfolio", float(w.abs().sum()), limits["gross_exposure_max"], warn_at
        ),
        make_check("net_exposure_max", "portfolio", float(w.sum()), limits["net_exposure_max"], warn_at),
    ]
    for t in p.index[p["asset_class"] == "equity"]:
        checks.append(
            make_check(
                "single_name_max_abs_weight",
                f"position:{t}",
                abs(w[t]),
                limits["single_name_max_abs_weight"],
                warn_at,
            )
        )
    by = pd.DataFrame({"w": w, "sector": p["sector"]})
    gross = by["w"].abs().groupby(by["sector"]).sum()
    net = by.groupby("sector")["w"].sum()
    for s in gross.index.difference(non_gics):
        checks.append(
            make_check(
                "sector_max_gross", f"sector:{s}", float(gross[s]), limits["sector_max_gross"], warn_at
            )
        )
        checks.append(
            make_check("sector_max_net", f"sector:{s}", abs(float(net[s])), limits["sector_max_net"], warn_at)
        )
    checks.sort(key=lambda c: c.utilization, reverse=True)
    return checks
