"""Risk and P&L contributions. Pure functions: no I/O.

risk_contributions and factor_decomposition are copied from fund_monitor_tab.py.
"""

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class RiskContribution:
    sigma: float  # daily portfolio vol
    mctr: np.ndarray
    ctr: np.ndarray
    pctr: np.ndarray


def risk_contributions(w: np.ndarray, cov: np.ndarray) -> RiskContribution:
    """sigma_p, MCTR, CTR, PCTR for signed weights w and covariance cov."""
    sigma = float(np.sqrt(w @ cov @ w))
    mctr = cov @ w / sigma
    ctr = w * mctr
    return RiskContribution(sigma, mctr, ctr, ctr / sigma)


@dataclass(frozen=True)
class FactorDecomposition:
    exposures: np.ndarray  # x = B'w
    factor_shares: np.ndarray  # x_k (F x)_k / total
    specific_share: float
    total_variance: float  # daily


def factor_decomposition(w: np.ndarray, B: np.ndarray, Fc: np.ndarray, d: np.ndarray) -> FactorDecomposition:
    x = B.T @ w
    Fx = Fc @ x
    fvar, svar = float(x @ Fx), float((w**2 * d).sum())
    total = fvar + svar
    return FactorDecomposition(x, x * Fx / total, svar / total, total)


def tracking_error(w: np.ndarray, cov: np.ndarray, w_bench: np.ndarray) -> float:
    """Daily ex-ante tracking error sqrt((w - w_b)' Σ (w - w_b))."""
    a = w - w_bench
    return float(np.sqrt(a @ cov @ a))


@dataclass(frozen=True)
class PnlContribution:
    pnl: np.ndarray  # $ per position
    nav0: float
    nav1: float
    contribution: np.ndarray  # pnl / nav0


def pnl_contributions(qty: np.ndarray, p0: np.ndarray, p1: np.ndarray, cash: float) -> PnlContribution:
    """Ex-post P&L per position over [t0, t1] with quantities held constant; cash contributes 0."""
    pnl = qty * (p1 - p0)
    nav0 = cash + float(qty @ p0)
    nav1 = cash + float(qty @ p1)
    return PnlContribution(pnl, nav0, nav1, pnl / nav0)
