"""`make data` entry point: download all needed tickers into the cache."""

import logging

from app import settings
from app.data.market_data import download
from app.services.analytics import required_tickers


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    tickers = required_tickers()
    missing = download(tickers, settings.HISTORY_YEARS, settings.PRICES_PATH)
    print(f"Cached {len(tickers) - len(missing)}/{len(tickers)} tickers to {settings.PRICES_PATH}")
    if missing:
        print(f"WARNING: no data for {missing}")


if __name__ == "__main__":
    main()
