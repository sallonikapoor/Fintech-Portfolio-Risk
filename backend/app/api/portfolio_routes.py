"""Phase 3 portfolio editing endpoints. Only PUT may touch the network (to add a ticker not yet cached)."""

from fastapi import APIRouter, HTTPException, Query

from app import schemas, settings
from app.data import market_data, portfolio_store
from app.services import portfolio as pf

router = APIRouter(prefix="/api")


def _positions(body: schemas.PortfolioIn) -> list[pf.Position]:
    return [pf.Position(p.ticker, p.side, p.shares, p.weight) for p in body.positions]


def _preview_model(pv: pf.Preview) -> dict:
    return {
        "positions": [schemas.PreviewRow(**r) for r in pv.rows],
        "gross_exposure": pv.gross,
        "net_exposure": pv.net,
        "long_exposure": pv.long,
        "short_exposure": pv.short,
        "count": len(pv.rows),
        "new_tickers": pv.new_tickers,
    }


@router.post("/portfolio/preview", response_model=schemas.PortfolioPreview)
def preview(body: schemas.PortfolioIn) -> schemas.PortfolioPreview:
    """Validate and total a draft portfolio at the latest cached prices. Saves nothing, no network."""
    try:
        prices = market_data.load_prices(settings.PRICES_PATH)
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail="Price cache missing. Run `make data`.") from e
    try:
        pv = pf.preview(_positions(body), prices)
    except pf.PortfolioInvalid as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    return schemas.PortfolioPreview(**_preview_model(pv), warnings=pv.warnings)


@router.put("/portfolio/holdings", response_model=schemas.PortfolioSaved)
def save_holdings(body: schemas.PortfolioIn) -> schemas.PortfolioSaved:
    """Replace the working portfolio. Downloads history for tickers not yet cached (logged exception)."""
    try:
        version, pv, warnings = pf.save(_positions(body))
    except pf.PortfolioInvalid as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail="Price cache missing. Run `make data`.") from e
    return schemas.PortfolioSaved(
        **_preview_model(pv), warnings=warnings, holdings_version=version, custom_portfolio=True
    )


@router.post("/portfolio/reset", response_model=schemas.PortfolioState)
def reset() -> schemas.PortfolioState:
    """Discard the working portfolio and return to the seeded default holdings."""
    pf.reset()
    return schemas.PortfolioState(holdings_version=portfolio_store.holdings_version(), custom_portfolio=False)


@router.get("/securities/search", response_model=schemas.SecuritySearch)
def search(q: str = Query("", max_length=40), limit: int = Query(20, ge=1, le=100)) -> schemas.SecuritySearch:
    df = pf.search(q, limit)
    return schemas.SecuritySearch(
        query=q,
        results=[
            schemas.SecurityRow(
                ticker=str(r.ticker),
                name=str(r.name),
                sector=str(r.sector),
                asset_class=str(r.asset_class),
                in_cache=bool(r.in_cache),
                in_portfolio=bool(r.in_portfolio),
            )
            for r in df.itertuples()
        ],
    )
