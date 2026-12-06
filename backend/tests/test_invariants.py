"""Math invariants (AGENTS.md 5.6) on the fixture snapshot and on random inputs."""

import numpy as np
import pytest
from scipy.stats import norm

from app.risk import contributions as rc
from app.risk import metrics as mt

TOL = 1e-8


@pytest.mark.parametrize("method", ["factor", "historical"])
def test_pctr_sums_to_one_and_ctr_to_sigma(snap, method):
    c = snap.contributions[method]
    assert abs(c.pctr.sum() - 1) < TOL
    assert abs(c.ctr.sum() - c.sigma) < 1e-12
    w = snap.holdings["weight"].to_numpy()
    assert abs(c.sigma - np.sqrt(w @ snap.covs[method] @ w)) < 1e-14


@pytest.mark.parametrize("method", ["factor", "historical"])
def test_covariance_symmetric_psd(snap, method):
    cov = snap.covs[method]
    assert np.allclose(cov, cov.T, atol=1e-15)
    assert np.linalg.eigvalsh(cov).min() >= -1e-10


def test_factor_shares_plus_specific_is_one(snap):
    fd = snap.factor_model.decomposition
    assert abs(fd.factor_shares.sum() + fd.specific_share - 1) < TOL
    w = snap.holdings["weight"].to_numpy()
    assert np.isclose(fd.total_variance, w @ snap.covs["factor"] @ w, rtol=1e-10)


def test_parametric_var_is_z_sigma_nav(snap):
    s = snap.contributions[snap.default_method].sigma
    assert snap.var_param["99"] * snap.nav == pytest.approx(norm.ppf(0.99) * s * snap.nav, rel=1e-12)


def test_weights_plus_cash_is_one(snap):
    mv = snap.holdings["market_value"].sum()
    assert (mv + snap.cash) / snap.nav == pytest.approx(1, abs=1e-12)
    assert np.allclose(snap.holdings["market_value"] / snap.nav, snap.holdings["weight"])


def test_pnl_sums_to_nav_change(snap):
    t0 = snap.px.index[-60]
    res = rc.pnl_contributions(
        snap.qty.to_numpy(), snap.px.loc[t0].to_numpy(), snap.px.iloc[-1].to_numpy(), snap.cash
    )
    assert res.pnl.sum() == pytest.approx(res.nav1 - res.nav0, rel=1e-12)
    assert res.nav0 == pytest.approx(snap.nav_series.loc[t0], rel=1e-12)
    assert res.nav1 == pytest.approx(snap.nav, rel=1e-12)


def test_random_portfolios():
    rng = np.random.default_rng(0)
    for _ in range(50):
        n = rng.integers(2, 30)
        A = rng.normal(size=(n, n))
        cov = A @ A.T / n
        w = rng.normal(size=n)
        c = rc.risk_contributions(w, cov)
        assert abs(c.pctr.sum() - 1) < TOL
        assert abs(c.ctr.sum() - c.sigma) < 1e-10


def test_drawdown_and_period_returns(snap):
    dd = mt.drawdown(snap.nav_series)
    assert dd.max() <= 0 and dd.min() >= -1
    r = mt.period_returns(snap.nav_series, ["1D", "since_start"])
    assert r["1D"] == pytest.approx(snap.nav_series.iloc[-1] / snap.nav_series.iloc[-2] - 1)
