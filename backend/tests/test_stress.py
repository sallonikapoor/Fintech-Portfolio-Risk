"""Feature B: stress scenarios. Engine tests on small hand-built books; API tests on the synthetic fixture."""

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.scenarios import StressBook, apply_shock, post_stress_limits

client = TestClient(app)
FACTORS = ["Market", "Credit", "Oil", "Rates"]


def book(mv, sector=None, duration=None, betas=None, nav=1_000.0, asset_class=None) -> StressBook:
    n = len(mv)
    tickers = [f"T{i}" for i in range(n)]
    b = np.ones((n, len(FACTORS))) * 0.5 if betas is None else np.asarray(betas, dtype=float)
    return StressBook(
        tickers=tickers,
        mv=np.asarray(mv, dtype=float),
        sector=sector or ["Information Technology"] * n,
        asset_class=asset_class or ["equity"] * n,
        duration=np.full(n, np.nan) if duration is None else np.asarray(duration, dtype=float),
        betas=pd.DataFrame(b, index=tickers, columns=FACTORS),
        nav=nav,
        rates_proxy_duration=7.5,
    )


# --- engine invariants --------------------------------------------------------------------------


def test_zero_shock_is_zero_pnl():
    r = apply_shock(book([100, -50, 30]), {}, rates_bp=0.0)
    assert r.total_pnl == 0 and r.post_nav == 1_000 and (r.positions["pnl"] == 0).all()


@pytest.mark.parametrize("seed", range(40))
def test_sums_and_rollups_reconcile(seed):
    rng = np.random.default_rng(seed)
    mv = rng.uniform(-500, 500, rng.integers(1, 9)).tolist()
    mkt, oil, bp = rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(-300, 300)
    n = len(mv)
    sectors = ["Energy" if i % 3 == 0 else "Financials" if i % 3 == 1 else "Fixed Income" for i in range(n)]
    dur = [6.0 if s == "Fixed Income" else np.nan for s in sectors]
    r = apply_shock(
        book(mv, sector=sectors, duration=dur, betas=rng.normal(0, 1, (n, 4))),
        {"Market": mkt, "Oil": oil},
        rates_bp=bp,
        sector_shocks={"Energy": -0.2},
    )
    assert r.positions["pnl"].sum() == pytest.approx(r.total_pnl, abs=1e-9)
    assert r.by_sector.sum() == pytest.approx(r.total_pnl, abs=1e-9)
    assert r.by_asset_class.sum() == pytest.approx(r.total_pnl, abs=1e-9)
    assert r.long_pnl + r.short_pnl == pytest.approx(r.total_pnl, abs=1e-9)
    assert r.post_nav == pytest.approx(r.nav + r.total_pnl)


def test_factor_shocks_are_linear():
    b = book([100, -40, 70], betas=[[1.2, 0.1, 0.3, 0.2], [0.8, -0.2, 0.0, 0.1], [0.5, 0.4, 1.0, -0.3]])
    one = apply_shock(b, {"Market": -0.1, "Oil": 0.05}, rates_bp=50).total_pnl
    two = apply_shock(b, {"Market": -0.2, "Oil": 0.10}, rates_bp=100).total_pnl
    assert two == pytest.approx(2 * one, rel=1e-12)


def test_hand_computed_factor_pnl():
    # T0: 100 × (1.2·−0.1 + 0.3·0.05) = −10.5 ; T1: −40 × (0.8·−0.1 + 0·0.05) = +3.2
    b = book([100, -40], betas=[[1.2, 0, 0.3, 0], [0.8, 0, 0.0, 0]])
    r = apply_shock(b, {"Market": -0.1, "Oil": 0.05})
    assert r.positions["pnl"].tolist() == pytest.approx([-10.5, 3.2])


def test_long_book_loses_and_short_book_gains_in_market_down():
    betas = [[1.0, 0, 0, 0], [0.7, 0, 0, 0]]
    assert apply_shock(book([100, 50], betas=betas), {"Market": -0.2}).total_pnl < 0
    assert apply_shock(book([-100, -50], betas=betas), {"Market": -0.2}).total_pnl > 0


def test_bond_proxy_loses_duration_times_one_percent_and_ignores_rates_beta():
    # Huge Rates beta on purpose: it must be excluded for bond proxies.
    b = book([200, 100], duration=[17, 3.5], betas=[[0, 0, 0, 9.9], [0, 0, 0, 9.9]], asset_class=["bond"] * 2)
    r = apply_shock(b, {}, rates_bp=100)
    assert r.positions["ret"].tolist() == pytest.approx([-0.17, -0.035])
    assert r.total_pnl == pytest.approx(-(200 * 0.17 + 100 * 0.035))


def test_non_bond_rates_path_uses_rates_beta_times_proxy_duration():
    b = book([100], betas=[[0, 0, 0, 0.4]])
    # +100bp ⇒ IEF-proxy return −7.5% ⇒ position return 0.4 × −7.5% = −3%
    assert apply_shock(b, {}, rates_bp=100).positions["ret"].iloc[0] == pytest.approx(-0.03)


def test_sector_shock_replaces_factor_path_and_spares_other_sectors_without_market_shock():
    b = book([100, 100], sector=["Information Technology", "Utilities"])
    r = apply_shock(b, {}, sector_shocks={"Information Technology": -0.25})
    assert r.positions["ret"].tolist() == [-0.25, 0.0]
    assert r.positions["source"].tolist() == ["sector", "factor"]
    r2 = apply_shock(b, {"Market": -0.1}, sector_shocks={"Information Technology": -0.25})
    assert r2.positions["ret"].tolist() == pytest.approx([-0.25, 0.5 * -0.1])


def test_asset_shock_overrides_and_proxied_flag_is_kept():
    b = book([100, 100], sector=["Energy", "Energy"])
    r = apply_shock(
        b, {"Market": -0.3}, {"T0": 0.1}, sector_shocks={"Energy": -0.5}, proxied={"T0": "beta × SPY"}
    )
    assert r.positions.loc["T0", "ret"] == 0.1 and r.positions.loc["T0", "proxied"]
    assert r.positions.loc["T0", "note"] == "beta × SPY" and not r.positions.loc["T1", "proxied"]


def test_unknown_factor_and_rates_as_factor_are_rejected():
    with pytest.raises(ValueError, match="Unknown factors"):
        apply_shock(book([1]), {"Gold": 0.1})
    with pytest.raises(ValueError, match="rates_bp"):
        apply_shock(book([1]), {"Rates": 0.1})


def test_post_stress_limits_use_post_stress_weights():
    b = book([300, -100], sector=["Energy", "Energy"])
    r = apply_shock(b, {}, sector_shocks={"Energy": -0.5})  # NAV 1000 → 900; MV 150, −50
    L = {
        "gross_exposure_max": 2.0,
        "net_exposure_max": 0.8,
        "single_name_max_abs_weight": 0.1,
        "sector_max_gross": 0.3,
        "sector_max_net": 0.2,
    }
    checks = {(c.limit_id, c.scope): c for c in post_stress_limits(r, L, 0.8, [])}
    assert checks[("gross_exposure_max", "portfolio")].value == pytest.approx(200 / 900)
    assert checks[("net_exposure_max", "portfolio")].value == pytest.approx(100 / 900)
    assert checks[("single_name_max_abs_weight", "position:T0")].value == pytest.approx(150 / 900)
    assert checks[("single_name_max_abs_weight", "position:T0")].status == "breach"


# --- API ----------------------------------------------------------------------------------------


def test_scenarios_endpoint_lists_presets_and_inputs():
    j = client.get("/api/stress/scenarios").json()
    ids = {s["id"] for s in j["scenarios"]}
    assert {
        "equity_crash",
        "rates_up_100",
        "rates_down_100",
        "credit_blowout",
        "tech_selloff",
        "energy_shock",
        "stagflation",
    } <= ids
    assert "Rates" not in j["factors"] and "Market" in j["factors"]
    assert "Information Technology" in j["sectors"]
    assert j["bond_durations"]["TLT"] == 17


@pytest.mark.parametrize(
    "sid", ["equity_crash", "rates_up_100", "credit_blowout", "tech_selloff", "stagflation"]
)
def test_run_preset_reconciles(sid):
    r = client.post("/api/stress/run", json={"scenario_id": sid})
    assert r.status_code == 200, r.text
    j = r.json()
    assert sum(p["pnl_usd"] for p in j["positions"]) == pytest.approx(j["total_pnl_usd"], abs=1e-4)
    assert sum(g["pnl_usd"] for g in j["by_sector"]) == pytest.approx(j["total_pnl_usd"], abs=1e-4)
    assert sum(g["pnl_usd"] for g in j["by_asset_class"]) == pytest.approx(j["total_pnl_usd"], abs=1e-4)
    assert j["long_pnl_usd"] + j["short_pnl_usd"] == pytest.approx(j["total_pnl_usd"], abs=1e-4)
    assert j["post_stress_nav"] == pytest.approx(j["nav"] + j["total_pnl_usd"])
    assert j["total_pnl_pct_nav"] == pytest.approx(j["total_pnl_usd"] / j["nav"])
    assert len(j["top_contributors"]) <= 5 and len(j["top_detractors"]) <= 5
    assert all(p["pnl_usd"] < 0 for p in j["top_detractors"]) and j["post_stress_limits"]


def test_run_custom_scenario_and_doubling():
    def total(m):
        body = {"custom": {"name": "Mine", "factor_shocks": {"Market": m, "Credit": m / 2}, "rates_bp": 0}}
        r = client.post("/api/stress/run", json=body)
        assert r.status_code == 200, r.text
        return r.json()

    a, b = total(-0.1), total(-0.2)
    assert a["scenario"]["name"] == "Mine" and a["scenario"]["type"] == "custom"
    assert b["total_pnl_usd"] == pytest.approx(2 * a["total_pnl_usd"], rel=1e-9)


def test_tech_selloff_shocks_only_tech_positions():
    j = client.post("/api/stress/run", json={"scenario_id": "tech_selloff"}).json()
    for p in j["positions"]:
        assert p["ret"] == (-0.25 if p["sector"] == "Information Technology" else 0.0)
    assert any("unchanged" in w for w in j["warnings"])


@pytest.mark.parametrize(
    "body, needle",
    [
        ({}, "exactly one"),
        ({"scenario_id": "nope"}, "Unknown scenario"),
        ({"custom": {"factor_shocks": {"Gold": -0.1}}}, "Unknown factor"),
        ({"custom": {"factor_shocks": {"Rates": -0.1}}}, "Unknown factor"),
        ({"custom": {"sector_shocks": {"Crypto": -0.1}}}, "Unknown sector"),
        ({"custom": {"factor_shocks": {"Market": -1.5}}}, "out of range"),
        ({"custom": {"rates_bp": 5000}}, "bp"),
    ],
)
def test_run_rejects_bad_scenarios(body, needle):
    r = client.post("/api/stress/run", json=body)
    assert r.status_code == 422 and needle in r.json()["detail"]
