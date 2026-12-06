"""One TestClient test per endpoint, on the synthetic fixture."""

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def get(path: str) -> dict:
    r = client.get(path)
    assert r.status_code == 200, r.text
    return r.json()


def test_health():
    j = get("/api/health")
    assert j["status"] == "ok" and j["as_of"]


def test_summary():
    j = get("/api/portfolio/summary")
    assert j["nav"] == 500_000_000
    assert j["gross_exposure"] == pytest.approx(1.66) and j["net_exposure"] == pytest.approx(0.54)
    assert j["holdings_count"] == 25 and j["var"]["hist_99"] > 0


def test_holdings():
    h = get("/api/portfolio/holdings")["holdings"]
    assert len(h) == 25
    aapl = next(x for x in h if x["ticker"] == "AAPL")
    assert aapl["weight"] == pytest.approx(0.12) and aapl["status"] == "breach"


@pytest.mark.parametrize("rng", ["1M", "1Y", "ALL"])
def test_performance(rng):
    p = get(f"/api/portfolio/performance?range={rng}")["points"]
    assert p[0]["cum_return"] == 0 and p[-1]["nav"] == pytest.approx(500_000_000)


def test_exposures():
    j = get("/api/exposures?group_by=sector")
    it = next(r for r in j["rows"] if r["group"] == "Information Technology")
    assert it["gross"] == pytest.approx(0.35) and j["gross_limit"] == 0.30
    assert get("/api/exposures?group_by=asset_class")["gross_limit"] is None


@pytest.mark.parametrize("method", ["factor", "historical"])
@pytest.mark.parametrize("group_by", ["position", "sector", "asset_class"])
def test_contributions(method, group_by):
    j = get(f"/api/risk/contributions?method={method}&group_by={group_by}")
    assert sum(r["pctr"] for r in j["rows"]) == pytest.approx(1, abs=1e-8)
    assert sum(r["ctr"] for r in j["rows"]) == pytest.approx(j["sigma_annual"], rel=1e-8)


def test_factors():
    j = get("/api/risk/factors")
    assert j["available"] and len(j["factors"]) == 9
    assert sum(f["variance_share"] for f in j["factors"]) + j["specific_share"] == pytest.approx(1, abs=1e-8)


def test_limits():
    j = get("/api/limits")
    ids = {(c["limit_id"], c["scope"]) for c in j["checks"] if c["status"] == "breach"}
    assert ("single_name_max_abs_weight", "position:AAPL") in ids
    assert ("sector_max_gross", "sector:Information Technology") in ids
    active = get("/api/limits?status=active")["checks"]
    assert all(c["status"] != "ok" for c in active)
