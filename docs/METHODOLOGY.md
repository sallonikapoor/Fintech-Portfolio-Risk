# Methodology

Applies to the API in `backend/`. The formulas marked **(ported)** are copied from `fund_monitor_tab.py`, so the API and the Streamlit app give the same numbers for the same prices. All values are decimals (0.12 = 12%). Daily figures are annualized with √252.

## Inputs
- **Holdings**: the 25 signed target weights `w` in `data/seed/portfolio.csv`, on NAV = $500M. Shares are `qty = w × NAV / P_latest` and are held constant (**pro forma, current holdings**). Cash = `NAV − Σ qty × P_latest`, earns 0. (ported)
- **Prices**: about 2 years of Yahoo daily data, read from `data/cache/prices.parquet`. All calculations use the adjusted close, as the Streamlit app does. Gaps are forward-filled up to 3 days, and tickers with more than 5% missing data are dropped with a warning. (ported)

## Exposure and concentration
- **Gross / net / long / short**: `Σ|w|`, `Σw`, `Σ max(w,0)`, `Σ min(w,0)`.
- **Sector (or asset class) exposure**: the same sums within each group. (ported)
- **Top-N share of gross** (top-5 and top-10): `Σ` of the N largest `|w|` divided by `Σ|w|`. (top-10 ported)
- **HHI / effective N**: `h_i = |w_i| / Σ|w|`, `HHI = Σ h_i²`, `N_eff = 1/HHI`. These measure how concentrated the book is.
- **Days to liquidate**: `|qty| / (0.20 × ADV20)`, where ADV20 is the 20-day average volume. It shows how long an exit would take at 20% participation. (ported)

## Returns and history
- **Portfolio daily return `r_p`** = `R · w` (constant weights). It is used for historical VaR, ES and beta. (ported)
- **Pro forma NAV series** = `cash + Σ qty × P_t`. It is used for the performance chart, period returns, drawdown and realized vol.
- **Period return** = `NAV_t1 / NAV_t0 − 1`, where `t0` is the last close on or before the anchor: the prior day (1D), 7 days back (1W), the end of the prior month (MTD), quarter (QTD) or year (YTD), one year back (1Y), or the first cached day (since start).
- **Drawdown** = `NAV_t / max_{s≤t} NAV_s − 1`. Max drawdown is the minimum; current drawdown is the last value.
- **Realized vol (21/63/252d)** = `std(last n daily NAV returns) × √252`. **Rolling 21d / 63d vol** is the same over a moving window.
- **Single-name vol**: realized 21/63/252d on each holding's daily returns. **EWMA vol** = `√((λ^T s² + Σ_t (1−λ) λ^(T−1−t) r_t²) × 252)` over the last 252 days with λ = 0.94, which is zero-mean and seeded with the sample variance (the diagonal of the factor-model EWMA convention). It weights recent days more heavily.

## Risk model (252-day window)
- **Historical covariance**: Ledoit-Wolf shrunk covariance of daily holding returns. (ported)
- **Factor model**: OLS of each holding on 9 ETF-proxy factors (`config/factors.yaml`) gives `B` and residual variance `d`. The factor covariance `F` is EWMA with λ = 0.94, seeded with the sample covariance. `Σ = B F Bᵀ + diag(d)`. This is the default method. (ported)
- **σ_p** = `√(wᵀΣw)`; **MCTR** = `(Σw)/σ_p`; **CTR** = `w × MCTR` (sums to σ_p); **PCTR** = `CTR/σ_p` (sums to 1, and a negative value marks a hedge). (ported)
- **Factor exposures** `x = Bᵀw`. Factor share = `x_k (F x)_k / σ²`, specific share = `wᵀ diag(d) w / σ²`. The shares sum to 1. (ported)
- **Tracking error vs SPY** = `√((w − w_b)ᵀ Σ (w − w_b))`, where `w_b` is 100% SPY. (ported)
- **Beta to SPY** = `cov(r_p, r_SPY) / var(r_SPY)` over 252 days. (ported)

## Tail risk (1-day)
- **Historical VaR 95/99** = `−quantile(r_p over the last 500 days, 1 − α)`. (ported)
- **Parametric VaR** = `z_α × σ_p,daily` (default method). Multiply by NAV for dollars. (ported)
- **Expected Shortfall 97.5%** = the mean loss of `r_p` at or beyond the 2.5% quantile. (ported)

## P&L contribution
- `PnL_i = qty_i × (P_i,t1 − P_i,t0)`, contribution = `PnL_i / NAV_t0`. `Σ PnL_i = NAV_t1 − NAV_t0`. (ported)
- Windows: 1D, 1W, MTD, 1M, 3M, YTD, 1Y, since start. `t0` is chosen as for period returns. Groups are plain sums of position rows.
- **Risk without reward flag** = `PCTR > 5%` and `P&L < 0` over the window (the threshold is `high_pctr_flag` in limits.yaml). (ported)

## Limits
- Utilization = value / limit. The status is **breach** above 100%, **warning** at 80% or more, and **ok** otherwise. The checks, their scopes and the thresholds are the same as in the Streamlit app (`config/limits.yaml`). (ported)

## Editable portfolio (sizing)

- **Weight → shares:** `shares = |w| × NAV / P_latest` (adjusted close at the latest cached date, unrounded). Shares are stored. *The position is sized so it is worth that share of NAV today.*
- **Shares → weight:** `w = sign × shares × P_latest / NAV`, where sign = +1 long, −1 short. NAV is fixed at $500M; cash = NAV − Σ w·NAV.
- **Preview totals:** gross = Σ|w|, net = Σw, long = Σ w⁺, short = Σ w⁻ (the same definitions as the summary).

## Stress testing (estimates, ETF-proxy factors)

- **Factor shock:** `r_i = Σ_k β_ik · shock_k` with the 252-day factor betas; `P&L_i = MV_i · r_i` (signed MV, so shorts gain when prices fall). *What the position would do if each factor moved by the shock and nothing else happened.*
- **Rates shock (Δy in bp):** bond ETF proxies `r_i = −D_i · Δy` (TLT 17, IEF 7.5, LQD 8.5, HYG 3.5), with their Rates beta excluded. Others: `r_i = β_i,Rates · (−7.5 · Δy)`, since the Rates factor is IEF's return. *Price falls about duration × the yield rise.*
- **Sector shock:** every position in a shocked sector returns the shock (it replaces the factor path). Positions in other sectors move only through any factor shocks also set; with none, they are unchanged.
- **Totals:** total P&L = Σ P&L_i; post-stress NAV = NAV + total; long/short split by the sign of MV. Roll-ups by sector and asset class sum P&L_i.
- **Post-stress limits:** gross, net, single-name and sector limits re-evaluated on `w'_i = MV_i (1 + r_i) / (NAV + P&L)`.
- **Historical replay:** `r_i = P_i(t1) / P_i(t0) − 1` on adjusted closes, with t0 = first trading day ≥ window start and t1 = last trading day ≤ window end. Applied to today's MV. Windows: 2008-09-02→2008-11-20, 2020-02-19→2020-03-23, 2022-01-03→2022-10-12. *What today's book would have done if each holding repeated its crisis return.*
- **Proxied positions:** with no price at t0 or t1, `r_i = β_i,SPY × r_SPY`, using the current 252-day beta. Always flagged "proxied". If SPY itself lacks data, the replay errors.

## Natural-language scenarios (AI-assisted drafting)

A local open-source LLM (default Llama 3.2 3B via Ollama) translates a plain-English description into the same structure the custom builder uses: factor shocks (decimal returns), rates (bp) and sector shocks (decimal returns). Its output is constrained to that JSON schema, then validated in code. Unknown names are dropped, values are clamped to ±100% and ±500 bp, an obviously wrong single-shock sign is flipped, and assumed sizes are flagged. The restatement ("Understood as: …") is built in code. **The LLM never computes P&L and never runs a scenario.** The draft is loaded into the builder for review, and only the user's Run sends it to the stress engine above.
