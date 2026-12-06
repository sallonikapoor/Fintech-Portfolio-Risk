"""Pydantic response models. Weights, returns, vols and VaR are decimals (0.12 = 12%); money is USD."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

Status = Literal["ok", "warning", "breach"]


class Envelope(BaseModel):
    as_of: date
    warnings: list[str] = Field(default_factory=list, description="Data problems the UI must display.")


class Health(BaseModel):
    status: Literal["ok", "no_data", "error"]
    fund_name: str
    as_of: date | None
    last_refresh: str | None
    detail: str | None = None
    holdings_version: str | None = None
    custom_portfolio: bool = False


class VarBlock(BaseModel):
    hist_95: float = Field(description="1-day historical VaR 95%, fraction of NAV (500d, constant weights)")
    hist_99: float
    param_95: float = Field(description="z x sigma_daily, fraction of NAV (default covariance method)")
    param_99: float
    es_975: float = Field(description="1-day historical Expected Shortfall 97.5%, fraction of NAV")
    hist_99_usd: float
    param_99_usd: float


class Summary(Envelope):
    fund_name: str
    nav: float
    cash: float
    gross_exposure: float
    net_exposure: float
    long_exposure: float
    short_exposure: float
    holdings_count: int
    sectors_count: int = Field(
        description="GICS sectors with non-zero gross (excludes Fixed Income, Multi-Sector)"
    )
    returns: dict[str, float | None] = Field(
        description="Pro forma NAV returns: 1D, 1W, MTD, QTD, YTD, 1Y, since_start"
    )
    realized_vol: dict[str, float] = Field(
        description="Annualized realized vol of pro forma NAV returns: 21d, 63d, 252d"
    )
    ex_ante_vol: float = Field(description="Annualized sqrt(w'Σw), default method")
    ex_ante_vol_historical: float = Field(description="Ledoit-Wolf cross-check, annualized")
    default_method: Literal["factor", "historical"]
    max_drawdown: float
    current_drawdown: float
    beta_to_spy: float
    tracking_error: float | None = Field(description="Annualized ex-ante TE vs 100% SPY, default method")
    var: VarBlock
    active_breaches: int
    active_warnings: int


class Holding(BaseModel):
    ticker: str
    name: str
    sector: str
    asset_class: str
    side: Literal["long", "short"]
    shares: float
    price: float
    market_value: float
    weight: float
    vol_63d: float
    pctr: float
    days_to_liquidate: float | None
    status: Status


class Holdings(Envelope):
    holdings: list[Holding]


class PerformancePoint(BaseModel):
    date: date
    nav: float
    cum_return: float
    benchmark_cum_return: float
    drawdown: float
    rolling_vol_63d: float | None


class Performance(Envelope):
    range: str
    benchmark: str
    points: list[PerformancePoint]


class ExposureRow(BaseModel):
    group: str
    long: float
    short: float
    net: float
    gross: float
    long_usd: float
    short_usd: float
    net_usd: float
    gross_usd: float


class Exposures(Envelope):
    group_by: Literal["sector", "asset_class"]
    rows: list[ExposureRow]
    gross_limit: float | None = Field(description="sector_max_gross when group_by=sector")
    net_limit: float | None = Field(description="sector_max_net when group_by=sector")


class ContributionRow(BaseModel):
    key: str
    sector: str | None = None
    weight: float
    mctr: float | None = Field(description="Annualized marginal contribution; null for grouped rows")
    ctr: float = Field(description="Annualized contribution to vol; sums to sigma_p")
    pctr: float = Field(description="Share of portfolio risk; sums to 1")


class Contributions(Envelope):
    method: Literal["factor", "historical"]
    group_by: Literal["position", "sector", "asset_class"]
    sigma_annual: float
    sigma_daily: float
    rows: list[ContributionRow]


class FactorRow(BaseModel):
    factor: str
    exposure: float = Field(description="Portfolio beta to the factor (x = B'w)")
    variance_share: float


class Factors(Envelope):
    available: bool
    factors: list[FactorRow]
    factor_share: float | None
    specific_share: float | None
    total_vol_annual: float | None
    tracking_error: float | None = Field(description="Annualized, using the requested method")
    method: Literal["factor", "historical"]


class LimitRow(BaseModel):
    limit_id: str
    scope: str
    value: float
    limit: float
    utilization: float
    status: Status


class Limits(Envelope):
    warning_threshold: float
    breaches: int
    warnings_count: int
    checks: list[LimitRow]


# ── Tier 2 ────────────────────────────────────────────────────────────────────
class TopPosition(BaseModel):
    ticker: str
    name: str
    sector: str
    side: Literal["long", "short"]
    weight: float
    share_of_gross: float = Field(description="|w_i| / Σ|w|")


class LiquidityRow(BaseModel):
    ticker: str
    shares: float
    adv20: float | None = Field(description="20-day average daily volume (shares); null if missing")
    days_to_liquidate: float | None
    utilization: float | None = Field(description="days_to_liquidate / days_to_liquidate_max")
    status: Status | None


class Concentration(Envelope):
    top_n: int
    top: list[TopPosition]
    top5_share: float
    top10_share: float
    hhi: float = Field(description="Σ h_i², h_i = |w_i| / Σ|w|")
    effective_n: float = Field(description="1 / HHI")
    positions: int
    participation: float
    days_to_liquidate_max: float
    liquidity: list[LiquidityRow]


class HoldingVol(BaseModel):
    ticker: str
    sector: str
    vol_21d: float
    vol_63d: float
    vol_252d: float
    vol_ewma: float


class VolPoint(BaseModel):
    date: date
    vol_21d: float | None
    vol_63d: float | None


class Volatility(Envelope):
    ewma_lambda: float
    ex_ante_vol: float = Field(description="Annualized, default covariance method")
    holdings: list[HoldingVol]
    portfolio_rolling: list[VolPoint] = Field(description="Rolling vol of pro forma NAV returns, annualized")


class PnlRow(BaseModel):
    key: str
    sector: str | None = None
    weight: float
    pnl_usd: float
    pnl_pct_nav: float = Field(description="P&L / NAV at window start")
    pctr: float = Field(description="Risk share under the requested method, for the side-by-side view")
    risk_without_reward: bool = Field(description="PCTR above the high_pctr_flag threshold while P&L < 0")


class PnlContributions(Envelope):
    window: str
    method: Literal["factor", "historical"]
    group_by: Literal["position", "sector", "asset_class"]
    start: date
    end: date
    nav_start: float
    nav_end: float
    total_pnl_usd: float = Field(description="Σ P&L_i = NAV_end − NAV_start")
    total_pnl_pct_nav: float
    high_pctr_flag: float
    rows: list[PnlRow]


class RefreshResult(BaseModel):
    status: Literal["ok"]
    as_of: date
    last_refresh: str | None
    tickers: int = Field(description="Tickers downloaded into the cache")
    warnings: list[str] = Field(default_factory=list)


# ── Phase 3: editable portfolio ───────────────────────────────────────────────
class PositionIn(BaseModel):
    ticker: str = Field(min_length=1, max_length=12)
    side: Literal["long", "short"]
    shares: float | None = Field(None, description="Number of shares (positive). Give this or weight.")
    weight: float | None = Field(
        None, description="|Weight| as a decimal of NAV (0.05 = 5%). Give this or shares."
    )


class PortfolioIn(BaseModel):
    positions: list[PositionIn]


class PreviewRow(BaseModel):
    ticker: str
    side: Literal["long", "short"]
    shares: float | None = Field(description="Null when sized by weight and the ticker isn't cached yet")
    weight: float | None = Field(description="Signed weight; null when sized in shares and not cached yet")
    price: float | None = Field(description="Latest cached close; null if not cached yet")
    market_value: float | None
    name: str | None
    sector: str | None
    asset_class: str | None
    in_cache: bool


class PortfolioPreview(BaseModel):
    positions: list[PreviewRow]
    gross_exposure: float = Field(description="Σ|w| over positions with a known price")
    net_exposure: float
    long_exposure: float
    short_exposure: float
    count: int
    new_tickers: list[str] = Field(description="Tickers that will be downloaded on save")
    warnings: list[str] = Field(default_factory=list)


class PortfolioSaved(PortfolioPreview):
    holdings_version: str
    custom_portfolio: bool


class PortfolioState(BaseModel):
    holdings_version: str
    custom_portfolio: bool


class SecurityRow(BaseModel):
    ticker: str
    name: str
    sector: str
    asset_class: str
    in_cache: bool
    in_portfolio: bool


class SecuritySearch(BaseModel):
    query: str
    results: list[SecurityRow]


# ── Phase 3 · stress testing ──────────────────────────────────────────────────
class StressScenario(BaseModel):
    id: str
    name: str
    type: Literal["hypothetical", "historical", "custom"]
    description: str
    factor_shocks: dict[str, float] = Field(description="Factor return shocks, decimals (-0.2 = -20%)")
    rates_bp: float = Field(description="Parallel yield shock in basis points")
    sector_shocks: dict[str, float] = Field(description="Total return per shocked sector, decimals")
    start: date | None = None
    end: date | None = None


class StressScenarios(Envelope):
    scenarios: list[StressScenario]
    factors: list[str] = Field(description="Factors that accept a return shock (Rates is in bp)")
    sectors: list[str] = Field(description="Sectors that accept a sector shock")
    bond_durations: dict[str, float] = Field(description="Durations used for the rates path, by ticker")
    history_available: bool = Field(description="Whether the full-history cache for replays exists")


class CustomScenarioIn(BaseModel):
    name: str = Field("Custom scenario", max_length=80)
    factor_shocks: dict[str, float] = Field(default_factory=dict)
    rates_bp: float = 0.0
    sector_shocks: dict[str, float] = Field(default_factory=dict)


class StressRunIn(BaseModel):
    scenario_id: str | None = None
    custom: CustomScenarioIn | None = None


class StressPosition(BaseModel):
    ticker: str
    name: str | None
    sector: str
    asset_class: str
    market_value: float
    ret: float = Field(description="Shocked return of the position, decimal")
    pnl_usd: float
    pnl_pct_nav: float
    source: Literal["factor", "sector", "asset"]
    proxied: bool
    note: str | None


class StressGroupRow(BaseModel):
    key: str
    pnl_usd: float
    pnl_pct_nav: float


class StressResult(Envelope):
    scenario: StressScenario
    nav: float
    total_pnl_usd: float
    total_pnl_pct_nav: float
    post_stress_nav: float
    long_pnl_usd: float
    short_pnl_usd: float
    proxied_count: int
    positions: list[StressPosition]
    by_sector: list[StressGroupRow]
    by_asset_class: list[StressGroupRow]
    top_contributors: list[StressPosition]
    top_detractors: list[StressPosition]
    post_stress_limits: list[LimitRow]


# ── Phase 4 · natural-language scenarios (LLM drafts only; never P&L) ─────────
class ScenarioParseIn(BaseModel):
    text: str = Field(
        max_length=500, description="Plain-English scenario, e.g. 'oil spikes 40% and tech drops 15%'"
    )


class ScenarioParseOut(BaseModel):
    scenario: CustomScenarioIn = Field(description="Draft for the custom builder. Not run.")
    interpretation: str = Field(description="Restatement built in code from the validated scenario")
    warnings: list[str] = Field(default_factory=list)


class ScenarioParseStatus(BaseModel):
    enabled: bool = Field(description="LLM server reachable and the model is available")
    reachable: bool
    model: str
    detail: str | None = None
