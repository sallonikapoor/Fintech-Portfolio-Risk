# ══════════════════════════════════════════════════════════════════════════════
# TAB 5 · Fund Risk Monitor
# Paste this block at the very bottom of app.py (column 0, no indentation).
# Relies on names app.py already has: st, pd, np, yf.
# Needs: pip install scikit-learn   (add scikit-learn to requirements.txt)
# ══════════════════════════════════════════════════════════════════════════════
import plotly.graph_objects as go
from plotly.subplots import make_subplots
from scipy.stats import norm
from sklearn.covariance import LedoitWolf

THEME_CSS = """<style>
.block-container {max-width: 1400px; padding-top: 1.5rem;}
footer {visibility: hidden;}
.nb-header {border-left: 6px solid #9b1c1c; padding: .2rem 0 .2rem 1rem; margin-bottom: 1.2rem;}
.nb-title {font-size: 1.9rem; font-weight: 700; letter-spacing: -.01em; color: #7f1d1d;}
.nb-sub {font-size: .9rem; color: #6b7280;}
[data-testid="stMetric"] {background: #ffffff; border: 1px solid #ead7d7; border-left: 4px solid #9b1c1c;
    border-radius: 8px; padding: .9rem 1rem; box-shadow: 0 1px 2px rgba(127, 29, 29, .08);}
[data-testid="stMetricLabel"] {color: #6b7280;}
[data-testid="stMetricValue"] {font-variant-numeric: tabular-nums; color: #1f2937;}
h5 {text-transform: uppercase; letter-spacing: .08em; font-size: .78rem !important; color: #7f1d1d;
    border-bottom: 2px solid #9b1c1c; padding-bottom: .4rem; margin-top: 2rem;}
[data-testid="stDataFrame"] {border: 1px solid #ead7d7; border-radius: 8px;}
</style>"""

FUND_NAME = "Cornell Capital Partners · Global Equity Long/Short (fictional)"
FUND_NAV = 500_000_000
WARN_AT = 0.80      # warn at 80% of a limit
HIGH_PCTR = 0.05    # "high" risk contribution for the risk-without-reward flag

LIMITS = {
    "single_name_max_abs_weight": 0.10,
    "sector_max_gross": 0.30,
    "sector_max_net": 0.20,
    "gross_exposure_max": 2.00,
    "net_exposure_max": 0.80,
    "top10_max_gross_share": 0.60,
    "var_99_1d_max_pct_nav": 0.03,
    "portfolio_vol_annual_max": 0.18,
    "single_name_max_pctr": 0.15,
    "beta_to_spy_max_abs": 0.80,
    "days_to_liquidate_max": 5,
}
PARTICIPATION = 0.20    # share of 20-day average daily volume we can trade per day

# ticker, sector, asset class, signed weight (% of NAV; negative = short)
_ROWS = [
    # longs
    ("AAPL", "Information Technology", "equity", 0.12),   # > 10% single-name limit
    ("MSFT", "Information Technology", "equity", 0.09),
    ("NVDA", "Information Technology", "equity", 0.08),
    ("GOOGL", "Communication Services", "equity", 0.07),
    ("AMZN", "Consumer Discretionary", "equity", 0.07),
    ("HD", "Consumer Discretionary", "equity", 0.04),
    ("JPM", "Financials", "equity", 0.07),
    ("V", "Financials", "equity", 0.05),
    ("UNH", "Health Care", "equity", 0.06),
    ("LLY", "Health Care", "equity", 0.05),
    ("XOM", "Energy", "equity", 0.06),
    ("CAT", "Industrials", "equity", 0.05),
    ("PG", "Consumer Staples", "equity", 0.05),
    ("COST", "Consumer Staples", "equity", 0.04),
    ("LIN", "Materials", "equity", 0.04),
    ("NEE", "Utilities", "equity", 0.04),
    ("TLT", "Fixed Income", "bond ETF proxy", 0.08),
    ("LQD", "Fixed Income", "bond ETF proxy", 0.04),
    # shorts (INTC makes IT gross 35% > 30% limit)
    ("INTC", "Information Technology", "equity", -0.06),
    ("PYPL", "Financials", "equity", -0.05),
    ("NKE", "Consumer Discretionary", "equity", -0.05),
    ("BA", "Industrials", "equity", -0.05),
    ("PFE", "Health Care", "equity", -0.05),
    ("VZ", "Communication Services", "equity", -0.05),
    ("SPY", "Multi-Sector", "equity ETF", -0.25),          # market hedge
]
FUND = pd.DataFrame(_ROWS, columns=["ticker", "sector", "asset_class", "weight"]).set_index("ticker")
NON_GICS = ["Fixed Income", "Multi-Sector"]

# factor model: observable ETF proxies (simplified, transparent stand-in for a Barra-style model)
FACTOR_NAMES = ["Market", "Size", "Value", "Momentum", "Quality", "Low Vol", "Rates", "Credit", "Oil"]
FACTOR_TICKERS = ["SPY", "IWM", "IWD", "IWF", "MTUM", "QUAL", "USMV", "IEF", "HYG", "USO"]
LAMBDA_EWMA = 0.94      # RiskMetrics decay for the factor covariance
RATES_DURATION = 7.5    # assumed effective duration of the IEF proxy: +100bp -> -7.5% on the Rates factor

# illustrative stress scenarios: (name, {factor: shock}, {sector: direct shock})
SCENARIOS = [
    ("Market crash (SPY -20%)", {"Market": -0.20}, {}),
    ("Rate shock (+100bp)", {"Rates": -0.01 * RATES_DURATION}, {}),
    ("Credit blowout (HYG-IEF -5%)", {"Credit": -0.05}, {}),
    ("Oil collapse (-30%)", {"Oil": -0.30}, {}),
    ("Momentum unwind (-8%)", {"Momentum": -0.08}, {}),
    ("Tech selloff (IT -15%)", {}, {"Information Technology": -0.15}),
    ("2008-style (SPY -35%, credit -10%, oil -40%)", {"Market": -0.35, "Credit": -0.10, "Oil": -0.40}, {}),
]


@st.cache_data(ttl=3600, show_spinner="Downloading fund prices…")
def fund_prices(tickers: tuple):
    raw = yf.download(list(tickers), period="3y", auto_adjust=True, progress=False)
    return raw["Close"], raw["Volume"]


# ── pure math (no Streamlit, no I/O) ─────────────────────────────────────────
def risk_contributions(w: np.ndarray, cov: np.ndarray):
    """Returns sigma_p, MCTR, CTR, PCTR for signed weights w and covariance cov."""
    sigma = float(np.sqrt(w @ cov @ w))
    mctr = cov @ w / sigma
    ctr = w * mctr
    return sigma, mctr, ctr, ctr / sigma


def hist_var(r: pd.Series, alpha: float) -> float:
    return float(-np.quantile(r, 1 - alpha))


def hist_es(r: pd.Series, alpha: float = 0.975) -> float:
    thr = np.quantile(r, 1 - alpha)
    return float(-r[r <= thr].mean())


def factor_returns(r: pd.DataFrame) -> pd.DataFrame:
    """Factor return series built from ETF returns (spreads where noted in the spec)."""
    return pd.DataFrame({
        "Market": r["SPY"], "Size": r["IWM"] - r["SPY"], "Value": r["IWD"] - r["IWF"],
        "Momentum": r["MTUM"] - r["SPY"], "Quality": r["QUAL"] - r["SPY"],
        "Low Vol": r["USMV"] - r["SPY"], "Rates": r["IEF"],
        "Credit": r["HYG"] - r["IEF"], "Oil": r["USO"],
    })


def fit_factor_model(R: np.ndarray, F: np.ndarray):
    """OLS of each asset's returns on factor returns. Returns B (N x K) and residual variances d (N,)."""
    X = np.column_stack([np.ones(len(F)), F])
    coef = np.linalg.lstsq(X, R, rcond=None)[0]
    resid = R - X @ coef
    d = (resid ** 2).sum(axis=0) / (len(F) - X.shape[1])
    return coef[1:].T, d


def ewma_cov(F: np.ndarray, lam: float = 0.94) -> np.ndarray:
    """Vectorized EWMA covariance, zero-mean, seeded with the sample covariance."""
    T = len(F)
    wts = (1 - lam) * lam ** np.arange(T - 1, -1, -1)
    return lam ** T * np.cov(F.T) + (F.T * wts) @ F


def factor_decomposition(w: np.ndarray, B: np.ndarray, Fc: np.ndarray, d: np.ndarray):
    """Returns exposures x, per-factor variance shares, specific share, total variance."""
    x = B.T @ w
    Fx = Fc @ x
    fvar, svar = float(x @ Fx), float((w ** 2 * d).sum())
    total = fvar + svar
    return x, x * Fx / total, svar / total, total


def apply_shock(w, B, factor_names, factor_shocks, sectors, sector_shocks) -> np.ndarray:
    """Position P&L (fraction of NAV) = w * (B @ factor shock + direct sector shock)."""
    s = np.array([factor_shocks.get(f, 0.0) for f in factor_names])
    asset = B @ s + np.array([sector_shocks.get(sec, 0.0) for sec in sectors])
    return w * asset


def make_check(limit_id: str, scope: str, value: float, limit: float) -> dict:
    u = value / limit
    status = "breach" if u > 1 else "warning" if u >= WARN_AT else "ok"
    icon = {"breach": "🔴", "warning": "🟠", "ok": "🟢"}[status]
    return {"Status": f"{icon} {status}", "_status": status, "Limit": limit_id,
            "Scope": scope, "Value": round(value, 4), "Max": limit, "Util %": u * 100}


# ── page ─────────────────────────────────────────────────────────────────────
def render_fund_monitor():
    st.markdown(THEME_CSS, unsafe_allow_html=True)
    st.markdown(f'<div class="nb-header"><div class="nb-title">Portfolio Risk Room</div>'
                f'<div class="nb-sub">{FUND_NAME}</div></div>', unsafe_allow_html=True)
    st.caption(
        f"{FUND_NAME} · NAV ${FUND_NAV/1e6:,.0f}M · pro forma (current holdings held constant) · "
        "252d covariance (factor model or Ledoit-Wolf, selectable) · adjusted-close prices · bonds and factors via ETF proxies"
    )

    tick = list(FUND.index)
    close, volume = fund_prices(tuple(sorted(set(tick) | set(FACTOR_TICKERS))))
    px = close.sort_index().ffill(limit=3)
    bad = px.columns[px.isna().mean() > 0.05].tolist()
    if bad:
        st.warning(f"Dropped tickers with more than 5% missing data: {bad}")
    px = px.drop(columns=bad).dropna()
    missing = [t for t in tick if t not in px.columns]
    if missing or "SPY" not in px.columns:
        st.error(f"Cannot compute: no usable prices for {missing or ['SPY']}. Fix the ticker list and retry.")
        return

    factor_ok = all(t in px.columns for t in FACTOR_TICKERS)
    if not factor_ok:
        st.warning("Factor ETF prices unavailable "
                   f"({[t for t in FACTOR_TICKERS if t not in px.columns]}): factor model and stress tests are off; "
                   "using Ledoit-Wolf covariance only.")

    w = FUND["weight"]
    wv = w.values
    p1 = px.iloc[-1][tick]
    qty = w * FUND_NAV / p1                          # shares, held constant
    cash = FUND_NAV - float((qty * p1).sum())

    # liquidity: days to liquidate at 20% of 20-day average volume
    adv20 = volume.sort_index().reindex(columns=tick).tail(20).mean()
    liq_ok = adv20.notna() & (adv20 > 0)
    if not liq_ok.all():
        st.warning(f"No usable volume data for {list(adv20.index[~liq_ok])}; liquidity not checked for them.")
    days_liq = (qty.abs() / (PARTICIPATION * adv20)).where(liq_ok)
    rets = px.pct_change().dropna()
    r_p = pd.Series(rets[tick].values @ wv, index=rets.index)   # cash earns 0
    r_m = rets["SPY"]

    # covariance (last 252 days): Ledoit-Wolf, and the factor model when factor ETFs are available
    R252 = rets[tick].tail(252)
    cov_lw = LedoitWolf().fit(R252.values).covariance_
    if factor_ok:
        Fr = factor_returns(rets).loc[R252.index]
        B, d = fit_factor_model(R252.values, Fr.values)
        Ff = ewma_cov(Fr.values, LAMBDA_EWMA)
        cov_fm = B @ Ff @ B.T + np.diag(d)
    method = st.radio("Covariance for risk contributions",
                      ["Factor model", "Ledoit-Wolf"] if factor_ok else ["Ledoit-Wolf"], horizontal=True)
    cov = cov_fm if method == "Factor model" else cov_lw
    sigma_d, mctr, ctr, pctr = risk_contributions(wv, cov)
    sigma_a = sigma_d * np.sqrt(252)

    # VaR / ES / beta
    last500 = r_p.tail(500)
    var95, var99 = hist_var(last500, 0.95), hist_var(last500, 0.99)
    es975 = hist_es(last500, 0.975)
    var99_param = float(norm.ppf(0.99) * sigma_d)
    c = np.cov(pd.concat([r_p, r_m], axis=1).tail(252).values.T)
    beta = float(c[0, 1] / c[1, 1])

    # exposure
    gross, net = float(w.abs().sum()), float(w.sum())
    sec = (FUND.assign(l=w.clip(lower=0), s=w.clip(upper=0))
           .groupby("sector").agg(long=("l", "sum"), short=("s", "sum"), net=("weight", "sum")))
    sec["gross"] = sec["long"] - sec["short"]
    top10_share = float(w.abs().nlargest(10).sum() / gross)

    # limit checks
    L = LIMITS
    checks = []
    for t in FUND.index[FUND["asset_class"] == "equity"]:           # single-name limit: stocks only
        checks.append(make_check("single_name_max_abs_weight", f"position:{t}", abs(w[t]), L["single_name_max_abs_weight"]))
    for s in sec.index.difference(NON_GICS):
        checks.append(make_check("sector_max_gross", f"sector:{s}", sec.loc[s, "gross"], L["sector_max_gross"]))
        checks.append(make_check("sector_max_net", f"sector:{s}", abs(sec.loc[s, "net"]), L["sector_max_net"]))
    for i, t in enumerate(tick):
        checks.append(make_check("single_name_max_pctr", f"position:{t}", max(float(pctr[i]), 0.0), L["single_name_max_pctr"]))
    for t in days_liq.dropna().index:
        checks.append(make_check("days_to_liquidate_max", f"position:{t}", float(days_liq[t]), L["days_to_liquidate_max"]))
    checks += [
        make_check("gross_exposure_max", "portfolio", gross, L["gross_exposure_max"]),
        make_check("net_exposure_max", "portfolio", net, L["net_exposure_max"]),
        make_check("top10_max_gross_share", "portfolio", top10_share, L["top10_max_gross_share"]),
        make_check("var_99_1d_max_pct_nav", "portfolio", var99, L["var_99_1d_max_pct_nav"]),
        make_check("portfolio_vol_annual_max", "portfolio", sigma_a, L["portfolio_vol_annual_max"]),
        make_check("beta_to_spy_max_abs", "portfolio", abs(beta), L["beta_to_spy_max_abs"]),
    ]
    lim = pd.DataFrame(checks).sort_values("Util %", ascending=False)
    breaches = lim[lim["_status"] == "breach"]
    if len(breaches):
        names = ", ".join(f"{r.Limit} ({r.Scope})" for r in breaches.head(6).itertuples())
        st.error(f"🚨 {len(breaches)} active limit breaches: {names}"
                 + (" …" if len(breaches) > 6 else ""))

    # KPI row
    k = st.columns(6)
    k[0].metric("NAV", f"${FUND_NAV/1e6:,.0f}M")
    k[1].metric("Gross / Net", f"{gross:.0%} / {net:.0%}")
    k[2].metric("Ex-ante vol (ann.)", f"{sigma_a:.1%}",
                help=f"{method}. Ledoit-Wolf cross-check: {float(np.sqrt(wv @ cov_lw @ wv) * np.sqrt(252)):.1%}")
    k[3].metric("1-day 99% VaR (hist)", f"{var99:.2%}", help=f"≈ ${var99*FUND_NAV/1e6:,.1f}M. Parametric: {var99_param:.2%}")
    k[4].metric("ES 97.5% (hist)", f"{es975:.2%}")
    k[5].metric("Beta to SPY (252d)", f"{beta:.2f}")

    # limit table
    st.markdown("##### Limit utilization (worst first)")
    st.dataframe(
        lim.head(12)[["Status", "Limit", "Scope", "Value", "Max", "Util %"]],
        column_config={"Util %": st.column_config.ProgressColumn(min_value=0, max_value=150, format="%.0f%%")},
        hide_index=True,
    )

    # sector exposure
    fig_s = go.Figure()
    fig_s.add_bar(y=sec.index, x=sec["long"], orientation="h", name="Long", marker_color="#16a34a")
    fig_s.add_bar(y=sec.index, x=sec["short"], orientation="h", name="Short", marker_color="#dc2626")
    fig_s.add_scatter(y=sec.index, x=sec["net"], mode="markers", name="Net",
                      marker=dict(symbol="diamond", size=11, color="#0f172a"))
    fig_s.update_layout(title="Sector exposure (% of NAV)", barmode="relative",
                        xaxis_tickformat=".0%", height=420)
    st.plotly_chart(fig_s)

    # P&L contribution vs risk contribution
    st.markdown("##### Are we paid for the risk we take?")
    win = st.radio("P&L window", ["1M", "3M", "YTD", "1Y"], index=2, horizontal=True)
    t1 = px.index[-1]
    t0 = {"1M": t1 - pd.DateOffset(months=1), "3M": t1 - pd.DateOffset(months=3),
          "YTD": pd.Timestamp(t1.year - 1, 12, 31), "1Y": t1 - pd.DateOffset(years=1)}[win]
    p0 = px.loc[:t0].iloc[-1][tick]
    pnl = qty * (p1 - p0)
    nav0 = cash + float((qty * p0).sum())
    contrib = pnl / nav0

    tbl = pd.DataFrame({"Sector": FUND["sector"], "Weight": w, "P&L $": pnl, "P&L % NAV": contrib,
                        "MCTR": mctr, "CTR": ctr, "PCTR": pctr, "Days to liquidate": days_liq}, index=tick)
    tbl["Flag"] = np.where((tbl["PCTR"] > HIGH_PCTR) & (tbl["P&L % NAV"] < 0), "⚠ risk without reward", "")

    order = tbl["PCTR"].abs().sort_values(ascending=False).index
    plot = tbl.loc[order[:15], ["PCTR", "P&L % NAV"]].copy()
    if len(order) > 15:
        rest = tbl.loc[order[15:]]
        plot.loc["Other"] = [rest["PCTR"].sum(), rest["P&L % NAV"].sum()]

    fig = make_subplots(rows=1, cols=2, shared_yaxes=True, horizontal_spacing=0.04,
                        subplot_titles=("Risk contribution (PCTR, % of total risk)",
                                        f"P&L contribution ({win}, % of starting NAV)"))
    fig.add_bar(y=plot.index, x=plot["PCTR"], orientation="h", name="PCTR",
                marker_color=["#374151" if v >= 0 else "#9ca3af" for v in plot["PCTR"]], row=1, col=1)
    fig.add_bar(y=plot.index, x=plot["P&L % NAV"], orientation="h", name="P&L",
                marker_color=["#16a34a" if v >= 0 else "#dc2626" for v in plot["P&L % NAV"]], row=1, col=2)
    fig.update_yaxes(autorange="reversed")
    fig.update_xaxes(tickformat=".0%")
    fig.update_layout(height=560, showlegend=False)
    st.plotly_chart(fig)
    st.caption("Light gray risk bars (negative PCTR) are hedges: they reduce portfolio risk.")

    st.dataframe(
        tbl.loc[order].style.format({"Weight": "{:.1%}", "P&L $": "{:,.0f}", "P&L % NAV": "{:.2%}",
                                     "MCTR": "{:.4f}", "CTR": "{:.5f}", "PCTR": "{:.1%}",
                                     "Days to liquidate": "{:.2f}"})
    )

    # factor exposures
    st.markdown("##### Factor exposures (ETF-proxy factor model)")
    if factor_ok:
        x_fac, f_share, s_share, total_var = factor_decomposition(wv, B, Ff, d)
        wb = np.zeros(len(tick))
        wb[tick.index("SPY")] = 1.0                 # benchmark = 100% SPY
        te = float(np.sqrt((wv - wb) @ cov @ (wv - wb)) * np.sqrt(252))
        fa, fb, fc = st.columns(3)
        fa.metric("Factor share of variance", f"{1 - s_share:.0%}")
        fb.metric("Specific (stock-picking) share", f"{s_share:.0%}")
        fc.metric("Tracking error vs SPY (ann.)", f"{te:.1%}", help=f"Using the {method} covariance.")
        fig_f = go.Figure(go.Bar(x=FACTOR_NAMES, y=x_fac, marker_color="#7f1d1d"))
        fig_f.update_layout(title="Portfolio beta to each factor", yaxis_title="Beta (unitless)", height=360)
        st.plotly_chart(fig_f)
        st.dataframe(pd.DataFrame({"Factor": FACTOR_NAMES, "Exposure (beta)": x_fac,
                                   "Share of variance": f_share}).style.format(
            {"Exposure (beta)": "{:.3f}", "Share of variance": "{:.1%}"}), hide_index=True)
        st.caption("Factor betas come from 252d OLS of each holding on ETF factor returns; "
                   "factor covariance is EWMA (λ=0.94). Negative shares mean a factor is hedging the book.")
    else:
        st.info("Factor ETF data unavailable, so the factor model is off.")

    # stress tests
    st.markdown("##### Stress tests")
    st.caption("P&L = weight × (factor betas · factor shock) + any direct sector shock. Shocks are illustrative, "
               "not forecasts. Bond proxies respond through their beta to the Rates (IEF) factor.")
    if factor_ok:
        sc1, sc2, sc3 = st.columns(3)
        m_shock = sc1.slider("Custom: market shock (SPY %)", -40, 10, -10) / 100
        bp_shock = sc2.slider("Custom: rate shock (bp, + = yields up)", -200, 300, 100)
        sec_pick = sc3.selectbox("Custom: sector shock", ["(none)"] + sorted(set(FUND["sector"]) - set(NON_GICS)))
        sec_pct = sc3.slider("Custom: sector move (%)", -30, 10, -15) / 100
        scen = SCENARIOS + [("Custom", {"Market": m_shock, "Rates": -bp_shock / 10000 * RATES_DURATION},
                             {} if sec_pick == "(none)" else {sec_pick: sec_pct})]
        sectors_list = FUND["sector"].tolist()
        pos_pnl, rows = {}, []
        for name, fs, ss in scen:
            pp = apply_shock(wv, B, FACTOR_NAMES, fs, sectors_list, ss)
            pos_pnl[name] = pp
            wi = int(np.argmin(pp))
            rows.append({"Scenario": name, "P&L % NAV": pp.sum(), "P&L $": pp.sum() * FUND_NAV,
                         "Worst position": f"{tick[wi]} ({pp[wi]:.2%})"})
        sdf = pd.DataFrame(rows)
        fig_st = go.Figure(go.Bar(y=sdf["Scenario"], x=sdf["P&L % NAV"], orientation="h",
                                  marker_color=["#16a34a" if v >= 0 else "#dc2626" for v in sdf["P&L % NAV"]]))
        fig_st.update_layout(title="Scenario P&L (% of NAV)", xaxis_tickformat=".1%", height=380)
        fig_st.update_yaxes(autorange="reversed")
        st.plotly_chart(fig_st)
        st.dataframe(sdf.style.format({"P&L % NAV": "{:.2%}", "P&L $": "{:,.0f}"}), hide_index=True)
        pick = st.selectbox("Position-level P&L for scenario", list(pos_pnl))
        pser = pd.Series(pos_pnl[pick], index=tick).sort_values()
        fig_p = go.Figure(go.Bar(y=pser.index, x=pser.values, orientation="h",
                                 marker_color=["#16a34a" if v >= 0 else "#dc2626" for v in pser.values]))
        fig_p.update_layout(title=f"{pick}: P&L by position (% of NAV)", xaxis_tickformat=".2%", height=520)
        st.plotly_chart(fig_p)
    else:
        st.info("Factor ETF data unavailable, so stress tests are off.")

    # numerical invariants (spec section 5.6)
    inv = {
        "ΣPCTR = 1": bool(np.isclose(pctr.sum(), 1.0, rtol=0, atol=1e-8)),
        "ΣCTR = σ_p": bool(np.isclose(ctr.sum(), sigma_d, rtol=1e-8, atol=1e-12)),
        "ΣP&L = NAV_t1 − NAV_t0": bool(np.isclose(float(pnl.sum()), FUND_NAV - nav0, rtol=1e-9, atol=1e-3)),
        "Σ is PSD (min eigenvalue ≥ −1e-10)": bool(np.linalg.eigvalsh(cov).min() >= -1e-10),
        "Position weights (from shares × price) + cash = 1": bool(
            np.isclose(float((qty * p1).sum()) / FUND_NAV + cash / FUND_NAV, 1.0)
            and np.isclose(float((qty * p1).sum()) / FUND_NAV, wv.sum())),
        "Parametric VaR = z × σ × NAV": bool(np.isclose(var99_param * FUND_NAV, norm.ppf(0.99) * sigma_d * FUND_NAV)),
    }
    if factor_ok:
        inv["Factor shares + specific share = 1"] = bool(np.isclose(f_share.sum() + s_share, 1.0, rtol=0, atol=1e-8))
        inv["Factor variance + specific variance = wᵀΣw"] = bool(
            np.isclose(total_var, float(wv @ cov_fm @ wv), rtol=1e-8, atol=0))
        s_chk = np.array([SCENARIOS[0][1].get(f, 0.0) for f in FACTOR_NAMES])
        inv["Stress P&L = factor exposure · shock"] = bool(
            np.isclose(pos_pnl[SCENARIOS[0][0]].sum(), float(x_fac @ s_chk), rtol=1e-9, atol=1e-12))
    with st.expander("Numerical checks"):
        for name, ok in inv.items():
            st.write(("✅ " if ok else "❌ ") + name)
        if not all(inv.values()):
            st.error("An invariant failed. Do not trust the numbers above.")

    


with tab5:
    render_fund_monitor()
