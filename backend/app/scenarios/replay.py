"""Historical replay returns. Pure: price frame in, per-ticker returns and proxy notes out."""

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class Replay:
    returns: dict[str, float]  # every ticker: actual window return, or beta × benchmark return if proxied
    proxied: dict[str, str]  # ticker -> why/how it was proxied
    t0: date
    t1: date
    benchmark_return: float


def replay_returns(
    prices: pd.DataFrame,
    tickers: list[str],
    benchmark: str,
    start: date,
    end: date,
    betas: pd.Series,
    max_gap: int = 3,
) -> Replay:
    """Return over [start, end] from adjusted closes (first trading day ≥ start → last ≤ end).

    A ticker without a price at both ends (not listed yet, or no data) gets `betas[t] × benchmark return`
    and a note. Raises ValueError if the benchmark itself has no data at both ends of the window.
    """
    px = prices.sort_index()
    if max_gap > 0:
        px = px.ffill(limit=max_gap)  # bridge short gaps (holidays, halts) only
    window = px.loc[pd.Timestamp(start) : pd.Timestamp(end)]
    if window.empty:
        raise ValueError(f"No price history between {start} and {end}.")
    p0, p1 = window.iloc[0], window.iloc[-1]
    t0, t1 = window.index[0].date(), window.index[-1].date()
    if benchmark not in px.columns or not (
        np.isfinite(p0.get(benchmark, np.nan)) and np.isfinite(p1[benchmark])
    ):
        raise ValueError(f"{benchmark} has no price data for {start} to {end}; the replay can't run.")
    rb = float(p1[benchmark] / p0[benchmark] - 1)
    returns: dict[str, float] = {}
    proxied: dict[str, str] = {}
    for t in tickers:
        a = p0.get(t, np.nan)
        b = p1.get(t, np.nan)
        if np.isfinite(a) and np.isfinite(b):
            returns[t] = float(b / a - 1)
            continue
        beta = float(betas.get(t, np.nan))
        if not np.isfinite(beta):
            raise ValueError(f"{t} has no history for the window and no beta to {benchmark} to proxy it.")
        returns[t] = beta * rb
        first = prices[t].first_valid_index() if t in prices.columns else None
        if t not in prices.columns:
            why = "not in the history cache (run `make data-history`)"
        elif first is not None and first.date() > t0:
            why = f"no prices before {first.date()}"
        else:
            why = "no price at the window start or end"
        proxied[t] = f"Proxied: {why}. Estimated as beta {beta:.2f} × {benchmark} {rb:+.1%}."
    return Replay(returns, proxied, t0, t1, rb)
