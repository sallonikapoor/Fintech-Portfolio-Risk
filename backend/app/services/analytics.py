"""Orchestration: load cache + holdings + config, compute one AnalyticsSnapshot, keep it in memory.

build_snapshot() follows the same steps, in the same order, as render_fund_monitor() in
fund_monitor_tab.py so the numbers reconcile with the Streamlit app.
"""

import threading
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd
import yaml

from app import settings
from app.data import portfolio_store
from app.data.market_data import PriceData, load_prices
from app.risk import contributions as rc
from app.risk import covariance as cv
from app.risk import exposure as ex
from app.risk import metrics as mt
from app.risk.limits import LimitCheck, make_check

Method = Literal["factor", "historical"]
NON_GICS = ["Fixed Income", "Multi-Sector", "Commodities", "Unknown"]
PERIODS = ["1D", "1W", "MTD", "QTD", "YTD", "1Y", "since_start"]
STATUS_RANK = {"ok": 0, "warning": 1, "breach": 2}


class DataUnavailable(Exception):
    """Raised when the cache is missing or cannot support the computation. Never papered over."""


def load_fund(path: Path = settings.PORTFOLIO_PATH) -> pd.DataFrame:
    return pd.read_csv(path).set_index("ticker")


def load_yaml(path: Path) -> dict[str, Any]:
    return yaml.safe_load(path.read_text())


def factor_tickers(factors_cfg: dict[str, Any]) -> list[str]:
    out: list[str] = []
    for f in factors_cfg["factors"]:
        for k in ("long", "minus"):
            if f.get(k) and f[k] not in out:
                out.append(f[k])
    return out


def current_fund() -> pd.DataFrame:
    """The active portfolio: the saved working portfolio (shares) if any, else the seed (weights)."""
    doc = portfolio_store.load_working()
    return load_fund(settings.PORTFOLIO_PATH) if doc is None else portfolio_store.working_fund(doc)


def required_tickers() -> list[str]:
    tickers = set(load_fund().index) | set(current_fund().index)
    return sorted(tickers | set(factor_tickers(load_yaml(settings.FACTORS_PATH))) | {settings.BENCHMARK})


@dataclass
class FactorModel:
    names: list[str]
    B: np.ndarray
    d: np.ndarray
    F: np.ndarray
    decomposition: rc.FactorDecomposition


@dataclass
class AnalyticsSnapshot:
    as_of: date
    last_refresh: str | None
    nav: float
    cash: float
    holdings: pd.DataFrame  # index ticker
    px: pd.DataFrame  # aligned adjusted closes for holdings
    qty: pd.Series  # signed shares, held constant
    rets: pd.DataFrame
    r_p: pd.Series  # constant-weight daily portfolio return (as in Streamlit)
    nav_series: pd.Series  # pro forma NAV, current quantities held constant
    benchmark_px: pd.Series
    covs: dict[str, np.ndarray]
    contributions: dict[str, rc.RiskContribution]
    tracking_error: dict[str, float]  # daily
    default_method: Method
    factor_model: FactorModel | None
    var_hist: dict[str, float]
    var_param: dict[str, float]
    es_975: float
    beta: float
    exposures: dict[str, pd.DataFrame]
    concentration: ex.Concentration
    checks: list[LimitCheck]
    limits_cfg: dict[str, Any]
    warnings: list[str] = field(default_factory=list)
    ewma_lambda: float = 0.94

    @property
    def tickers(self) -> list[str]:
        return list(self.holdings.index)

    def method(self, m: Method | None) -> Method:
        m = m or self.default_method
        if m == "factor" and self.factor_model is None:
            raise DataUnavailable("Factor model unavailable: factor ETF prices are missing from the cache.")
        return m


def build_snapshot(
    prices: PriceData,
    fund: pd.DataFrame,
    limits_cfg: dict[str, Any],
    factors_cfg: dict[str, Any],
    nav: float = settings.FUND_NAV,
) -> AnalyticsSnapshot:
    warnings: list[str] = []
    if fund.empty:
        raise DataUnavailable(
            "The portfolio has no positions. Add one on the Portfolio page or reset to default."
        )
    tick = list(fund.index)
    f_tick = factor_tickers(factors_cfg)
    needed = sorted(set(tick) | set(f_tick))

    px = prices.adj_close.reindex(columns=needed).sort_index().ffill(limit=3)
    bad = px.columns[px.isna().mean() > 0.05].tolist()
    if bad:
        warnings.append(f"Dropped tickers with more than 5% missing data: {bad}")
    px = px.drop(columns=bad).dropna()
    missing = [t for t in tick if t not in px.columns]
    if missing or settings.BENCHMARK not in px.columns or len(px) < 253:
        raise DataUnavailable(
            f"Cannot compute: no usable prices for {missing or [settings.BENCHMARK]} "
            f"or fewer than 253 aligned days ({len(px)}). Run `make data`."
        )
    factor_ok = all(t in px.columns for t in f_tick)
    if not factor_ok:
        warnings.append(
            f"Factor ETF prices unavailable ({[t for t in f_tick if t not in px.columns]}): "
            "factor model is off; using Ledoit-Wolf covariance only."
        )

    p1 = px.iloc[-1][tick]
    if "shares" in fund.columns:  # edited portfolio: shares are the source of truth
        sign = np.where(fund["side"] == "short", -1.0, 1.0)
        w = pd.Series(sign * fund["shares"].astype(float).to_numpy() * p1.to_numpy() / nav, index=tick)
    else:
        w = fund["weight"].astype(float)
    wv = w.to_numpy()
    qty = w * nav / p1  # shares, held constant
    cash = nav - float((qty * p1).sum())

    participation = float(limits_cfg["participation"])
    adv20 = prices.volume.sort_index().reindex(columns=tick).tail(20).mean()
    liq_ok = adv20.notna() & (adv20 > 0)
    if not liq_ok.all():
        warnings.append(
            f"No usable volume data for {list(adv20.index[~liq_ok])}; liquidity not checked for them."
        )
    days_liq = ex.days_to_liquidate(qty, adv20, participation)

    rets = px.pct_change().dropna()
    r_p = pd.Series(rets[tick].to_numpy() @ wv, index=rets.index)  # cash earns 0
    r_m = rets[settings.BENCHMARK]

    R252 = rets[tick].tail(252)
    covs: dict[str, np.ndarray] = {"historical": cv.ledoit_wolf(R252.to_numpy())}
    fm: FactorModel | None = None
    if factor_ok:
        Fr = cv.factor_returns(rets, factors_cfg["factors"]).loc[R252.index]
        B, d = cv.fit_factor_model(R252.to_numpy(), Fr.to_numpy())
        Ff = cv.ewma_cov(Fr.to_numpy(), float(factors_cfg["lambda_ewma"]))
        covs["factor"] = B @ Ff @ B.T + np.diag(d)
        fm = FactorModel(list(Fr.columns), B, d, Ff, rc.factor_decomposition(wv, B, Ff, d))
    default: Method = "factor" if factor_ok else "historical"

    contribs = {m: rc.risk_contributions(wv, c) for m, c in covs.items()}
    wb = np.zeros(len(tick))
    if settings.BENCHMARK in tick:
        wb[tick.index(settings.BENCHMARK)] = 1.0  # benchmark = 100% SPY
        te = {m: rc.tracking_error(wv, c, wb) for m, c in covs.items()}
    else:
        te = {}
        warnings.append("Benchmark is not a holding, so tracking error is not computed.")

    last500 = r_p.tail(500)
    if len(last500) < 500:
        warnings.append(f"Historical VaR uses {len(last500)} days (target 500).")
    var_hist = {"95": mt.hist_var(last500, 0.95), "99": mt.hist_var(last500, 0.99)}
    sigma_d = contribs[default].sigma
    var_param = {"95": mt.parametric_var(sigma_d, 0.95), "99": mt.parametric_var(sigma_d, 0.99)}
    es975 = mt.hist_es(last500, 0.975)
    beta = mt.beta_to(r_p, r_m, 252)

    exposures = {
        "sector": ex.exposure_by_group(w, fund["sector"]),
        "asset_class": ex.exposure_by_group(w, fund["asset_class"]),
    }
    conc = ex.concentration(w)
    gross, net = float(w.abs().sum()), float(w.sum())

    # limit checks: same set and scopes as the Streamlit app
    L, warn = limits_cfg["limits"], float(limits_cfg["warning_threshold"])
    sec = exposures["sector"]
    pctr = contribs[default].pctr
    checks: list[LimitCheck] = []
    for t in fund.index[fund["asset_class"] == "equity"]:  # single-name limit: stocks only
        checks.append(
            make_check(
                "single_name_max_abs_weight",
                f"position:{t}",
                abs(w[t]),
                L["single_name_max_abs_weight"],
                warn,
            )
        )
    for s in sec.index.difference(NON_GICS):
        checks.append(
            make_check("sector_max_gross", f"sector:{s}", sec.loc[s, "gross"], L["sector_max_gross"], warn)
        )
        checks.append(
            make_check("sector_max_net", f"sector:{s}", abs(sec.loc[s, "net"]), L["sector_max_net"], warn)
        )
    for i, t in enumerate(tick):
        checks.append(
            make_check(
                "single_name_max_pctr",
                f"position:{t}",
                max(float(pctr[i]), 0.0),
                L["single_name_max_pctr"],
                warn,
            )
        )
    for t in days_liq.dropna().index:
        checks.append(
            make_check(
                "days_to_liquidate_max", f"position:{t}", float(days_liq[t]), L["days_to_liquidate_max"], warn
            )
        )
    checks += [
        make_check("gross_exposure_max", "portfolio", gross, L["gross_exposure_max"], warn),
        make_check("net_exposure_max", "portfolio", net, L["net_exposure_max"], warn),
        make_check("top10_max_gross_share", "portfolio", conc.top10_share, L["top10_max_gross_share"], warn),
        make_check("var_99_1d_max_pct_nav", "portfolio", var_hist["99"], L["var_99_1d_max_pct_nav"], warn),
        make_check(
            "portfolio_vol_annual_max",
            "portfolio",
            sigma_d * np.sqrt(252),
            L["portfolio_vol_annual_max"],
            warn,
        ),
        make_check("beta_to_spy_max_abs", "portfolio", abs(beta), L["beta_to_spy_max_abs"], warn),
    ]
    checks.sort(key=lambda c: c.utilization, reverse=True)

    pos_status: dict[str, str] = {}
    for c in checks:
        if c.scope.startswith("position:"):
            t = c.scope.split(":", 1)[1]
            if STATUS_RANK[c.status] > STATUS_RANK.get(pos_status.get(t, "ok"), 0):
                pos_status[t] = c.status

    holdings = fund.copy()
    holdings["weight"] = w
    holdings["side"] = np.where(w >= 0, "long", "short")
    holdings["shares"] = qty.abs()
    holdings["price"] = p1
    holdings["market_value"] = qty * p1
    holdings["vol_63d"] = mt.realized_vol(rets[tick], 63)
    holdings["pctr"] = pctr
    holdings["days_to_liquidate"] = days_liq
    holdings["adv20"] = adv20.where(liq_ok)
    holdings["status"] = [pos_status.get(t, "ok") for t in tick]

    nav_series = cash + px[tick] @ qty
    return AnalyticsSnapshot(
        as_of=px.index[-1].date(),
        last_refresh=prices.last_refresh,
        nav=nav,
        cash=cash,
        holdings=holdings,
        px=px[tick],
        qty=qty,
        rets=rets,
        r_p=r_p,
        nav_series=nav_series,
        benchmark_px=px[settings.BENCHMARK],
        covs=covs,
        contributions=contribs,
        tracking_error=te,
        default_method=default,
        factor_model=fm,
        var_hist=var_hist,
        var_param=var_param,
        es_975=es975,
        beta=beta,
        exposures=exposures,
        concentration=conc,
        checks=checks,
        limits_cfg=limits_cfg,
        warnings=warnings,
        ewma_lambda=float(factors_cfg["lambda_ewma"]),
    )


def performance(s: AnalyticsSnapshot, range_: str) -> pd.DataFrame:
    """Pro forma NAV, cumulative return vs benchmark, drawdown and rolling 63d vol over a window."""
    nav = s.nav_series
    vol = mt.rolling_vol(nav.pct_change(), 63)
    t0 = nav.index[0] if range_ == "ALL" else mt.period_start(nav.index, range_)  # type: ignore[arg-type]
    if t0 is None:
        raise DataUnavailable(f"Range {range_} is longer than the cached history.")
    n, b = nav.loc[t0:], s.benchmark_px.loc[t0:]
    return pd.DataFrame(
        {
            "nav": n,
            "cum_return": mt.cumulative_return(n),
            "benchmark_cum_return": mt.cumulative_return(b),
            "drawdown": mt.drawdown(n),
            "rolling_vol_63d": vol.loc[t0:],
        }
    )


PNL_WINDOWS = ["1D", "1W", "MTD", "1M", "3M", "YTD", "1Y", "since_start"]


@dataclass(frozen=True)
class PnlResult:
    t0: pd.Timestamp
    t1: pd.Timestamp
    table: pd.DataFrame  # index ticker: pnl_usd, pnl_pct_nav, weight, pctr, sector, asset_class
    nav0: float
    nav1: float


def pnl(s: AnalyticsSnapshot, window: str, method: Method) -> PnlResult:
    """Ex-post P&L per position over the window, quantities held constant (as in the Streamlit app)."""
    t0 = s.px.index[0] if window == "since_start" else mt.period_start(s.px.index, window)  # type: ignore[arg-type]
    if t0 is None:
        raise DataUnavailable(f"Window {window} is longer than the cached history.")
    res = rc.pnl_contributions(s.qty.to_numpy(), s.px.loc[t0].to_numpy(), s.px.iloc[-1].to_numpy(), s.cash)
    h = s.holdings
    table = pd.DataFrame(
        {
            "pnl_usd": res.pnl,
            "pnl_pct_nav": res.contribution,
            "weight": h["weight"],
            "pctr": s.contributions[method].pctr,
            "sector": h["sector"],
            "asset_class": h["asset_class"],
        },
        index=h.index,
    )
    return PnlResult(t0, s.px.index[-1], table, res.nav0, res.nav1)


def volatility(s: AnalyticsSnapshot, lam: float) -> pd.DataFrame:
    """Per-holding realized vol (21/63/252d) and EWMA vol over the 252d window, all annualized."""
    R = s.rets[s.tickers]
    out = pd.DataFrame({f"vol_{n}d": mt.realized_vol(R, n) for n in (21, 63, 252)})
    out["vol_ewma"] = mt.ewma_vol(R.tail(252), lam)
    return out


# ── in-memory snapshot cache, keyed by the cache file's mtime ───────────────────
_lock = threading.Lock()
_cache: dict[str, Any] = {}


def get_snapshot() -> AnalyticsSnapshot:
    path = settings.PRICES_PATH
    if not path.exists():
        raise DataUnavailable(f"Price cache not found at {path}. Run `make data` or POST /api/data/refresh.")
    # Version and holdings come from the same read: a concurrent save can't be cached under the old key.
    version, doc = portfolio_store.load_working_versioned()
    fund = load_fund(settings.PORTFOLIO_PATH) if doc is None else portfolio_store.working_fund(doc)
    key = f"{path}:{path.stat().st_mtime_ns}:{version}"
    with _lock:
        if _cache.get("key") != key:
            snap = build_snapshot(
                load_prices(path),
                fund,
                load_yaml(settings.LIMITS_PATH),
                load_yaml(settings.FACTORS_PATH),
            )
            _cache.update(key=key, snap=snap)
        return _cache["snap"]


def refresh_prices() -> list[str]:
    """Re-download prices (network) and drop the in-memory snapshot. Raises DownloadFailed on failure."""
    from app.data import market_data

    missing = market_data.download(
        required_tickers(), settings.HISTORY_YEARS, settings.PRICES_PATH, require_all=True
    )
    clear_cache()
    return missing


def clear_cache() -> None:
    with _lock:
        _cache.clear()
