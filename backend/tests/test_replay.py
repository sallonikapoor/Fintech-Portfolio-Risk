"""B2: historical replay (pure function + API on a synthetic history cache). No network."""

import json
from datetime import date

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import settings
from app.main import app
from app.scenarios.replay import replay_returns
from app.services import analytics as an
from app.services import stress
from tests.conftest import make_prices

client = TestClient(app)
D = pd.to_datetime(["2008-08-29", "2008-09-02", "2008-09-03", "2008-09-04", "2008-09-05", "2008-09-08"])
NAN = np.nan


def frame() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "SPY": [210, 200, 190, 170, 150, 140],
            "A": [101, 100, 95, 90, 80, 70],
            "B": [NAN, NAN, NAN, 50, 55, 60],  # lists after the window starts
        },
        index=D,
    )


def test_replay_matches_hand_computed_returns_and_proxies_missing_history():
    rp = replay_returns(frame(), ["A", "B"], "SPY", date(2008, 9, 2), date(2008, 9, 5), pd.Series({"B": 1.5}))
    assert (rp.t0, rp.t1) == (date(2008, 9, 2), date(2008, 9, 5))
    assert rp.benchmark_return == pytest.approx(150 / 200 - 1)  # -25%
    assert rp.returns["A"] == pytest.approx(80 / 100 - 1)  # actual: -20%
    assert rp.returns["B"] == pytest.approx(1.5 * -0.25)  # proxied, not zero
    assert set(rp.proxied) == {"B"} and "no prices before 2008-09-04" in rp.proxied["B"]


def test_replay_window_snaps_to_trading_days():
    # Window from a weekend to a weekend: first trading day >= start, last <= end.
    rp = replay_returns(frame(), ["A"], "SPY", date(2008, 8, 30), date(2008, 9, 6), pd.Series(dtype=float))
    assert (rp.t0, rp.t1) == (date(2008, 9, 2), date(2008, 9, 5))


def test_ticker_absent_from_history_is_proxied_with_a_hint():
    rp = replay_returns(frame(), ["ZZZ"], "SPY", date(2008, 9, 2), date(2008, 9, 5), pd.Series({"ZZZ": 0.8}))
    assert rp.returns["ZZZ"] == pytest.approx(0.8 * -0.25)
    assert "make data-history" in rp.proxied["ZZZ"]


def test_replay_errors_instead_of_inventing():
    f = frame()
    with pytest.raises(ValueError, match="SPY has no price data"):
        replay_returns(
            f.drop(columns="SPY"), ["A"], "SPY", date(2008, 9, 2), date(2008, 9, 5), pd.Series(dtype=float)
        )
    f.loc[:"2008-09-03", "SPY"] = NAN
    with pytest.raises(ValueError, match="SPY has no price data"):
        replay_returns(f, ["A"], "SPY", date(2008, 9, 1), date(2008, 9, 5), pd.Series(dtype=float), max_gap=0)
    with pytest.raises(ValueError, match="No price history"):
        replay_returns(frame(), ["A"], "SPY", date(1999, 1, 1), date(1999, 2, 1), pd.Series(dtype=float))
    with pytest.raises(ValueError, match="no beta"):
        replay_returns(frame(), ["B"], "SPY", date(2008, 9, 2), date(2008, 9, 5), pd.Series(dtype=float))


# --- API on a synthetic 2007-2023 history cache ------------------------------------------------


@pytest.fixture
def history(price_fixture):
    tickers = [t for t in an.required_tickers() if t != "PYPL"]  # PYPL has no history: must be proxied
    df = make_prices(tickers, days=4300, seed=11, start="2007-01-02")
    df.to_parquet(settings.HISTORY_PATH, index=False)
    settings.HISTORY_PATH.with_suffix(".meta.json").write_text(json.dumps({"last_refresh": "2026-01-01"}))
    stress._history.clear()
    yield df
    settings.HISTORY_PATH.unlink(missing_ok=True)
    stress._history.clear()


def test_replay_without_history_cache_is_an_explicit_503(price_fixture):
    settings.HISTORY_PATH.unlink(missing_ok=True)
    r = client.post("/api/stress/run", json={"scenario_id": "gfc_2008"})
    assert r.status_code == 503 and "make data-history" in r.json()["detail"]
    assert client.get("/api/stress/scenarios").json()["history_available"] is False


@pytest.mark.parametrize("sid", ["gfc_2008", "covid_2020", "rates_2022"])
def test_replay_preset_reconciles_and_flags_proxies(history, sid):
    r = client.post("/api/stress/run", json={"scenario_id": sid})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["scenario"]["type"] == "historical"
    assert sum(p["pnl_usd"] for p in j["positions"]) == pytest.approx(j["total_pnl_usd"], abs=1e-4)
    assert sum(g["pnl_usd"] for g in j["by_sector"]) == pytest.approx(j["total_pnl_usd"], abs=1e-4)
    pos = {p["ticker"]: p for p in j["positions"]}
    assert j["proxied_count"] == 1 and pos["PYPL"]["proxied"] and pos["PYPL"]["source"] == "asset"
    assert pos["PYPL"]["ret"] != 0 and "make data-history" in pos["PYPL"]["note"]
    assert any("proxied" in w for w in j["warnings"])

    # Hand-check one actual position against the fixture prices.
    spec = stress.preset(sid)
    wide = history.pivot(index="date", columns="ticker", values="adj_close").loc[
        str(spec.start) : str(spec.end)
    ]
    expected = wide["AAPL"].iloc[-1] / wide["AAPL"].iloc[0] - 1
    assert pos["AAPL"]["ret"] == pytest.approx(expected) and not pos["AAPL"]["proxied"]
    assert pos["AAPL"]["pnl_usd"] == pytest.approx(pos["AAPL"]["market_value"] * expected)


def test_scenarios_list_includes_historical_windows(history):
    j = client.get("/api/stress/scenarios").json()
    hist = {s["id"]: s for s in j["scenarios"] if s["type"] == "historical"}
    assert hist["gfc_2008"]["start"] == "2008-09-02" and hist["gfc_2008"]["end"] == "2008-11-20"
    assert hist["covid_2020"]["start"] == "2020-02-19" and hist["rates_2022"]["end"] == "2022-10-12"
    assert j["history_available"] is True
