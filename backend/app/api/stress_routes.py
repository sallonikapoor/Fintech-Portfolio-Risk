"""Phase 3 stress-testing endpoints. No network: historical replay reads the local history cache."""

import pandas as pd
from fastapi import APIRouter, HTTPException

from app import schemas, settings
from app.services import analytics as an
from app.services import stress

router = APIRouter(prefix="/api/stress")


def _scenario(spec: stress.ScenarioSpec) -> schemas.StressScenario:
    return schemas.StressScenario(**vars(spec))


@router.get("/scenarios", response_model=schemas.StressScenarios)
def scenarios() -> schemas.StressScenarios:
    try:
        s = an.get_snapshot()
    except an.DataUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    book = stress.stress_book(s)
    return schemas.StressScenarios(
        as_of=s.as_of,
        warnings=list(s.warnings),
        scenarios=[_scenario(p) for p in stress.presets()],
        factors=stress.shockable_factors(),
        sectors=stress.known_sectors(),
        bond_durations={t: float(d) for t, d in zip(book.tickers, book.duration, strict=True) if pd.notna(d)},
        history_available=settings.HISTORY_PATH.exists(),
    )


@router.post("/run", response_model=schemas.StressResult)
def run(body: schemas.StressRunIn) -> schemas.StressResult:
    if (body.scenario_id is None) == (body.custom is None):
        raise HTTPException(status_code=422, detail="Give exactly one of scenario_id or custom.")
    try:
        if body.scenario_id is not None:
            spec = stress.preset(body.scenario_id)
        else:
            c = body.custom
            assert c is not None
            spec = stress.ScenarioSpec(
                id="custom",
                name=c.name.strip() or "Custom scenario",
                type="custom",
                description="User-defined scenario.",
                factor_shocks=c.factor_shocks,
                rates_bp=c.rates_bp,
                sector_shocks=c.sector_shocks,
            )
        out = stress.run(spec)
    except stress.StressInvalid as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except an.DataUnavailable as e:
        raise HTTPException(status_code=503, detail=str(e)) from e

    res = out.result
    names = an.get_snapshot().holdings.get("name")
    nav = res.nav

    def pos_row(t: str, r: pd.Series) -> schemas.StressPosition:
        return schemas.StressPosition(
            ticker=t,
            name=None if names is None or t not in names.index else str(names[t]),
            sector=str(r["sector"]),
            asset_class=str(r["asset_class"]),
            market_value=float(r["mv"]),
            ret=float(r["ret"]),
            pnl_usd=float(r["pnl"]),
            pnl_pct_nav=float(r["pnl_pct_nav"]),
            source=r["source"],
            proxied=bool(r["proxied"]),
            note=None if r["note"] is None or pd.isna(r["note"]) else str(r["note"]),
        )

    pos = res.positions.sort_values("pnl")
    rows = [pos_row(str(t), r) for t, r in pos.iterrows()]
    by_t = {r.ticker: r for r in rows}
    gains = pos[pos["pnl"] > 0].sort_values("pnl", ascending=False).head(5)
    losses = pos[pos["pnl"] < 0].head(5)

    def groups(g: pd.Series) -> list[schemas.StressGroupRow]:
        return [
            schemas.StressGroupRow(key=str(k), pnl_usd=float(v), pnl_pct_nav=float(v) / nav)
            for k, v in g.sort_values().items()
        ]

    return schemas.StressResult(
        as_of=out.as_of,
        warnings=out.warnings,
        scenario=_scenario(out.spec),
        nav=nav,
        total_pnl_usd=res.total_pnl,
        total_pnl_pct_nav=res.total_pct_nav,
        post_stress_nav=res.post_nav,
        long_pnl_usd=res.long_pnl,
        short_pnl_usd=res.short_pnl,
        proxied_count=int(pos["proxied"].sum()),
        positions=rows,
        by_sector=groups(res.by_sector),
        by_asset_class=groups(res.by_asset_class),
        top_contributors=[by_t[str(t)] for t in gains.index],
        top_detractors=[by_t[str(t)] for t in losses.index],
        post_stress_limits=[schemas.LimitRow(**vars(c)) for c in out.limits],
    )
