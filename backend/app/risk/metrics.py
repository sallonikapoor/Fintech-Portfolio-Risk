"""Return, volatility, drawdown and tail metrics. Pure functions: no I/O.

hist_var and hist_es are copied from fund_monitor_tab.py.
"""

import numpy as np
import pandas as pd
from scipy.stats import norm

TRADING_DAYS = 252


def hist_var(r: pd.Series, alpha: float) -> float:
    """Historical VaR as a positive fraction: -quantile(r, 1 - alpha)."""
    return float(-np.quantile(r, 1 - alpha))


def hist_es(r: pd.Series, alpha: float = 0.975) -> float:
    thr = np.quantile(r, 1 - alpha)
    return float(-r[r <= thr].mean())


def parametric_var(sigma_daily: float, alpha: float) -> float:
    """z_alpha x sigma (fraction of NAV). Multiply by NAV for dollars."""
    return float(norm.ppf(alpha) * sigma_daily)


def beta_to(r_p: pd.Series, r_m: pd.Series, window: int = 252) -> float:
    """OLS beta via the covariance ratio over the last `window` days (as in the Streamlit app)."""
    c = np.cov(pd.concat([r_p, r_m], axis=1).tail(window).values.T)
    return float(c[0, 1] / c[1, 1])


def realized_vol(r: pd.Series | pd.DataFrame, window: int) -> float | pd.Series:
    """Annualized std of the last `window` daily returns."""
    return r.tail(window).std() * np.sqrt(TRADING_DAYS)


def rolling_vol(r: pd.Series, window: int = 63) -> pd.Series:
    return r.rolling(window).std() * np.sqrt(TRADING_DAYS)


def drawdown(nav: pd.Series) -> pd.Series:
    """Underwater series NAV_t / max_{s<=t} NAV_s - 1."""
    return nav / nav.cummax() - 1


def cumulative_return(nav: pd.Series) -> pd.Series:
    return nav / nav.iloc[0] - 1


def period_start(index: pd.DatetimeIndex, period: str) -> pd.Timestamp | None:
    """Base date for a period return: the last date on or before the period's anchor. None if not covered."""
    t1 = index[-1]
    if period == "1D":
        return index[-2] if len(index) > 1 else None
    if period == "since_start":
        return index[0]
    anchor = {
        "1W": t1 - pd.DateOffset(weeks=1),
        "1M": t1 - pd.DateOffset(months=1),
        "3M": t1 - pd.DateOffset(months=3),
        "MTD": t1.normalize().replace(day=1) - pd.Timedelta(days=1),
        "QTD": pd.Timestamp(t1.year, 3 * ((t1.month - 1) // 3) + 1, 1) - pd.Timedelta(days=1),
        "YTD": pd.Timestamp(t1.year - 1, 12, 31),
        "1Y": t1 - pd.DateOffset(years=1),
    }[period]
    before = index[index <= anchor]
    return before[-1] if len(before) else None


def period_returns(nav: pd.Series, periods: list[str]) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for p in periods:
        t0 = period_start(nav.index, p)  # type: ignore[arg-type]
        out[p] = None if t0 is None else float(nav.iloc[-1] / nav.loc[t0] - 1)
    return out


def ewma_vol(R: pd.DataFrame, lam: float = 0.94) -> pd.Series:
    """Annualized EWMA vol per column: zero-mean, seeded with the sample variance (same convention as ewma_cov)."""
    X = R.to_numpy()
    T = len(X)
    wts = (1 - lam) * lam ** np.arange(T - 1, -1, -1)
    var = lam**T * X.var(axis=0, ddof=1) + wts @ X**2
    return pd.Series(np.sqrt(var * TRADING_DAYS), index=R.columns)
