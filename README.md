# Portfolio Risk Room

## Natural-language stress scenarios (local LLM setup)

On the **Stress Testing** page you can type a scenario in plain English ("Oil spikes 40% and tech sells off 15%"). A free, open-source model running on your machine turns it into a draft. The draft fills the custom-scenario builder, where you check it and click **Run**. The model only translates text into shocks: every P&L number comes from the risk engine, and nothing runs until you click Run. Nothing leaves your machine.

1. **Install Ollama** from https://ollama.com (the macOS/Windows app, or the Linux install script).
2. **Pull the default model** (Llama 3.2, 3B parameters, about 2 GB download):
   ```sh
   ollama pull llama3.2:3b
   ```
3. **Make sure Ollama is running.** Open the desktop app, or run `ollama serve`. It listens on `http://localhost:11434`.
4. Start the app as usual (`make dev`). No environment changes are needed for the defaults. The "Describe a scenario" box appears when the API can reach the model. If not, the box explains what's missing and the manual builder still works.

The first request after Ollama starts can take 10 to 30 s while the model loads. Later ones take about a second.

**Optional settings** (environment variables for the API; see `config/settings.example.env`):

| Variable | Default | Use |
| :-- | :-- | :-- |
| `LLM_MODEL` | `llama3.2:3b` | `llama3.1:8b` is noticeably more accurate on machines with 16 GB+ RAM (`ollama pull llama3.1:8b`). Any other pulled model works too. |
| `LLM_BASE_URL` | `http://localhost:11434/v1` | Any OpenAI-compatible server: Groq, OpenRouter, a vLLM server, etc. |
| `LLM_API_KEY` | empty | Bearer token for hosted servers. Not needed for Ollama. |
| `LLM_TIMEOUT_S` | `60` | Per-request timeout. |

Endpoints: `POST /api/stress/parse` (text → draft scenario, never run) and `GET /api/stress/parse/status`.

**Limits.** Small models make mistakes, so always check the numbers and signs before running. The API drops unknown factors and sectors, clamps extreme values (±100%, ±500 bp), fixes a single shock whose sign contradicts your wording, and flags assumed magnitudes. It can't catch every error in multi-shock text.
A Streamlit app for analyzing equity portfolios and monitoring the risk of a long/short fund. Built by a Cornell Fintech team in Fall 2026.

The app has three parts:

- **Portfolio Lab:** build a portfolio from any set of tickers and analyze it with mean-variance optimization, the efficient frontier, and risk metrics.
- **Discovery Mode:** test random S&P 500 portfolios and report the one with the highest Sharpe ratio.
- **Risk Room:** monitor a fictional $500M long/short equity fund against a set of risk limits, with a factor model and stress tests.

## Features

### Portfolio Lab

- Mean-variance optimization (SLSQP): max Sharpe, min variance, utility-optimal, and equal weight
- Efficient frontier with the capital market line
- Risk tolerance presets or a custom risk-aversion (λ) slider
- Constraints on max weight, min weight, and number of holdings
- Historical VaR and CVaR
- Sortino, Calmar, and Omega ratios, skewness, and kurtosis
- Rolling 60-day beta vs. SPY, rolling Sharpe, and rolling volatility
- Risk contribution by asset
- Comparison of your portfolio against max Sharpe, min volatility, and equal weight

### Discovery Mode

- Samples random portfolios from the S&P 500 (ticker list loaded at runtime)
- Sector filters: Technology, Healthcare, Financials, Energy, Consumer Staples, Industrials, Consumer Discretionary
- 5 to 20 stocks per portfolio, 10 to 5,000 iterations
- Live progress bar and Sharpe history chart

### Risk Room (`fund_monitor_tab.py`)

Monitors a fictional fund: Cornell Capital Partners Global Equity Long/Short, with a $500M NAV and 25 positions (18 long, 7 short, including a SPY hedge).

- **Exposure:** gross, net, and sector exposure (long and short)
- **Risk metrics:** ex-ante volatility, 1-day 95% and 99% historical VaR, 97.5% expected shortfall, beta to SPY, and days to liquidate at 20% of average daily volume
- **Risk limits:** 11 limits, including single-name weight, sector gross and net, gross and net exposure, VaR, volatility, beta, and liquidity. Each shows OK (under 80% of the limit), warning (80 to 100%), or breach (over 100%).
- **Risk vs. return:** compares each position's share of total risk with its P&L and flags positions that add over 5% of the risk while losing money
- **Factor model:** 9 factors (market, size, value, momentum, quality, low volatility, rates, credit, oil) tracked with ETFs. Betas come from 252-day regressions, and factor covariance uses EWMA (λ = 0.94). Ledoit-Wolf covariance is available as an alternative.
- **Stress tests:** 7 preset scenarios (market crash, rate shock, credit blowout, oil collapse, momentum unwind, tech selloff, 2008-style crisis) plus a custom scenario
- **Model checks:** consistency checks that run each time, such as risk contributions summing to 100% and the covariance matrix being positive semidefinite

The test fund includes three limit breaches on purpose to test the alerts: AAPL above the 10% single-name limit, and Information Technology above both sector limits.

## Getting started

Requires Python 3.11 or later.

```bash
git clone https://github.com/sallonikapoor/Fintech-Portfolio-Risk.git
cd Fintech-Portfolio-Risk
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
pip install scikit-learn        # needed for the Risk Room
streamlit run app.py
```

The app opens at `http://localhost:8501`.

### Adding the Risk Room

The Risk Room is in a separate file, `fund_monitor_tab.py`, and is not yet connected to `app.py`. To use it, paste its contents at the bottom of `app.py` and call `render_fund_monitor()` where you want the tab to appear. It uses `st`, `pd`, `np`, and `yf`, which `app.py` already imports.

## Project structure

| File | Purpose |
|---|---|
| `app.py` | Main Streamlit app: Portfolio Lab and Discovery Mode |
| `fund_monitor_tab.py` | Risk Room for the fictional long/short fund |
| `requirements.txt` | Python dependencies |
| `config.toml`, `.streamlit/config.toml` | Streamlit settings and theme |
| `logo.svg` | App logo |
| `Notes.docx` | Development notes |

## Data

All market data comes from Yahoo Finance through `yfinance`, using adjusted close prices and daily volume. Results are cached for one hour. The app needs an internet connection to run.

## Limitations

- Single-period model with no rebalancing
- No transaction costs, slippage, or taxes
- Factors use ETF proxies rather than a commercial risk model
- Stress test shocks are assumptions, not forecasts
- Discovery Mode does not guarantee the optimal portfolio
- Past returns do not predict future performance

## Next steps

- Add the Risk Room as a tab in the main app
- Add historical stress tests that replay real crises, such as 2008 and 2020
- Use Ledoit-Wolf covariance in Portfolio Lab
- Add confidence intervals to Discovery Mode results

## Disclaimer

This project is for educational purposes only and is not investment advice. The Risk Room fund and its positions are fictional.
