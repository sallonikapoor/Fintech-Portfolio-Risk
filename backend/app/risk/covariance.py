"""Covariance estimators. Pure functions: no I/O.

fit_factor_model and ewma_cov are copied verbatim from fund_monitor_tab.py (see docs/DECISIONS.md).
"""

from collections.abc import Sequence

import numpy as np
import pandas as pd
from sklearn.covariance import LedoitWolf


def ledoit_wolf(R: np.ndarray) -> np.ndarray:
    """Ledoit-Wolf shrunk covariance of a T x N matrix of daily returns."""
    return np.asarray(LedoitWolf().fit(R).covariance_)


def factor_returns(rets: pd.DataFrame, spec: Sequence[dict[str, str]]) -> pd.DataFrame:
    """Factor return series from ETF returns. Each spec entry is {name, long[, minus]}."""
    out = {}
    for f in spec:
        s = rets[f["long"]]
        if f.get("minus"):
            s = s - rets[f["minus"]]
        out[f["name"]] = s
    return pd.DataFrame(out)


def fit_factor_model(R: np.ndarray, F: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """OLS of each asset's returns on factor returns. Returns B (N x K) and residual variances d (N,)."""
    X = np.column_stack([np.ones(len(F)), F])
    coef = np.linalg.lstsq(X, R, rcond=None)[0]
    resid = R - X @ coef
    d = (resid**2).sum(axis=0) / (len(F) - X.shape[1])
    return coef[1:].T, d


def ewma_cov(F: np.ndarray, lam: float = 0.94) -> np.ndarray:
    """Vectorized EWMA covariance, zero-mean, seeded with the sample covariance."""
    T = len(F)
    wts = (1 - lam) * lam ** np.arange(T - 1, -1, -1)
    return lam**T * np.cov(F.T) + (F.T * wts) @ F
