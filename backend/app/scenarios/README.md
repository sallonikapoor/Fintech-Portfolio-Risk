# Stress scenarios

`engine.py` is pure (no I/O). `apply_shock(book, factor_shocks, asset_shocks, *, rates_bp, sector_shocks, proxied) -> ScenarioResult`.

- **Factor shocks**: returns of the ETF-proxy factors in `config/factors.yaml` (Market −0.20 = SPY −20%). P&L_i = MV_i · Σ β_ik · shock_k.
- **Rates** are given in basis points. Bond proxies (securities with a `duration`) move −D·Δy and their Rates beta is excluded; others move β_Rates · (−D_IEF·Δy).
- **Sector shocks** replace the factor path for positions in that sector.
- **Asset shocks** (historical replay) replace everything for that ticker; `proxied` marks the ones estimated from beta × SPY.

`services/stress.py` loads presets from `config/scenarios.yaml`, builds the `StressBook` from the analytics snapshot, and handles historical windows.
