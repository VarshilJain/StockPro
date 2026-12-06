"""
nse_bhavcopy.py — Official NSE UDiFF Bhavcopy Downloader for StockPro
=====================================================================
Downloads daily NSE Capital Market Bhavcopy (UDiFF CSV ZIP) directly from
nsearchives.nseindia.com and normalizes Equity / SME rows to StockPro's
`ohlc_data` schema: [ticker, date, open, high, low, close, volume].
"""

import datetime
import io
import logging
import zipfile
from typing import Dict, Optional

import pandas as pd
import requests

log = logging.getLogger("nse_bhavcopy")

_NSE_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
}

# Equity & SME series priority (lower rank wins if a symbol appears in multiple series)
_EQUITY_SERIES_PRIORITY = {"EQ": 0, "BE": 1, "BZ": 2, "SM": 3, "ST": 4}


def create_nse_session() -> requests.Session:
    """Create a requests.Session pre-warmed with NSE cookies."""
    session = requests.Session()
    try:
        session.get("https://www.nseindia.com", headers=_NSE_HEADERS, timeout=10)
    except Exception as exc:
        log.warning("NSE cookie warmup failed (will still attempt archive fetch): %s", exc)
    return session


def fetch_nse_bhavcopy(
    trade_date: datetime.date,
    session: Optional[requests.Session] = None,
) -> pd.DataFrame:
    """
    Download and parse the official NSE UDiFF Bhavcopy for `trade_date`.

    Returns a cleaned DataFrame with columns:
        [ticker, date, open, high, low, close, volume]
    or an empty DataFrame if the file is not available (holiday/weekend/not yet published).
    """
    if trade_date.weekday() >= 5:
        return pd.DataFrame()

    sess = session or create_nse_session()
    date_str = trade_date.strftime("%Y%m%d")
    url = f"https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_{date_str}_F_0000.csv.zip"

    try:
        resp = sess.get(url, headers=_NSE_HEADERS, timeout=15)
        if resp.status_code != 200:
            log.info("NSE Bhavcopy not available for %s (HTTP %d).", trade_date, resp.status_code)
            return pd.DataFrame()

        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            csv_name = zf.namelist()[0]
            with zf.open(csv_name) as f:
                raw_df = pd.read_csv(f)
    except Exception as exc:
        log.warning("Failed to fetch/parse NSE Bhavcopy for %s: %s", trade_date, exc)
        return pd.DataFrame()

    required = {"TckrSymb", "SctySrs", "TradDt", "OpnPric", "HghPric", "LwPric", "ClsPric", "TtlTradgVol"}
    if raw_df is None or raw_df.empty or not required.issubset(raw_df.columns):
        log.warning("NSE Bhavcopy for %s missing expected columns or empty.", trade_date)
        return pd.DataFrame()

    # Filter to Equity + SME series
    df = raw_df[raw_df["SctySrs"].isin(_EQUITY_SERIES_PRIORITY.keys())].copy()
    if df.empty:
        return pd.DataFrame()

    df["_series_rank"] = df["SctySrs"].map(_EQUITY_SERIES_PRIORITY)
    df["TckrSymb"] = df["TckrSymb"].astype(str).str.strip()
    df = df.sort_values("_series_rank").drop_duplicates(subset=["TckrSymb"], keep="first")

    df["ticker"] = df["TckrSymb"] + ".NS"
    df["date"] = pd.to_datetime(df["TradDt"]).dt.date
    df["open"] = pd.to_numeric(df["OpnPric"], errors="coerce")
    df["high"] = pd.to_numeric(df["HghPric"], errors="coerce")
    df["low"] = pd.to_numeric(df["LwPric"], errors="coerce")
    df["close"] = pd.to_numeric(df["ClsPric"], errors="coerce")
    df["volume"] = pd.to_numeric(df["TtlTradgVol"], errors="coerce").fillna(0).astype("int64")

    df = df.dropna(subset=["close"])
    dummy_mask = (df["volume"] == 0) & (df["open"] == df["close"]) & (df["high"] == df["low"])
    df = df[~dummy_mask]

    return df[["ticker", "date", "open", "high", "low", "close", "volume"]].reset_index(drop=True)


def fetch_nse_bhavcopy_range(
    start_date: datetime.date,
    end_date: datetime.date,
    skip_dates: Optional[set] = None,
) -> Dict[str, object]:
    """
    Fetch NSE Bhavcopy for weekdays in [start_date, end_date] using one shared session,
    skipping any dates already present in `skip_dates`.
    Returns:
      {
        "dates_fetched": set[datetime.date],   # weekdays where NSE Bhavcopy was available
        "by_ticker": dict[str, pd.DataFrame],  # ticker -> sorted DataFrame of OHLCV rows
      }
    """
    if start_date > end_date:
        return {"dates_fetched": set(), "by_ticker": {}}

    skip = skip_dates or set()
    dates_to_fetch = []
    cur_date = start_date
    while cur_date <= end_date:
        if cur_date.weekday() < 5 and cur_date not in skip:
            dates_to_fetch.append(cur_date)
        cur_date += datetime.timedelta(days=1)

    if not dates_to_fetch:
        return {"dates_fetched": set(), "by_ticker": {}}

    session = create_nse_session()
    frames = []
    dates_fetched = set()

    for trade_date in dates_to_fetch:
        day_df = fetch_nse_bhavcopy(trade_date, session=session)
        if not day_df.empty:
            dates_fetched.add(trade_date)
            frames.append(day_df)

    if not frames:
        return {"dates_fetched": set(), "by_ticker": {}}

    combined = pd.concat(frames, ignore_index=True)
    combined = combined.sort_values(["ticker", "date"]).reset_index(drop=True)

    by_ticker = {
        sym: grp.reset_index(drop=True)
        for sym, grp in combined.groupby("ticker", sort=False)
    }
    return {"dates_fetched": dates_fetched, "by_ticker": by_ticker}
