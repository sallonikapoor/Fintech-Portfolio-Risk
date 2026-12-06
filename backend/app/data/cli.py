"""`make data` entry point: download all needed tickers into the cache.

`--full-history` (used by `make data-history`) downloads from HISTORY_START (2007-01-01) into the SEPARATE
history parquet used only by historical stress replays, so the normal cache stays small and fast.
"""

import argparse
import logging

from app import settings
from app.data.market_data import download
from app.services.analytics import required_tickers


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--full-history",
        action="store_true",
        help=f"download from {settings.HISTORY_START} into {settings.HISTORY_PATH.name} (for stress replays)",
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO)
    tickers = required_tickers()
    if args.full_history:
        path = settings.HISTORY_PATH
        missing = download(tickers, settings.HISTORY_YEARS, path, start=settings.HISTORY_START)
    else:
        path = settings.PRICES_PATH
        missing = download(tickers, settings.HISTORY_YEARS, path)
    print(f"Cached {len(tickers) - len(missing)}/{len(tickers)} tickers to {path}")
    if missing:
        print(f"WARNING: no data for {missing}")


if __name__ == "__main__":
    main()
