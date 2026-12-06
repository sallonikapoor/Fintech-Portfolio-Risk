"""Stress orchestration: presets, building the stress book from the snapshot, running scenarios. No network."""

from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal

import numpy as np
import pandas as pd

from app import settings
from app.data import market_data, portfolio_store
from app.risk import metrics as mt
from app.risk.limits import LimitCheck
from app.scenarios import ScenarioResult, StressBook, apply_shock, post_stress_limits
from app.scenarios.engine import RATES
from app.scenarios.replay import replay_returns
from app.services import analytics as an

GICS_SECTORS = [
    "Communication Services",
    "Consumer Discretionary",
    "Consumer Staples",
    "Energy",
    "Financials",
    "Health Care",
    "Industrials",
    "Information Technology",
    "Materials",
    "Real Estate",
    "Utilities",
]
MAX_RATES_BP = 1000.0


class StressInvalid(Exception):
    """The scenario is malformed (unknown factor/sector, out-of-range shock, unknown preset)."""


@dataclass(frozen=True)
class ScenarioSpec:
    id: str
    name: str
    type: Literal["hypothetical", "historical", "custom"]
    description: str = ""
    factor_shocks: dict[str, float] = field(default_factory=dict)
    rates_bp: float = 0.0
    sector_shocks: dict[str, float] = field(default_factory=dict)
    start: date | None = None
    end: date | None = None


@dataclass
class StressRun:
    spec: ScenarioSpec
    result: ScenarioResult
    limits: list[LimitCheck]
    warnings: list[str]
    as_of: date


def _spec(d: dict[str, Any]) -> ScenarioSpec:
    def day(v: Any) -> date | None:
        return None if v is None else pd.Timestamp(v).date()

    return ScenarioSpec(
        id=str(d["id"]),
        name=str(d["name"]),
        type=d["type"],
        description=str(d.get("description", "")),
        factor_shocks={str(k): float(v) for k, v in (d.get("factor_shocks") or {}).items()},
        rates_bp=float(d.get("rates_bp", 0.0)),
        sector_shocks={str(k): float(v) for k, v in (d.get("sector_shocks") or {}).items()},
        start=day(d.get("start")),
        end=day(d.get("end")),
    )


def presets() -> list[ScenarioSpec]:
    return [_spec(d) for d in an.load_yaml(settings.SCENARIOS_PATH)["scenarios"]]


def preset(scenario_id: str) -> ScenarioSpec:
    for p in presets():
        if p.id == scenario_id:
            return p
    raise StressInvalid(f"Unknown scenario '{scenario_id}'. See GET /api/stress/scenarios.")


def shockable_factors() -> list[str]:
    """Factor names that take a return shock (Rates is shocked in bp instead)."""
    return [f["name"] for f in an.load_yaml(settings.FACTORS_PATH)["factors"] if f["name"] != RATES]


def rates_proxy_duration() -> tuple[str, float | None]:
    spec = next((f for f in an.load_yaml(settings.FACTORS_PATH)["factors"] if f["name"] == RATES), None)
    if spec is None:
        return "", None
    return str(spec["long"]), portfolio_store.duration_of(
        portfolio_store.securities_master(), str(spec["long"])
    )


def known_sectors() -> list[str]:
    master = portfolio_store.securities_master()
    return sorted(set(GICS_SECTORS) | set(master["sector"].dropna().astype(str)))


def validate(spec: ScenarioSpec) -> None:
    errors = []
    factors = set(shockable_factors())
    for k, v in spec.factor_shocks.items():
        if k not in factors:
            errors.append(f"Unknown factor '{k}' (choose from {sorted(factors)}; rates go in rates_bp).")
        elif not (np.isfinite(v) and -1.0 <= v <= 5.0):
            errors.append(f"Factor shock {k} = {v} is out of range (−100% to +500%).")
    sectors = set(known_sectors())
    for k, v in spec.sector_shocks.items():
        if k not in sectors:
            errors.append(f"Unknown sector '{k}'.")
        elif not (np.isfinite(v) and -1.0 <= v <= 5.0):
            errors.append(f"Sector shock {k} = {v} is out of range (−100% to +500%).")
    if not (np.isfinite(spec.rates_bp) and abs(spec.rates_bp) <= MAX_RATES_BP):
        errors.append(f"Rates shock must be within ±{MAX_RATES_BP:.0f} bp.")
    if errors:
        raise StressInvalid("; ".join(errors))


def stress_book(s: an.AnalyticsSnapshot) -> StressBook:
    h = s.holdings
    master = portfolio_store.securities_master()
    fm = s.factor_model
    betas = (
        pd.DataFrame(fm.B, index=s.tickers, columns=fm.names)
        if fm is not None
        else pd.DataFrame(index=s.tickers)
    )
    dur = np.array([portfolio_store.duration_of(master, t) or np.nan for t in s.tickers], dtype=float)
    _, d_rates = rates_proxy_duration()
    return StressBook(
        tickers=s.tickers,
        mv=h["market_value"].to_numpy(dtype=float),
        sector=h["sector"].astype(str).tolist(),
        asset_class=h["asset_class"].astype(str).tolist(),
        duration=dur,
        betas=betas,
        nav=s.nav,
        rates_proxy_duration=float(d_rates) if d_rates else np.nan,
    )


def _hypothetical(
    spec: ScenarioSpec, book: StressBook, s: an.AnalyticsSnapshot
) -> tuple[ScenarioResult, list[str]]:
    warnings: list[str] = []
    needs_betas = bool(spec.factor_shocks) or (spec.rates_bp != 0 and not np.isfinite(book.duration).all())
    if needs_betas and s.factor_model is None:
        raise an.DataUnavailable(
            "Factor betas are unavailable (factor ETF prices missing), so factor shocks can't run."
        )
    if spec.rates_bp and not np.isfinite(book.rates_proxy_duration):
        raise an.DataUnavailable(
            "No duration for the Rates factor ETF in securities.csv; rate shocks can't run."
        )
    res = apply_shock(book, spec.factor_shocks, rates_bp=spec.rates_bp, sector_shocks=spec.sector_shocks)
    if spec.sector_shocks:
        shocked = ", ".join(spec.sector_shocks)
        if spec.factor_shocks or spec.rates_bp:
            warnings.append(
                f"Positions in {shocked} take the sector shock as their whole return. Other positions move only "
                "through the factor shocks you set (their betas)."
            )
        else:
            warnings.append(
                f"Only positions in {shocked} are shocked. Other sectors are unchanged because no Market or other "
                "factor shock is set."
            )
    if spec.rates_bp:
        bonds = [f"{t} {d:g}" for t, d in zip(book.tickers, book.duration, strict=True) if np.isfinite(d)]
        if bonds:
            warnings.append(
                "Rates shock applied to bond ETF proxies through duration (−D × Δy; their Rates beta is excluded): "
                + ", ".join(bonds)
                + "."
            )
    if (res.positions["sector"] == "Unknown").any():
        warnings.append("Some positions have sector Unknown; sector shocks cannot reach them.")
    return res, warnings


_history: dict[str, Any] = {}


def _history_prices() -> pd.DataFrame:
    """Adjusted closes from the full-history cache, memoised by file mtime. No network."""
    path = settings.HISTORY_PATH
    if not path.exists():
        raise an.DataUnavailable(
            "Historical replay needs the full-history price cache, which hasn't been downloaded. "
            "Run `make data-history` (daily prices since 2007, network)."
        )
    key = f"{path}:{path.stat().st_mtime_ns}"
    if _history.get("key") != key:
        _history.update(key=key, px=market_data.load_prices(path).adj_close)
    return _history["px"]


def _historical(
    spec: ScenarioSpec, book: StressBook, s: an.AnalyticsSnapshot
) -> tuple[ScenarioResult, list[str]]:
    if spec.start is None or spec.end is None:
        raise StressInvalid(f"Historical scenario '{spec.id}' needs start and end dates.")
    bench = settings.BENCHMARK
    r_m = s.rets[bench]
    betas = pd.Series({t: mt.beta_to(s.rets[t], r_m, 252) for t in book.tickers})
    try:
        rp = replay_returns(_history_prices(), book.tickers, bench, spec.start, spec.end, betas)
    except ValueError as e:
        raise an.DataUnavailable(str(e)) from e
    res = apply_shock(book, {}, rp.returns, proxied=rp.proxied)
    warnings = [
        (
            f"Replay {rp.t0} → {rp.t1}: each position takes its actual total return (adjusted close) over the "
            f"window, applied to today's holdings. {bench} returned {rp.benchmark_return:+.1%}."
        )
    ]
    if rp.proxied:
        warnings.append(
            f"{len(rp.proxied)} position(s) proxied (no price history for the window): {', '.join(rp.proxied)}. "
            f"Estimated as beta to {bench} (current 252-day window) × {bench}'s return."
        )
    return res, warnings


def run(spec: ScenarioSpec) -> StressRun:
    validate(spec)
    s = an.get_snapshot()
    book = stress_book(s)
    if spec.type == "historical":
        res, warnings = _historical(spec, book, s)
    else:
        res, warnings = _hypothetical(spec, book, s)
    L = s.limits_cfg["limits"]
    checks = post_stress_limits(res, L, float(s.limits_cfg["warning_threshold"]), an.NON_GICS)
    return StressRun(spec, res, checks, warnings + list(s.warnings), s.as_of)
