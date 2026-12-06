"""Tier 1 endpoints. Every handler slices the in-memory snapshot; none touch the network."""

from typing import Literal

import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException

from app import schemas, settings
from app.risk import metrics as mt
from app.services import analytics as an

router = APIRouter(prefix="/api")
ANN = float(np.sqrt(252))


def _snap() -> an.AnalyticsSnapshot:
    try:
        return an.get_snapshot()
    except an.DataUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e


def _env(s: an.AnalyticsSnapshot) -> dict:
    return {"as_of": s.as_of, "warnings": list(s.warnings)}


def _opt(x: float) -> float | None:
    return None if pd.isna(x) else float(x)


@router.get("/health", response_model=schemas.Health)
def health() -> schemas.Health:
    try:
        s = an.get_snapshot()
    except an.DataUnavailable as e:
        return schemas.Health(
            status="no_data", fund_name=settings.FUND_NAME, as_of=None, last_refresh=None, detail=str(e)
        )
    return schemas.Health(
        status="ok", fund_name=settings.FUND_NAME, as_of=s.as_of, last_refresh=s.last_refresh
    )


@router.get("/portfolio/summary", response_model=schemas.Summary)
def summary() -> schemas.Summary:
    s = _snap()
    w = s.holdings["weight"]
    navr = s.nav_series.pct_change().dropna()
    dd = mt.drawdown(s.nav_series)
    sector_gross = s.exposures["sector"]["gross"]
    m = s.default_method
    return schemas.Summary(
        **_env(s),
        fund_name=settings.FUND_NAME,
        nav=s.nav,
        cash=s.cash,
        gross_exposure=float(w.abs().sum()),
        net_exposure=float(w.sum()),
        long_exposure=float(w.clip(lower=0).sum()),
        short_exposure=float(w.clip(upper=0).sum()),
        holdings_count=len(w),
        sectors_count=int((sector_gross.drop(an.NON_GICS, errors="ignore") > 0).sum()),
        returns=mt.period_returns(s.nav_series, an.PERIODS),
        realized_vol={f"{n}d": float(mt.realized_vol(navr, n)) for n in (21, 63, 252)},
        ex_ante_vol=s.contributions[m].sigma * ANN,
        ex_ante_vol_historical=s.contributions["historical"].sigma * ANN,
        default_method=m,
        max_drawdown=float(dd.min()),
        current_drawdown=float(dd.iloc[-1]),
        beta_to_spy=s.beta,
        tracking_error=s.tracking_error[m] * ANN if m in s.tracking_error else None,
        var=schemas.VarBlock(
            hist_95=s.var_hist["95"],
            hist_99=s.var_hist["99"],
            param_95=s.var_param["95"],
            param_99=s.var_param["99"],
            es_975=s.es_975,
            hist_99_usd=s.var_hist["99"] * s.nav,
            param_99_usd=s.var_param["99"] * s.nav,
        ),
        active_breaches=sum(c.status == "breach" for c in s.checks),
        active_warnings=sum(c.status == "warning" for c in s.checks),
    )


@router.get("/portfolio/holdings", response_model=schemas.Holdings)
def holdings() -> schemas.Holdings:
    s = _snap()
    rows = [
        schemas.Holding(
            ticker=str(t),
            name=r["name"],
            sector=r["sector"],
            asset_class=r["asset_class"],
            side=r["side"],
            shares=float(r["shares"]),
            price=float(r["price"]),
            market_value=float(r["market_value"]),
            weight=float(r["weight"]),
            vol_63d=float(r["vol_63d"]),
            pctr=float(r["pctr"]),
            days_to_liquidate=_opt(r["days_to_liquidate"]),
            status=r["status"],
        )
        for t, r in s.holdings.iterrows()
    ]
    return schemas.Holdings(**_env(s), holdings=rows)


@router.get("/portfolio/performance", response_model=schemas.Performance)
def performance(range: Literal["1M", "3M", "YTD", "1Y", "ALL"] = "1Y") -> schemas.Performance:
    s = _snap()
    try:
        df = an.performance(s, range)
    except an.DataUnavailable as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    pts = [
        schemas.PerformancePoint(
            date=d.date(),
            nav=float(r.nav),
            cum_return=float(r.cum_return),
            benchmark_cum_return=float(r.benchmark_cum_return),
            drawdown=float(r.drawdown),
            rolling_vol_63d=_opt(r.rolling_vol_63d),
        )
        for d, r in df.iterrows()
    ]
    return schemas.Performance(**_env(s), range=range, benchmark=settings.BENCHMARK, points=pts)


@router.get("/exposures", response_model=schemas.Exposures)
def exposures(group_by: Literal["sector", "asset_class"] = "sector") -> schemas.Exposures:
    s = _snap()
    df = s.exposures[group_by].sort_values("gross", ascending=False)
    rows = [
        schemas.ExposureRow(
            group=str(g),
            **{k: float(r[k]) for k in ("long", "short", "net", "gross")},
            **{f"{k}_usd": float(r[k]) * s.nav for k in ("long", "short", "net", "gross")},
        )
        for g, r in df.iterrows()
    ]
    L = s.limits_cfg["limits"]
    is_sec = group_by == "sector"
    return schemas.Exposures(
        **_env(s),
        group_by=group_by,
        rows=rows,
        gross_limit=L["sector_max_gross"] if is_sec else None,
        net_limit=L["sector_max_net"] if is_sec else None,
    )


@router.get("/risk/contributions", response_model=schemas.Contributions)
def contributions(
    method: Literal["factor", "historical"] | None = None,
    group_by: Literal["position", "sector", "asset_class"] = "position",
) -> schemas.Contributions:
    s = _snap()
    try:
        m = s.method(method)
    except an.DataUnavailable as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    c = s.contributions[m]
    h = s.holdings
    df = pd.DataFrame(
        {
            "weight": h["weight"],
            "mctr": c.mctr * ANN,
            "ctr": c.ctr * ANN,
            "pctr": c.pctr,
            "sector": h["sector"],
        },
        index=h.index,
    )
    if group_by == "position":
        rows = [
            schemas.ContributionRow(
                key=str(t), sector=r.sector, weight=r.weight, mctr=r.mctr, ctr=r.ctr, pctr=r.pctr
            )
            for t, r in df.iterrows()
        ]
    else:
        g = df.groupby(h[group_by])[["weight", "ctr", "pctr"]].sum()
        rows = [
            schemas.ContributionRow(key=str(k), weight=r.weight, mctr=None, ctr=r.ctr, pctr=r.pctr)
            for k, r in g.iterrows()
        ]
    rows.sort(key=lambda r: abs(r.pctr), reverse=True)
    return schemas.Contributions(
        **_env(s), method=m, group_by=group_by, sigma_annual=c.sigma * ANN, sigma_daily=c.sigma, rows=rows
    )


@router.get("/risk/factors", response_model=schemas.Factors)
def factors(method: Literal["factor", "historical"] | None = None) -> schemas.Factors:
    s = _snap()
    m = method or s.default_method
    fm = s.factor_model
    te = s.tracking_error.get(m) if m in s.covs else None
    if fm is None:
        return schemas.Factors(
            **_env(s),
            available=False,
            factors=[],
            factor_share=None,
            specific_share=None,
            total_vol_annual=None,
            tracking_error=te * ANN if te is not None else None,
            method=m,
        )
    fd = fm.decomposition
    return schemas.Factors(
        **_env(s),
        available=True,
        factors=[
            schemas.FactorRow(factor=n, exposure=float(x), variance_share=float(sh))
            for n, x, sh in zip(fm.names, fd.exposures, fd.factor_shares, strict=True)
        ],
        factor_share=1 - fd.specific_share,
        specific_share=fd.specific_share,
        total_vol_annual=float(np.sqrt(fd.total_variance) * ANN),
        tracking_error=te * ANN if te is not None else None,
        method=m,
    )


@router.get("/limits", response_model=schemas.Limits)
def limits(status: Literal["all", "active"] = "all") -> schemas.Limits:
    """Limit checks sorted by utilization. status=active returns only warnings and breaches (the alerts)."""
    s = _snap()
    checks = [c for c in s.checks if status == "all" or c.status != "ok"]
    return schemas.Limits(
        **_env(s),
        warning_threshold=float(s.limits_cfg["warning_threshold"]),
        breaches=sum(c.status == "breach" for c in s.checks),
        warnings_count=sum(c.status == "warning" for c in s.checks),
        checks=[schemas.LimitRow(**vars(c)) for c in checks],
    )
