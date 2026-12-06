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
