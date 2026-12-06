"""
ingest.py — Incremental OHLCV Ingestion Job
============================================
Run daily (cron / Windows Task Scheduler / run_nightly.bat).

Flow per run:
  1. Auto-create `ohlc_data` table if it doesn't exist (idempotent).
  2. Query MAX(date) per ticker already stored in MySQL.
  3. For each ticker in SYMBOLS:
       - NEW ticker   -> yfinance download(period="max")  [one-time full backfill]
       - KNOWN ticker -> yfinance download(start=last_date+1d, end=today)
  4. Upsert into `ohlc_data` via INSERT ... ON DUPLICATE KEY UPDATE.
       - The UNIQUE KEY on (ticker, date) prevents duplicates.
       - ON DUPLICATE KEY UPDATE handles split/dividend retroactive adjustments.
  5. Print a summary of rows inserted / updated / skipped.

Signal computation (test.py) runs AFTER this script and reads from MySQL.
The `historical_data` table (signal-enriched) is NOT touched here.
"""

import concurrent.futures
import datetime
import logging
import os
import random
import sys
import time
from typing import Optional

import mysql.connector
from mysql.connector import pooling
import pandas as pd
import yfinance as yf

from config import DB_CONFIG
from nse_bhavcopy import fetch_nse_bhavcopy_range

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
    handlers=[
        logging.StreamHandler(sys.stdout),
    ],
)
log = logging.getLogger("ingest")

# ---------------------------------------------------------------------------
# Missing / Delisted symbols filtering & persistence
# ---------------------------------------------------------------------------
_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
_MISSING_SYMBOLS_FILE = os.path.join(_BASE_DIR, "missing_symbols.txt")

def _load_missing_symbols() -> set:
    if os.path.exists(_MISSING_SYMBOLS_FILE):
        try:
            with open(_MISSING_SYMBOLS_FILE, "r", encoding="utf-8") as f:
                return {line.strip() for line in f if line.strip() and not line.startswith("#")}
        except Exception as exc:
            log.warning("Could not read missing_symbols.txt: %s", exc)
    return set()

def _mark_symbol_missing(ticker: str) -> None:
    try:
        with open(_MISSING_SYMBOLS_FILE, "a", encoding="utf-8") as f:
            f.write(f"{ticker}\n")
    except Exception as exc:
        log.warning("Could not append %s to missing_symbols.txt: %s", ticker, exc)

_MISSING_SET = _load_missing_symbols()

# ---------------------------------------------------------------------------
# Universe of symbols (Canonical list loaded from symbols_list.py)
# ---------------------------------------------------------------------------
from symbols_list import SYMBOLS as _STOCK_SYMBOLS

# Benchmark indices needed for relative strength and market baseline
INDEX_SYMBOLS = ["^NSEI", "^CRSLDX"]

# Full list of symbols to ingest: benchmarks first, followed by all stocks excluding known missing
SYMBOLS = INDEX_SYMBOLS + [s for s in _STOCK_SYMBOLS if s not in INDEX_SYMBOLS and s not in _MISSING_SET]



# ---------------------------------------------------------------------------
# DDL — auto-created on first run, idempotent on subsequent runs
# ---------------------------------------------------------------------------
_CREATE_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS ohlc_data (
    ticker    VARCHAR(30)    NOT NULL,
    date      DATE           NOT NULL,
    open      DECIMAL(14,4),
    high      DECIMAL(14,4),
    low       DECIMAL(14,4),
    close     DECIMAL(14,4),
    volume    BIGINT,
    PRIMARY KEY (ticker, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
"""

# MySQL 8.0.19+ alias syntax: cleaner and avoids VALUES() deprecation warning
_UPSERT_SQL = """
INSERT INTO ohlc_data (ticker, date, open, high, low, close, volume)
VALUES (%s, %s, %s, %s, %s, %s, %s)
AS new_row
ON DUPLICATE KEY UPDATE
    open   = new_row.open,
    high   = new_row.high,
    low    = new_row.low,
    close  = new_row.close,
    volume = new_row.volume
"""

# Fallback for MySQL < 8.0.19 which does not support the AS alias syntax
_UPSERT_SQL_LEGACY = """
INSERT INTO ohlc_data (ticker, date, open, high, low, close, volume)
VALUES (%s, %s, %s, %s, %s, %s, %s)
ON DUPLICATE KEY UPDATE
    open   = VALUES(open),
    high   = VALUES(high),
    low    = VALUES(low),
    close  = VALUES(close),
    volume = VALUES(volume)
"""

BATCH_SIZE = 5000  # rows per executemany call

# ---------------------------------------------------------------------------
# Fetch reliability & concurrency constants
# ---------------------------------------------------------------------------
FETCH_RETRIES   = 2     # max attempts per ticker on network error
JITTER_MIN      = 0.05  # seconds — safe min sleep between yfinance calls
JITTER_MAX      = 0.15  # seconds — safe max sleep between yfinance calls
BACKOFF_BASE    = 2     # exponential backoff multiplier on retry
NUM_WORKERS     = 6     # concurrent worker threads for non-blocking HTTP fetch


# ---------------------------------------------------------------------------
# Connection pool — reuses MySQL connections across calls
# ---------------------------------------------------------------------------
_DB_POOL = pooling.MySQLConnectionPool(
    pool_name="stockpro_ingest",
    pool_size=5,           # 5 is sufficient for single-threaded ingest
    pool_reset_session=True,
    **DB_CONFIG
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _ensure_table(cursor) -> None:
    """Create ohlc_data if it does not exist. Safe to call every run."""
    cursor.execute(_CREATE_TABLE_SQL)


def _get_watermarks(cursor) -> dict:
    """
    Return {ticker: (last_stored_date, last_stored_close)} for every ticker already in ohlc_data.
    Tickers with no rows at all are simply absent from the returned dict.
    """
    cursor.execute("""
        SELECT o.ticker, o.date, o.close
        FROM ohlc_data o
        INNER JOIN (
            SELECT ticker, MAX(date) AS max_date
            FROM ohlc_data
            GROUP BY ticker
        ) m ON o.ticker = m.ticker AND o.date = m.max_date
    """)
    return {row[0]: (row[1], float(row[2]) if row[2] is not None else None) for row in cursor.fetchall()}


def _max_allowed_trade_date() -> datetime.date:
    """Return today if >= 15:30 local time, else yesterday."""
    now = datetime.datetime.now()
    today = now.date()
    if now.time() >= datetime.time(15, 30):
        return today
    return today - datetime.timedelta(days=1)


def _fetch_incremental(ticker: str, watermark) -> pd.DataFrame:
    """
    Download OHLCV data from yfinance.

    - watermark is None -> first-ever fetch for this ticker; download full max history.
    - watermark is set  -> incremental fetch from (last_date + 1 day) to today.
                          If a corporate action / split is detected (>30% move), automatically
                          backfills full 2-year history to self-heal past prices.

    Returns a cleaned DataFrame with lowercase columns:
        [ticker, date, open, high, low, close, volume]
    or an empty DataFrame if nothing new is available.
    """
    if watermark is None:
        last_date = None
        last_close = None
    elif isinstance(watermark, tuple):
        last_date = watermark[0]
        last_close = watermark[1]
    else:
        last_date = watermark
        last_close = None

    max_allowed_date = _max_allowed_trade_date()

    if last_date is None:
        # Full historical backfill (one-time per ticker)
        log.info("  [NEW]  %s — full backfill (period=max)", ticker)
        df = yf.download(
            ticker,
            period="max",
            interval="1d",
            progress=False,
            auto_adjust=True,
            repair=True,
        )
    else:
        # Incremental fetch: only missing days up to max_allowed_date
        fetch_start = last_date + datetime.timedelta(days=1)

        if fetch_start > max_allowed_date:
            # Already up-to-date; nothing to do
            log.info("  [SKIP] %s — already current (last=%s)", ticker, last_date)
            return pd.DataFrame()

        end_fetch_date = max_allowed_date + datetime.timedelta(days=1)
        log.info(
            "  [INC]  %s — fetching %s to %s",
            ticker, fetch_start.isoformat(), max_allowed_date.isoformat(),
        )
        df = yf.download(
            ticker,
            start=fetch_start.isoformat(),
            end=end_fetch_date.isoformat(),  # end is exclusive in yfinance
            interval="1d",
            progress=False,
            auto_adjust=True,
            repair=True,
        )

    if df is None or df.empty:
        return pd.DataFrame()

    # Normalise columns: yfinance sometimes returns a MultiIndex for a single ticker
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.get_level_values(0)

    # Validate required columns exist
    required = {"Open", "High", "Low", "Close", "Volume"}
    missing = required - set(df.columns)
    if missing:
        log.warning("  [WARN] %s — missing columns %s; skipping", ticker, missing)
        return pd.DataFrame()

    # Automatic corporate action / stock split detector
    if last_close is not None and last_close > 0 and not df.empty:
        first_new_close = float(df["Close"].iloc[0])
        pct_change = (first_new_close - last_close) / last_close

        # Guardrail for known glitch feeds (e.g. NV20.NS returning index quote ~12000)
        if ticker == "NV20.NS" and (first_new_close > 100 or df["Close"].max() > 100):
            log.warning("  [GLITCH-FILTER] %s — skipping bogus index quote (close=%.2f, expected NAV ~14)", ticker, first_new_close)
            return pd.DataFrame()

        # In NSE, circuit limits are max 20%. Any move < -30% or > 35% indicates a corporate action.
        if (pct_change < -0.30 or pct_change > 0.35) and not ticker.startswith("^"):
            log.warning(
                "  [SPLIT/CORP-ACTION DETECTED] %s move %.1f%% (prev: %.2f, new: %.2f) — backfilling 2-year history...",
                ticker, pct_change * 100.0, last_close, first_new_close,
            )
            df_full = yf.download(
                ticker,
                period="2y",
                interval="1d",
                progress=False,
                auto_adjust=True,
                repair=True,
            )
            if df_full is not None and not df_full.empty:
                if isinstance(df_full.columns, pd.MultiIndex):
                    df_full.columns = df_full.columns.get_level_values(0)
                df = df_full

    df = df[["Open", "High", "Low", "Close", "Volume"]].copy()
    df.index.name = "date"
    df.reset_index(inplace=True)

    # Ensure date column is a plain Python date (not tz-aware datetime)
    df["date"] = pd.to_datetime(df["date"]).dt.date

    # Enforce strict cutoff: filter out any partial intraday bars for today if market is not closed yet
    df = df[df["date"] <= max_allowed_date]

    # Filter out dummy holiday non-trading bars (where volume is 0 and prices are completely flat)
    dummy_mask = (df["Volume"] == 0) & (df["Open"] == df["Close"]) & (df["High"] == df["Low"])
    df = df[~dummy_mask]

    if df.empty:
        return pd.DataFrame()

    # Add ticker identifier
    df.insert(0, "ticker", ticker)

    # Drop rows with NaN close
    df = df.dropna(subset=["close"] if "close" in df.columns else ["Close"])

    # Convert volume to int (yfinance can return float)
    df["Volume"] = df["Volume"].fillna(0).astype("int64")

    # Reorder and rename to lowercase to match the INSERT column list
    df = df[["ticker", "date", "Open", "High", "Low", "Close", "Volume"]]
    df.columns = ["ticker", "date", "open", "high", "low", "close", "volume"]

    return df


def _fetch_with_retry(ticker: str, watermark) -> pd.DataFrame:
    """
    Wraps _fetch_incremental with network retries and per-call jitter.
    If a new ticker returns 0 rows (delisted/no-data), immediately records it in
    missing_symbols.txt and returns empty without wasting time on retries.
    """
    last_date = watermark[0] if isinstance(watermark, tuple) else watermark
    for attempt in range(FETCH_RETRIES):
        try:
            df = _fetch_incremental(ticker, watermark)
            if df is None or df.empty:
                if last_date is None:
                    _mark_symbol_missing(ticker)
                    log.info("  [SKIP-NEW] %s — no data found; added to missing_symbols.txt", ticker)
                return pd.DataFrame()

            time.sleep(random.uniform(JITTER_MIN, JITTER_MAX))
            return df
        except Exception as exc:
            if attempt < FETCH_RETRIES - 1:
                wait = (BACKOFF_BASE ** (attempt + 1)) + random.uniform(0.5, 1.0)
                log.warning(
                    "  [RETRY-ERR]   %s — attempt %d/%d failed (%s) — backing off %.1fs",
                    ticker, attempt + 1, FETCH_RETRIES, exc, wait,
                )
                time.sleep(wait)
            else:
                log.error("  [GIVE UP]     %s — all %d attempts failed: %s", ticker, FETCH_RETRIES, exc)
    return pd.DataFrame()


def _fetch_worker(ticker: str, watermark) -> tuple:
    t0 = time.perf_counter()
    last_date = watermark[0] if isinstance(watermark, tuple) else watermark
    is_new = last_date is None
    try:
        df = _fetch_with_retry(ticker, watermark)
    except Exception as exc:
        log.error("Worker error fetching %s: %s", ticker, exc)
        df = pd.DataFrame()
    duration = time.perf_counter() - t0
    return ticker, is_new, df, duration


def _upsert_batch(cursor, rows: list, use_legacy: bool) -> int:
    """
    Batch-upsert a list of row tuples into ohlc_data.

    MySQL rowcount semantics per row:
        1  -> newly inserted
        2  -> updated (values changed)
        0  -> duplicate, same values, no-op
    Returns total affected rows across all batches.
    """
    sql = _UPSERT_SQL_LEGACY if use_legacy else _UPSERT_SQL
    total_affected = 0
    for i in range(0, len(rows), BATCH_SIZE):
        chunk = rows[i: i + BATCH_SIZE]
        cursor.executemany(sql, chunk)
        total_affected += cursor.rowcount
    return total_affected


def _detect_legacy_mysql(cursor) -> bool:
    """Return True if MySQL version is older than 8.0.19 (no AS alias in UPSERT)."""
    cursor.execute("SELECT VERSION()")
    version_str = cursor.fetchone()[0]  # e.g. "8.0.33" or "5.7.44"
    try:
        parts = [int(x) for x in version_str.split("-")[0].split(".")]
        major = parts[0]
        minor = parts[1] if len(parts) > 1 else 0
        patch = parts[2] if len(parts) > 2 else 0
        return (major, minor, patch) < (8, 0, 19)
    except Exception:
        # Cannot parse version string -> use safe legacy syntax
        return True


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------

def _format_time(seconds: float) -> str:
    """Format duration in seconds into human-readable HH:MM:SS or MM:SS."""
    if seconds < 0:
        seconds = 0
    m, s = divmod(int(seconds), 60)
    h, m = divmod(m, 60)
    if h > 0:
        return f"{h:d}h {m:02d}m {s:02d}s"
    return f"{m:02d}m {s:02d}s"


# ---------------------------------------------------------------------------
# Main entry point with live performance monitoring
# ---------------------------------------------------------------------------

def run_ingestion(limit: Optional[int] = None, checkpoint_interval: int = 25) -> None:
    start_time_overall = time.perf_counter()

    log.info("=" * 80)
    log.info("StockPro — Incremental OHLCV Ingestion & Performance Monitor")
    log.info("Timestamp : %s", datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    log.info("=" * 80)

    conn = _DB_POOL.get_connection()
    cursor = conn.cursor()

    try:
        # Step 1: Ensure ohlc_data table exists (idempotent DDL)
        t0_setup = time.perf_counter()
        _ensure_table(cursor)
        conn.commit()
        setup_time = time.perf_counter() - t0_setup
        log.info("Table ohlc_data verified in %.3fs.", setup_time)

        # Detect MySQL version once for the whole session
        use_legacy = _detect_legacy_mysql(cursor)
        if use_legacy:
            log.info("MySQL < 8.0.19 detected — using VALUES() syntax for upserts.")

        # Step 2: Load per-ticker watermarks (last stored date)
        t0_wm = time.perf_counter()
        watermarks = _get_watermarks(cursor)
        wm_time = time.perf_counter() - t0_wm

        target_symbols = SYMBOLS[:limit] if limit else SYMBOLS
        total_targets = len(target_symbols)

        new_count = len([s for s in target_symbols if s not in watermarks])
        known_count = total_targets - new_count

        log.info(
            "Watermarks loaded in %.3fs: %d cached in DB | Target run: %d tickers (%d new, %d existing)",
            wm_time, len(watermarks), total_targets, new_count, known_count,
        )
        if limit:
            log.info(">>> TEST MODE ACTIVE: limited to first %d tickers <<<", limit)
        log.info("-" * 80)

        # Performance accumulation counters
        total_rows_affected = 0
        total_rows_fetched = 0
        total_fetch_time = 0.0
        total_db_time = 0.0
        success_count = 0
        skip_count = 0
        errors = []

        ingest_start = time.perf_counter()

        # Step 3a: Primary EOD source — Official NSE Bhavcopy for recent gaps (<= 14 days)
        max_allowed_date = _max_allowed_trade_date()
        bhav_candidates = []
        for ticker in target_symbols:
            if not ticker.endswith(".NS"):
                continue
            wm = watermarks.get(ticker)
            if wm is None:
                continue
            last_date = wm[0] if isinstance(wm, tuple) else wm
            if last_date is not None and 0 < (max_allowed_date - last_date).days <= 14:
                bhav_candidates.append((ticker, last_date, wm[1] if isinstance(wm, tuple) else None))

        resolved_by_bhav = set()
        if bhav_candidates:
            min_fetch_start = min(ld + datetime.timedelta(days=1) for _, ld, _ in bhav_candidates)

            # Only download Bhavcopy for dates that do NOT already have full market coverage in ohlc_data
            cursor.execute(
                """
                SELECT date, COUNT(*) AS cnt
                FROM ohlc_data
                WHERE date BETWEEN %s AND %s
                GROUP BY date
                """,
                (min_fetch_start, max_allowed_date),
            )
            full_day_threshold = max(100, min(500, len(watermarks) // 5))
            already_full_dates = {
                row[0] for row in cursor.fetchall() if row[1] >= full_day_threshold
            }
            bhav_fetch_start = (
                max(min_fetch_start, max(already_full_dates) + datetime.timedelta(days=1))
                if already_full_dates
                else min_fetch_start
            )

            t0_bhav = time.perf_counter()
            bhav_res = fetch_nse_bhavcopy_range(
                bhav_fetch_start, max_allowed_date, skip_dates=already_full_dates
            )
            bhav_fetch_dur = time.perf_counter() - t0_bhav
            by_ticker = bhav_res.get("by_ticker", {})
            dates_fetched = bhav_res.get("dates_fetched", set())
            covered_dates = dates_fetched | already_full_dates

            if dates_fetched:
                log.info(
                    "NSE Bhavcopy fetched %d missing day(s) (%s) in %.2fs (%d symbols; skipped %d already-populated DB date(s)).",
                    len(dates_fetched),
                    ", ".join(d.isoformat() for d in sorted(dates_fetched)),
                    bhav_fetch_dur,
                    len(by_ticker),
                    len(already_full_dates),
                )
            elif already_full_dates and max_allowed_date in already_full_dates:
                log.info(
                    "All recent trading dates up to %s already populated in DB (%d date(s)) — 0 Bhavcopy downloads needed.",
                    max_allowed_date, len(already_full_dates),
                )
            else:
                log.info(
                    "NSE Bhavcopy unavailable for missing date(s) up to %s — falling back to yfinance.",
                    max_allowed_date,
                )

            if covered_dates:
                bhav_rows = []
                for ticker, last_date, last_close in bhav_candidates:
                    fetch_start = last_date + datetime.timedelta(days=1)
                    t_df = by_ticker.get(ticker)
                    if t_df is None or t_df.empty:
                        if max_allowed_date in covered_dates:
                            resolved_by_bhav.add(ticker)
                        continue
                    sub = t_df[(t_df["date"] >= fetch_start) & (t_df["date"] <= max_allowed_date)]
                    if sub.empty:
                        if max_allowed_date in covered_dates:
                            resolved_by_bhav.add(ticker)
                        continue

                    first_new_close = float(sub["close"].iloc[0])
                    if ticker == "NV20.NS" and (first_new_close > 100 or sub["close"].max() > 100):
                        log.warning("  [GLITCH-FILTER] %s — skipping bogus quote in Bhavcopy", ticker)
                        resolved_by_bhav.add(ticker)
                        continue
                    if last_close is not None and last_close > 0:
                        pct_change = (first_new_close - last_close) / last_close
                        if pct_change < -0.30 or pct_change > 0.35:
                            log.warning(
                                "  [SPLIT/CORP-ACTION] %s move %.1f%% in Bhavcopy — falling back to yfinance 2y backfill",
                                ticker, pct_change * 100.0,
                            )
                            continue

                    bhav_rows.extend(sub.itertuples(index=False, name=None))
                    resolved_by_bhav.add(ticker)

                if bhav_rows:
                    t0_db = time.perf_counter()
                    try:
                        affected = _upsert_batch(cursor, bhav_rows, use_legacy)
                        conn.commit()
                        db_dur = time.perf_counter() - t0_db
                        total_db_time += db_dur
                        total_fetch_time += bhav_fetch_dur
                        total_rows_fetched += len(bhav_rows)
                        total_rows_affected += affected
                        success_count += len({r[0] for r in bhav_rows})
                        log.info(
                            "[BHAVCOPY] Upserted %d rows across %d tickers in %.2fs (remaining for yfinance: %d).",
                            len(bhav_rows),
                            len({r[0] for r in bhav_rows}),
                            db_dur,
                            total_targets - len(resolved_by_bhav),
                        )
                    except Exception as exc:
                        conn.rollback()
                        log.error("[BHAVCOPY-DB-ERR] %s — falling back to yfinance for all tickers.", exc)
                        resolved_by_bhav.clear()

        yf_targets = [t for t in target_symbols if t not in resolved_by_bhav]
        yf_total = len(yf_targets)

        # Step 3b: yfinance for new tickers, indices, >14d gaps, splits, or Bhavcopy fallback
        with concurrent.futures.ThreadPoolExecutor(max_workers=NUM_WORKERS) as executor:
            future_to_ticker = {
                executor.submit(_fetch_worker, ticker, watermarks.get(ticker)): ticker
                for ticker in yf_targets
            }

            for idx, future in enumerate(concurrent.futures.as_completed(future_to_ticker), start=1):
                ticker, is_new, df, fetch_duration = future.result()
                total_fetch_time += fetch_duration

                elapsed = time.perf_counter() - ingest_start
                rate_per_min = (idx / elapsed * 60) if elapsed > 0 else 0.0
                remaining = yf_total - idx
                eta_sec = (remaining / (idx / elapsed)) if elapsed > 0 and idx > 0 else 0.0
                progress_pct = (idx / yf_total) * 100.0

                if df is None or df.empty:
                    skip_count += 1
                    status_reason = "up-to-date" if not is_new else "no data from source"
                    log.info(
                        "[%d/%d] (%5.1f%%) [SKIP] %-14s (%s) | Fetch: %5.2fs | Elapsed: %s | ETA: %s",
                        idx, yf_total, progress_pct, ticker, status_reason,
                        fetch_duration, _format_time(elapsed), _format_time(eta_sec),
                    )
                    continue

                rows = list(df.itertuples(index=False, name=None))
                num_rows = len(rows)
                total_rows_fetched += num_rows

                # Step 4: Batch write to MySQL (single-threaded on main connection)
                t0_db = time.perf_counter()
                try:
                    affected = _upsert_batch(cursor, rows, use_legacy)
                    conn.commit()
                    db_duration = time.perf_counter() - t0_db
                    total_db_time += db_duration
                    total_rows_affected += affected
                    success_count += 1

                    write_rate = (num_rows / db_duration) if db_duration > 0 else 0.0
                    total_stk_time = fetch_duration + db_duration
                    mode_tag = "NEW" if is_new else "INC"

                    log.info(
                        "[%d/%d] (%5.1f%%) [OK-%s] %-14s | Rows: %6d | Fetch: %5.2fs | DB: %5.2fs (%6.0f r/s) | Tot: %5.2fs | Rate: %4.1f stk/m | Elapsed: %s | ETA: %s",
                        idx, yf_total, progress_pct, mode_tag, ticker, num_rows,
                        fetch_duration, db_duration, write_rate, total_stk_time,
                        rate_per_min, _format_time(elapsed), _format_time(eta_sec),
                    )
                except Exception as exc:
                    conn.rollback()
                    errors.append((ticker, str(exc)))
                    log.error(
                        "[%d/%d] (%5.1f%%) [DB-ERR] %-14s — %s (Elapsed: %s)",
                        idx, yf_total, progress_pct, ticker, exc, _format_time(elapsed),
                    )

                # Checkpoint banner every N tickers
                if idx % checkpoint_interval == 0 and idx < total_targets:
                    elapsed = time.perf_counter() - ingest_start
                    avg_fetch = total_fetch_time / idx if idx > 0 else 0.0
                    avg_db = total_db_time / max(success_count, 1)
                    stks_per_min = (idx / elapsed * 60) if elapsed > 0 else 0.0
                    agg_write_rate = (total_rows_affected / total_db_time) if total_db_time > 0 else 0.0
                    remaining = total_targets - idx
                    eta_sec = (remaining / (idx / elapsed)) if elapsed > 0 else 0.0

                    log.info("-" * 80)
                    log.info(
                        "[CHECKPOINT] [%d/%d] (%.1f%%) | Elapsed: %s | ETA: %s | Speed: %.1f stks/min",
                        idx, total_targets, progress_pct, _format_time(elapsed), _format_time(eta_sec), stks_per_min,
                    )
                    log.info(
                        "   Avg Fetch: %.3fs/stk | Avg DB Write: %.3fs/stk | DB Write Speed: %.0f rows/sec",
                        avg_fetch, avg_db, agg_write_rate,
                    )
                    log.info(
                        "   Rows written: %s | Success: %d | Skipped: %d | Errors: %d",
                        f"{total_rows_affected:,}", success_count, skip_count, len(errors),
                    )
                    log.info("-" * 80)

        # Step 5: Full Performance Summary Report
        total_wall_clock = time.perf_counter() - start_time_overall
        total_ingest_time = time.perf_counter() - ingest_start
        overall_stks_per_min = (total_targets / total_ingest_time * 60) if total_ingest_time > 0 else 0.0
        overall_rows_per_sec = (total_rows_affected / total_ingest_time) if total_ingest_time > 0 else 0.0
        overall_db_rate = (total_rows_affected / total_db_time) if total_db_time > 0 else 0.0

        pct_fetch = (total_fetch_time / total_ingest_time * 100) if total_ingest_time > 0 else 0.0
        pct_db = (total_db_time / total_ingest_time * 100) if total_ingest_time > 0 else 0.0

        log.info("=" * 80)
        log.info("                    INGESTION PERFORMANCE SUMMARY REPORT")
        log.info("=" * 80)
        log.info("Tickers Evaluated       : %d", total_targets)
        log.info("  - Successful Writes   : %d", success_count)
        log.info("  - Skipped (Current)   : %d", skip_count)
        log.info("  - Errors Encountered  : %d", len(errors))
        log.info("Total Rows Affected     : %s rows", f"{total_rows_affected:,}")
        log.info("Total Wall-Clock Time   : %s (%.1f seconds)", _format_time(total_wall_clock), total_wall_clock)
        log.info("Overall Throughput      : %.1f stocks/min | %.1f rows/sec", overall_stks_per_min, overall_rows_per_sec)
        log.info("-" * 80)
        log.info("Time Breakdown:")
        log.info(
            "  - Network/API Fetch   : %s (%4.1f%%) | Avg: %.3fs/ticker",
            _format_time(total_fetch_time), pct_fetch,
            (total_fetch_time / total_targets) if total_targets > 0 else 0.0,
        )
        log.info(
            "  - MySQL DB Upsert     : %s (%4.1f%%) | Avg: %.3fs/ticker | Write Rate: %.0f rows/s",
            _format_time(total_db_time), pct_db,
            (total_db_time / max(success_count, 1)), overall_db_rate,
        )
        log.info("=" * 80)

        if errors:
            log.warning("Failed tickers list (%d):", len(errors))
            for sym, err in errors:
                log.warning("  %-15s : %s", sym, err)
            log.info("=" * 80)

    finally:
        cursor.close()
        conn.close()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="StockPro Incremental OHLCV Ingestion with Live Telemetry")
    parser.add_argument(
        "--limit", "-l",
        type=int,
        default=None,
        help="Process only first N symbols (ideal for performance benchmarking before full run)",
    )
    parser.add_argument(
        "--checkpoint", "-c",
        type=int,
        default=25,
        help="Display performance checkpoint banner every N tickers (default: 25)",
    )

    args = parser.parse_args()
    run_ingestion(limit=args.limit, checkpoint_interval=args.checkpoint)

