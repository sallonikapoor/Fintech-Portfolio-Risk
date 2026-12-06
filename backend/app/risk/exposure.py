"""Exposure, concentration and liquidity. Pure functions: no I/O."""

from dataclasses import dataclass

import pandas as pd


def exposure_by_group(w: pd.Series, groups: pd.Series) -> pd.DataFrame:
    """Long, short, net, gross weight per group (as in the Streamlit sector table)."""
    df = pd.DataFrame({"g": groups, "l": w.clip(lower=0), "s": w.clip(upper=0), "w": w})
    out = df.groupby("g").agg(long=("l", "sum"), short=("s", "sum"), net=("w", "sum"))
    out["gross"] = out["long"] - out["short"]
    return out


@dataclass(frozen=True)
class Concentration:
    top5_share: float
    top10_share: float
    hhi: float
    effective_n: float


def concentration(w: pd.Series) -> Concentration:
    """Shares of gross held by the largest |w|, and HHI on gross-normalized weights."""
    a = w.abs()
    gross = float(a.sum())
    h = a / gross
    hhi = float((h**2).sum())
    return Concentration(
        top5_share=float(a.nlargest(5).sum() / gross),
        top10_share=float(a.nlargest(10).sum() / gross),
        hhi=hhi,
        effective_n=1 / hhi,
    )


def days_to_liquidate(qty: pd.Series, adv20: pd.Series, participation: float) -> pd.Series:
    """|qty| / (participation x ADV20). NaN where volume data is missing or zero."""
    ok = adv20.notna() & (adv20 > 0)
    return (qty.abs() / (participation * adv20)).where(ok)
