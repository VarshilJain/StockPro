"""
deals_service.py — Official NSE Bulk & Block Deals Fetcher & Cache Service
==========================================================================
Fast, parallelized NSE Bulk & Block Deals service supporting `period` in {'latest', '7d', '30d'}:
  - `latest`: Snapshot JSON API -> archive CSV fallback
  - `7d` / `30d`: Parallel fetch of NSE historical `bulk_deals` & `block_deals` CSVs
    (30d fetch also materializes 7d in one pass)

Performance design:
  - Serves memory cache (<1ms) and saved disk snapshots (<5ms) immediately,
    refreshing stale snapshots (>15 min) asynchronously in the background.
  - Pre-warms 7d/30d caches in the background on initial `latest` fetch.
"""

from __future__ import annotations

import datetime
import io
import json
import logging
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
import requests

import cache
from database import get_connection

logger = logging.getLogger(__name__)

_CACHE_TTL_SECONDS = 900  # 15 minutes
_REFRESH_LOCK = threading.Lock()
_REFRESHING_PERIODS: set[str] = set()

PERIOD_CONFIG: Dict[str, Dict[str, Any]] = {
    "latest": {"days": 0, "label": "Latest Date"},
    "7d": {"days": 7, "label": "Last 7 Days"},
    "30d": {"days": 30, "label": "Last 30 Days"},
}

_NSE_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nseindia.com/report-detail/display-bulk-and-block-deals",
}

_SNAPSHOT_URL = "https://www.nseindia.com/api/snapshot-capital-market-largedeal"
_BULK_CSV_URL = "https://nsearchives.nseindia.com/content/equities/bulk.csv"
_BLOCK_CSV_URL = "https://nsearchives.nseindia.com/content/equities/block.csv"
_HISTORICAL_DEALS_URL = "https://www.nseindia.com/api/historicalOR/bulk-block-short-deals"


def _parse_nse_date(raw: Optional[str]) -> Optional[datetime.date]:
    if not raw:
        return None
    s = str(raw).strip().strip('"')
    for fmt in ("%d-%b-%Y", "%d-%B-%Y", "%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.datetime.strptime(s.title() if "-" in s else s, fmt).date()
        except ValueError:
            continue
    return None


def _to_float(val: Any) -> float:
    if val is None:
        return 0.0
    try:
        return float(str(val).replace(",", "").strip())
    except (ValueError, TypeError):
        return 0.0


def _to_int(val: Any) -> int:
    if val is None:
        return 0
    try:
        return int(round(float(str(val).replace(",", "").strip())))
    except (ValueError, TypeError):
        return 0


def _load_universe_symbols() -> set[str]:
    """Load known StockPro symbols so UI can indicate tracked stocks."""
    cached = cache.get("nse:universe_symbols_set")
    if cached is not None:
        return cached
    symbols: set[str] = set()
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("SELECT symbol FROM stock_metadata")
        symbols = {str(r[0]).strip().upper() for r in cur.fetchall() if r and r[0]}
        cur.close()
        conn.close()
        cache.set("nse:universe_symbols_set", symbols, ttl=3600)
    except Exception as exc:
        logger.debug("Could not load stock_metadata universe: %s", exc)
    return symbols


def _normalize_deal_row(
    *,
    deal_type: str,
    raw_date: Optional[str],
    symbol: Any,
    security_name: Any,
    client_name: Any,
    side: Any,
    qty: Any,
    price: Any,
    remarks: Any,
    universe: set[str],
) -> Optional[Dict[str, Any]]:
    sym_clean = str(symbol or "").strip().upper()
    if not sym_clean:
        return None
    dt = _parse_nse_date(raw_date)
    quantity = _to_int(qty)
    avg_price = round(_to_float(price), 2)
    value = round(quantity * avg_price, 2)
    side_norm = str(side or "").strip().upper()
    if side_norm not in ("BUY", "SELL"):
        side_norm = side_norm or "—"
    remarks_str = str(remarks or "").strip()
    if remarks_str in ("None", "nan", "NaN"):
        remarks_str = ""

    full_symbol = sym_clean if sym_clean.endswith(".NS") else f"{sym_clean}.NS"
    return {
        "deal_type": deal_type,
        "date": dt.isoformat() if dt else str(raw_date or ""),
        "display_date": dt.strftime("%d-%b-%Y") if dt else str(raw_date or ""),
        "symbol": sym_clean.removesuffix(".NS"),
        "full_symbol": full_symbol,
        "security_name": str(security_name or "").strip(),
        "client_name": str(client_name or "").strip(),
        "side": side_norm,
        "quantity": quantity,
        "price": avg_price,
        "value": value,
        "remarks": remarks_str or "-",
        "in_universe": (full_symbol in universe) or (sym_clean in universe),
    }


def _parse_csv_deals(raw_bytes: bytes, deal_type: str, universe: set[str]) -> List[Dict[str, Any]]:
    text = raw_bytes.decode("utf-8-sig", errors="replace").strip()
    if not text:
        return []
    df = pd.read_csv(io.StringIO(text))
    df.columns = [str(c).strip().strip('"').strip() for c in df.columns]

    side_col = "Buy / Sell" if "Buy / Sell" in df.columns else "Buy/Sell"
    remarks_col = "Remarks" if "Remarks" in df.columns else None

    deals: List[Dict[str, Any]] = []
    for _, rec in df.iterrows():
        row = _normalize_deal_row(
            deal_type=deal_type,
            raw_date=rec.get("Date"),
            symbol=rec.get("Symbol"),
            security_name=rec.get("Security Name"),
            client_name=rec.get("Client Name"),
            side=rec.get(side_col),
            qty=rec.get("Quantity Traded"),
            price=rec.get("Trade Price / Wght. Avg. Price"),
            remarks=rec.get(remarks_col) if remarks_col else "-",
            universe=universe,
        )
        if row:
            deals.append(row)
    return deals


def _create_nse_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(_NSE_HEADERS)
    session.get("https://www.nseindia.com", timeout=8)
    return session


def _fetch_from_snapshot_api(session: requests.Session, universe: set[str]) -> Tuple[Optional[str], List[Dict[str, Any]]]:
    resp = session.get(_SNAPSHOT_URL, timeout=10)
    resp.raise_for_status()
    payload = resp.json()

    as_on_raw = payload.get("as_on_date")
    deals: List[Dict[str, Any]] = []
    for deal_type, key in (("BULK", "BULK_DEALS_DATA"), ("BLOCK", "BLOCK_DEALS_DATA")):
        for item in payload.get(key) or []:
            row = _normalize_deal_row(
                deal_type=deal_type,
                raw_date=item.get("date") or as_on_raw,
                symbol=item.get("symbol"),
                security_name=item.get("name"),
                client_name=item.get("clientName"),
                side=item.get("buySell"),
                qty=item.get("qty"),
                price=item.get("watp"),
                remarks=item.get("remarks"),
                universe=universe,
            )
            if row:
                deals.append(row)
    return as_on_raw, deals


def _fetch_from_archive_csvs(universe: set[str]) -> Tuple[Optional[str], List[Dict[str, Any]]]:
    def _get_one(deal_type: str, url: str) -> List[Dict[str, Any]]:
        s = _create_nse_session()
        resp = s.get(url, timeout=10)
        if resp.status_code != 200 or not resp.content.strip():
            return []
        return _parse_csv_deals(resp.content, deal_type, universe)

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_bulk = pool.submit(_get_one, "BULK", _BULK_CSV_URL)
        f_block = pool.submit(_get_one, "BLOCK", _BLOCK_CSV_URL)
        deals = f_bulk.result() + f_block.result()

    latest_dt = max((d["date"] for d in deals if d.get("date")), default=None)
    return latest_dt, deals


def _fetch_historical_30d_parallel(
    cookies: Dict[str, str],
    universe: set[str],
) -> Tuple[datetime.date, datetime.date, List[Dict[str, Any]]]:
    to_date = datetime.date.today()
    from_date = to_date - datetime.timedelta(days=30)
    from_str = from_date.strftime("%d-%m-%Y")
    to_str = to_date.strftime("%d-%m-%Y")

    def _fetch_opt(deal_type: str, option_type: str) -> List[Dict[str, Any]]:
        s = requests.Session()
        s.headers.update(_NSE_HEADERS)
        s.cookies.update(cookies)
        url = (
            f"{_HISTORICAL_DEALS_URL}?optionType={option_type}"
            f"&from={from_str}&to={to_str}&csv=true"
        )
        resp = s.get(url, timeout=15)
        resp.raise_for_status()
        return _parse_csv_deals(resp.content, deal_type, universe)

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_bulk = pool.submit(_fetch_opt, "BULK", "bulk_deals")
        f_block = pool.submit(_fetch_opt, "BLOCK", "block_deals")
        deals = f_bulk.result() + f_block.result()

    return from_date, to_date, deals


def _build_payload(
    deals: List[Dict[str, Any]],
    *,
    period: str,
    as_on_raw: Optional[str],
    source: str,
    from_date: Optional[datetime.date] = None,
    to_date: Optional[datetime.date] = None,
) -> Dict[str, Any]:
    iso_dates = sorted({d["date"] for d in deals if len(str(d.get("date", ""))) == 10})
    latest_iso = iso_dates[-1] if iso_dates else None

    if period == "latest" and latest_iso:
        deals = [d for d in deals if d.get("date") == latest_iso]
        iso_dates = [latest_iso]

    if period == "latest":
        deals.sort(key=lambda d: (d["value"], d["quantity"]), reverse=True)
    else:
        deals.sort(key=lambda d: (d["date"], d["value"], d["quantity"]), reverse=True)

    bulk_deals = [d for d in deals if d["deal_type"] == "BULK"]
    block_deals = [d for d in deals if d["deal_type"] == "BLOCK"]

    def _sum_val(items: List[Dict[str, Any]], side: Optional[str] = None) -> float:
        return round(
            sum(d["value"] for d in items if side is None or d["side"] == side),
            2,
        )

    parsed_as_on = _parse_nse_date(as_on_raw) or _parse_nse_date(latest_iso)
    as_on_iso = parsed_as_on.isoformat() if parsed_as_on else (latest_iso or "")
    as_on_display = parsed_as_on.strftime("%d %b %Y") if parsed_as_on else (as_on_raw or "Latest")

    first_iso = iso_dates[0] if iso_dates else (from_date.isoformat() if from_date else as_on_iso)
    last_iso = iso_dates[-1] if iso_dates else (to_date.isoformat() if to_date else as_on_iso)
    first_dt = _parse_nse_date(first_iso)
    last_dt = _parse_nse_date(last_iso)
    range_display = (
        f"{first_dt.strftime('%d %b %Y')} – {last_dt.strftime('%d %b %Y')}"
        if first_dt and last_dt and first_dt != last_dt
        else as_on_display
    )

    return {
        "period": period,
        "period_label": PERIOD_CONFIG[period]["label"],
        "as_on_date": as_on_display,
        "as_on_iso": as_on_iso,
        "range_label": range_display,
        "trading_days": len(iso_dates) if iso_dates else (1 if deals else 0),
        "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "source": source,
        "stale": False,
        "warning": None,
        "summary": {
            "total_count": len(deals),
            "bulk_count": len(bulk_deals),
            "block_count": len(block_deals),
            "unique_symbols": len({d["symbol"] for d in deals}),
            "total_value": _sum_val(deals),
            "bulk_buy_value": _sum_val(bulk_deals, "BUY"),
            "bulk_sell_value": _sum_val(bulk_deals, "SELL"),
            "block_buy_value": _sum_val(block_deals, "BUY"),
            "block_sell_value": _sum_val(block_deals, "SELL"),
        },
        "deals": deals,
    }


def _disk_cache_path(period: str) -> str:
    return os.path.join("cache_data", f"bulk_block_deals_{period}.json")


def _save_disk_cache(period: str, payload: Dict[str, Any]) -> None:
    try:
        path = _disk_cache_path(period)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(payload, f)
    except Exception as exc:
        logger.warning("Failed to write bulk/block deals disk cache (%s): %s", period, exc)


def _load_disk_cache(period: str) -> Optional[Dict[str, Any]]:
    candidates = [_disk_cache_path(period)]
    if period == "latest":
        candidates.append(os.path.join("cache_data", "bulk_block_deals.json"))
    for path in candidates:
        try:
            if os.path.isfile(path):
                with open(path, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as exc:
            logger.warning("Failed to read bulk/block deals disk cache (%s): %s", path, exc)
    return None


def _is_fresh_payload(payload: Dict[str, Any], max_age_seconds: int = _CACHE_TTL_SECONDS) -> bool:
    fetched_at = payload.get("fetched_at")
    if not fetched_at:
        return False
    try:
        dt = datetime.datetime.fromisoformat(str(fetched_at).replace("Z", "+00:00"))
        age = (datetime.datetime.now(datetime.timezone.utc) - dt).total_seconds()
        return age <= max_age_seconds
    except Exception:
        return False


def _refresh_latest_live(universe: set[str]) -> Dict[str, Any]:
    errors: List[str] = []
    session = _create_nse_session()
    try:
        as_on_raw, deals = _fetch_from_snapshot_api(session, universe)
        if deals:
            payload = _build_payload(deals, period="latest", as_on_raw=as_on_raw, source="nse_api")
            cache.set("nse:bulk_block_deals:latest", payload, ttl=_CACHE_TTL_SECONDS)
            _save_disk_cache("latest", payload)
            return payload
        errors.append("Snapshot API returned 0 deals")
    except Exception as exc:
        errors.append(f"Snapshot API error: {exc}")

    try:
        as_on_raw, deals = _fetch_from_archive_csvs(universe)
        if deals:
            payload = _build_payload(deals, period="latest", as_on_raw=as_on_raw, source="nse_archives_csv")
            cache.set("nse:bulk_block_deals:latest", payload, ttl=_CACHE_TTL_SECONDS)
            _save_disk_cache("latest", payload)
            return payload
        errors.append("Archive CSVs returned 0 deals")
    except Exception as exc:
        errors.append(f"Archive CSV error: {exc}")

    raise RuntimeError("; ".join(errors))


def _refresh_historical_live(universe: set[str]) -> Dict[str, Dict[str, Any]]:
    session = _create_nse_session()
    cookies = session.cookies.get_dict()
    from_30, to_30, deals_30 = _fetch_historical_30d_parallel(cookies, universe)

    cutoff_7_iso = (to_30 - datetime.timedelta(days=7)).isoformat()
    deals_7 = [d for d in deals_30 if str(d.get("date", "")) >= cutoff_7_iso]

    payload_30 = _build_payload(
        deals_30,
        period="30d",
        as_on_raw=None,
        source="nse_historical_csv",
        from_date=from_30,
        to_date=to_30,
    )
    payload_7 = _build_payload(
        deals_7,
        period="7d",
        as_on_raw=None,
        source="nse_historical_csv",
        from_date=to_30 - datetime.timedelta(days=7),
        to_date=to_30,
    )

    for p, pl in (("7d", payload_7), ("30d", payload_30)):
        cache.set(f"nse:bulk_block_deals:{p}", pl, ttl=_CACHE_TTL_SECONDS)
        _save_disk_cache(p, pl)

    return {"7d": payload_7, "30d": payload_30}


def _trigger_background_refresh(group: str) -> None:
    with _REFRESH_LOCK:
        if group in _REFRESHING_PERIODS:
            return
        _REFRESHING_PERIODS.add(group)

    def _worker():
        try:
            universe = _load_universe_symbols()
            if group == "latest":
                _refresh_latest_live(universe)
            else:
                _refresh_historical_live(universe)
        except Exception as exc:
            logger.debug("Background deals refresh (%s) skipped: %s", group, exc)
        finally:
            with _REFRESH_LOCK:
                _REFRESHING_PERIODS.discard(group)

    threading.Thread(target=_worker, daemon=True).start()


def get_bulk_block_deals(period: str = "latest", force_refresh: bool = False) -> Dict[str, Any]:
    """
    Return NSE Bulk & Block deals payload for `period` in {'latest', '7d', '30d'}.
    - Serves memory cache (<1ms) and saved disk snapshot (<5ms) immediately,
      refreshing stale snapshots (>15 min) asynchronously in the background.
    - Also pre-warms 7d/30d caches in background when `latest` is opened.
    """
    if period not in PERIOD_CONFIG:
        raise ValueError(f"Unsupported period '{period}'. Must be one of: {', '.join(PERIOD_CONFIG)}")

    cache_key = f"nse:bulk_block_deals:{period}"
    group = "latest" if period == "latest" else "historical"

    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

        disk_payload = _load_disk_cache(period)
        if disk_payload is not None:
            fresh = _is_fresh_payload(disk_payload)
            cache.set(cache_key, disk_payload, ttl=_CACHE_TTL_SECONDS if fresh else 180)
            if not fresh:
                _trigger_background_refresh(group)
            elif period == "latest" and _load_disk_cache("30d") is None:
                _trigger_background_refresh("historical")
            return disk_payload

    universe = _load_universe_symbols()
    try:
        if period == "latest":
            payload = _refresh_latest_live(universe)
            if cache.get("nse:bulk_block_deals:30d") is None:
                _trigger_background_refresh("historical")
            return payload
        else:
            built = _refresh_historical_live(universe)
            return built[period]
    except Exception as exc:
        logger.warning("Live NSE bulk/block fetch failed for %s (%s); checking disk cache.", period, exc)
        disk_payload = _load_disk_cache(period)
        if disk_payload is not None:
            disk_payload["stale"] = True
            disk_payload["warning"] = "Showing last cached NSE snapshot (live NSE fetch temporarily unavailable)."
            cache.set(cache_key, disk_payload, ttl=120)
            return disk_payload
        raise RuntimeError(f"Unable to fetch NSE Bulk & Block deals ({exc})")


def get_latest_bulk_block_deals(force_refresh: bool = False) -> Dict[str, Any]:
    """Backwards-compatible helper for the latest trading day deals."""
    return get_bulk_block_deals(period="latest", force_refresh=force_refresh)
