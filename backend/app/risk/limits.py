"""Limit evaluation. Pure functions: no I/O. make_check mirrors fund_monitor_tab.py."""

from dataclasses import dataclass
from typing import Literal

Status = Literal["ok", "warning", "breach"]


@dataclass(frozen=True)
class LimitCheck:
    limit_id: str
    scope: str
    value: float
    limit: float
    utilization: float
    status: Status


def make_check(limit_id: str, scope: str, value: float, limit: float, warn_at: float) -> LimitCheck:
    u = value / limit
    status: Status = "breach" if u > 1 else "warning" if u >= warn_at else "ok"
    return LimitCheck(limit_id, scope, float(value), float(limit), float(u), status)
