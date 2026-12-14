"""
fii_dii_service.py — Official NSE & NSDL FII / DII Institutional Flows Service
==============================================================================
Fast, parallelized institutional flow aggregator supporting `period` in {'latest', '7d', '30d'}:
  1. NSE India Provisional Cash Flows (/api/fiidiiTradeReact + /api/fiidiiTradeNse)
  2. NSDL Confirmed FPI Cash & Derivatives Flows (Monthly.aspx + Archive.aspx)
  3. NSE Participant-wise F&O Open Interest (fao_participant_oi_DDMMYYYY.csv)

Performance design:
  - Parallelizes NSE Cash, NSDL (Monthly + Archive), and Participant OI via ThreadPoolExecutor.
  - Fetches the 30-day NSDL raw dataset once and derives `latest`, `7d`, and `30d` views cleanly.
  - Serves fresh/saved disk snapshots (`cache_data/fii_dii_<period>.json`) immediately (<10ms)
    and refreshes stale snapshots (>15 min) asynchronously in the background.
"""

from __future__ import annotations

import datetime
import io
import json
import logging
import os
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
import requests

import cache

logger = logging.getLogger(__name__)

_CACHE_TTL_SECONDS = 900  # 15 minutes
_PROVISIONAL_HISTORY_PATH = os.path.join("cache_data", "fii_dii_provisional_history.json")
_REFRESH_LOCK = threading.Lock()
_REFRESH_IN_FLIGHT = False

PERIOD_CONFIG: Dict[str, Dict[str, Any]] = {
    "latest": {"days": 0, "label": "Latest Date"},
    "7d": {"days": 7, "label": "Last 7 Days"},
    "30d": {"days": 30, "label": "Last 30 Days"},
}

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/120.0.0.0 Safari/537.36"
)

_NSE_HEADERS = {
    "User-Agent": _USER_AGENT,
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nseindia.com/reports/fii-dii",
}


def _parse_number(val: Any) -> float:
    """Parse standard or accounting-parentheses numbers like '(969.95)' or '16,147.01'."""
    if val is None:
        return 0.0
    s = str(val).strip()
    if not s or s.lower() in ("nan", "none", "-", "na"):
        return 0.0
    negative = s.startswith("(") and s.endswith(")")
    if negative:
        s = s[1:-1].strip()
    s = s.replace(",", "").replace("Rs.", "").strip()
    try:
        num = float(s)
        return -num if negative else num
    except ValueError:
        return 0.0


def _parse_date(raw: Any) -> Optional[datetime.date]:
    if raw is None:
        return None
    try:
        if pd.isna(raw):
            return None
    except Exception:
        pass
    s = str(raw).strip()
    if not s or s.lower() in ("nan", "nat", "none", "note", "-", "na"):
        return None
    for fmt in ("%d-%b-%Y", "%d-%B-%Y", "%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%b %d, %Y"):
        try:
            return datetime.datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    try:
        parsed = pd.to_datetime(s, errors="coerce")
        if pd.isna(parsed):
            return None
        return parsed.date()
    except Exception:
        return None


def _create_nse_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(_NSE_HEADERS)
    session.get("https://www.nseindia.com", timeout=8)
    return session


def _normalize_nse_cash_rows(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    out: Dict[str, Any] = {"date": None, "date_iso": None, "fii": None, "dii": None, "combined_net": 0.0}
    for item in rows or []:
        cat = str(item.get("category") or "").strip().upper()
        dt = _parse_date(item.get("date"))
        if dt and not out["date_iso"]:
            out["date_iso"] = dt.isoformat()
            out["date"] = dt.strftime("%d %b %Y")
        entry = {
            "category": str(item.get("category") or "").strip(),
            "date": dt.isoformat() if dt else str(item.get("date") or ""),
            "buy_cr": round(_parse_number(item.get("buyValue")), 2),
            "sell_cr": round(_parse_number(item.get("sellValue")), 2),
            "net_cr": round(_parse_number(item.get("netValue")), 2),
        }
        if "FII" in cat or "FPI" in cat:
            out["fii"] = entry
        elif "DII" in cat:
            out["dii"] = entry

    fii_net = out["fii"]["net_cr"] if out["fii"] else 0.0
    dii_net = out["dii"]["net_cr"] if out["dii"] else 0.0
    out["combined_net"] = round(fii_net + dii_net, 2)
    return out


def _fetch_nse_cash_flows() -> Dict[str, Any]:
    session = _create_nse_session()
    all_exch_resp = session.get("https://www.nseindia.com/api/fiidiiTradeReact", timeout=10)
    all_exch_resp.raise_for_status()
    all_exch = _normalize_nse_cash_rows(all_exch_resp.json())

    nse_only: Optional[Dict[str, Any]] = None
    try:
        nse_resp = session.get("https://www.nseindia.com/api/fiidiiTradeNse", timeout=8)
        if nse_resp.ok:
            nse_only = _normalize_nse_cash_rows(nse_resp.json())
    except Exception as exc:
        logger.debug("NSE-only FII/DII fetch failed: %s", exc)

    return {
        "all_exchanges": all_exch,
        "nse_only": nse_only,
    }


def _update_provisional_history(all_exch: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Persist daily NSE provisional FII/DII totals so a multi-day trend accumulates automatically."""
    history: Dict[str, Dict[str, Any]] = {}
    try:
        if os.path.isfile(_PROVISIONAL_HISTORY_PATH):
            with open(_PROVISIONAL_HISTORY_PATH, "r", encoding="utf-8") as f:
                loaded = json.load(f)
                if isinstance(loaded, list):
                    for item in loaded:
                        if item.get("date"):
                            history[item["date"]] = item
    except Exception as exc:
        logger.debug("Could not read provisional FII/DII history: %s", exc)

    date_iso = all_exch.get("date_iso")
    if date_iso and (all_exch.get("fii") or all_exch.get("dii")):
        fii = all_exch.get("fii") or {}
        dii = all_exch.get("dii") or {}
        history[date_iso] = {
            "date": date_iso,
            "display_date": all_exch.get("date") or date_iso,
            "fii_buy_cr": fii.get("buy_cr", 0.0),
            "fii_sell_cr": fii.get("sell_cr", 0.0),
            "fii_net_cr": fii.get("net_cr", 0.0),
            "dii_buy_cr": dii.get("buy_cr", 0.0),
            "dii_sell_cr": dii.get("sell_cr", 0.0),
            "dii_net_cr": dii.get("net_cr", 0.0),
            "combined_net_cr": all_exch.get("combined_net", 0.0),
        }
        try:
            os.makedirs(os.path.dirname(_PROVISIONAL_HISTORY_PATH), exist_ok=True)
            sorted_rows = sorted(history.values(), key=lambda r: r["date"], reverse=True)[:90]
            with open(_PROVISIONAL_HISTORY_PATH, "w", encoding="utf-8") as f:
                json.dump(sorted_rows, f)
            return sorted_rows
        except Exception as exc:
            logger.debug("Could not save provisional FII/DII history: %s", exc)

    return sorted(history.values(), key=lambda r: r["date"], reverse=True)[:90]


def _parse_nsdl_investment_table(df: pd.DataFrame) -> List[Dict[str, Any]]:
    t = df.copy()
    t.columns = [c[-1] if isinstance(c, tuple) else str(c) for c in t.columns]
    if len(t.columns) < 7:
        return []

    col_date = t.columns[0]
    col_cat = t.columns[1]
    col_route = t.columns[2]
    col_buy = t.columns[3]
    col_sell = t.columns[4]
    col_net_inr = t.columns[5]
    col_net_usd = t.columns[6]

    rows: List[Dict[str, Any]] = []
    for _, rec in t.iterrows():
        dt = _parse_date(rec.get(col_date))
        if not dt:
            continue
        cat = str(rec.get(col_cat) or "").strip()
        route = str(rec.get(col_route) or "").strip()
        if not cat or cat.lower() == "note":
            continue
        rows.append(
            {
                "date": dt.isoformat(),
                "display_date": dt.strftime("%d %b %Y"),
                "category": cat,
                "route": route,
                "buy_cr": round(_parse_number(rec.get(col_buy)), 2),
                "sell_cr": round(_parse_number(rec.get(col_sell)), 2),
                "net_cr": round(_parse_number(rec.get(col_net_inr)), 2),
                "net_usd_m": round(_parse_number(rec.get(col_net_usd)), 2),
            }
        )
    return rows


def _parse_nsdl_derivatives_table(df: pd.DataFrame) -> List[Dict[str, Any]]:
    t = df.copy()
    t.columns = [str(c[-1]) if isinstance(c, tuple) else str(c) for c in t.columns]
    if len(t.columns) < 8:
        return []

    rows: List[Dict[str, Any]] = []
    for _, rec in t.iterrows():
        dt = _parse_date(rec.iloc[0])
        if not dt:
            continue
        product = str(rec.iloc[1] or "").strip()
        if not product or product.lower() == "note":
            continue
        buy_contracts = int(round(_parse_number(rec.iloc[2])))
        buy_cr = round(_parse_number(rec.iloc[3]), 2)
        sell_contracts = int(round(_parse_number(rec.iloc[4])))
        sell_cr = round(_parse_number(rec.iloc[5]), 2)
        oi_contracts = int(round(_parse_number(rec.iloc[6])))
        oi_cr = round(_parse_number(rec.iloc[7]), 2)
        rows.append(
            {
                "date": dt.isoformat(),
                "display_date": dt.strftime("%d %b %Y"),
                "product": product,
                "buy_contracts": buy_contracts,
                "buy_cr": buy_cr,
                "sell_contracts": sell_contracts,
                "sell_cr": sell_cr,
                "net_cr": round(buy_cr - sell_cr, 2),
                "oi_contracts": oi_contracts,
                "oi_cr": oi_cr,
            }
        )
    return rows


def _fetch_nsdl_monthly_raw() -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    session = requests.Session()
    session.headers.update({"User-Agent": _USER_AGENT})
    inv_rows: List[Dict[str, Any]] = []
    deriv_rows: List[Dict[str, Any]] = []

    try:
        r_m = session.get("https://www.fpi.nsdl.co.in/web/Reports/Monthly.aspx", timeout=12)
        if r_m.ok:
            tables = pd.read_html(io.StringIO(r_m.text))
            if len(tables) >= 1:
                inv_rows.extend(_parse_nsdl_investment_table(tables[0]))
            if len(tables) >= 2:
                deriv_rows.extend(_parse_nsdl_derivatives_table(tables[1]))
    except Exception as exc:
        logger.warning("NSDL Monthly.aspx fetch error: %s", exc)

    if not inv_rows:
        try:
            r_l = session.get("https://www.fpi.nsdl.co.in/web/Reports/Latest.aspx", timeout=12)
            if r_l.ok:
                tables = pd.read_html(io.StringIO(r_l.text))
                if len(tables) >= 1:
                    inv_rows.extend(_parse_nsdl_investment_table(tables[0]))
                if len(tables) >= 2:
                    deriv_rows.extend(_parse_nsdl_derivatives_table(tables[1]))
        except Exception as exc:
            logger.warning("NSDL Latest.aspx fetch error: %s", exc)

    return inv_rows, deriv_rows


def _fetch_nsdl_archive_month(month_end: datetime.date) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Fetch an entire prior month's FPI investment & derivatives tables via NSDL Archive.aspx POST."""
    session = requests.Session()
    session.headers.update({"User-Agent": _USER_AGENT})
    ra = session.get("https://www.fpi.nsdl.co.in/web/Reports/Archive.aspx", timeout=12)
    ra.raise_for_status()
    vs_m = re.search(r'id="__VIEWSTATE" value="([^"]*)"', ra.text)
    vsg_m = re.search(r'id="__VIEWSTATEGENERATOR" value="([^"]*)"', ra.text)
    ev_m = re.search(r'id="__EVENTVALIDATION" value="([^"]*)"', ra.text)
    if not (vs_m and vsg_m and ev_m):
        return [], []

    r_post = session.post(
        "https://www.fpi.nsdl.co.in/web/Reports/Archive.aspx",
        data={
            "__EVENTTARGET": "btnSubmit1",
            "__EVENTARGUMENT": "",
            "__VIEWSTATE": vs_m.group(1),
            "__VIEWSTATEGENERATOR": vsg_m.group(1),
            "__EVENTVALIDATION": ev_m.group(1),
            "hdnDate": month_end.strftime("%d-%b-%Y"),
            "hdnFlag": "",
        },
        timeout=15,
    )
    r_post.raise_for_status()
    ts = pd.read_html(io.StringIO(r_post.text))
    inv_rows = _parse_nsdl_investment_table(ts[1]) if len(ts) >= 2 else []
    deriv_rows = _parse_nsdl_derivatives_table(ts[2]) if len(ts) >= 3 else []
    return inv_rows, deriv_rows


def _slice_nsdl_window(
    all_inv: List[Dict[str, Any]],
    all_deriv: List[Dict[str, Any]],
    period: str,
) -> Dict[str, Any]:
    today = datetime.date.today()
    days = PERIOD_CONFIG[period]["days"]
    cutoff = today - datetime.timedelta(days=days) if days > 0 else None

    latest_dt_iso = max((r["date"] for r in all_inv), default=None)
    if period == "latest" and latest_dt_iso:
        window_inv = [r for r in all_inv if r["date"] == latest_dt_iso]
        latest_deriv_iso = max((r["date"] for r in all_deriv), default=latest_dt_iso)
        window_deriv = [r for r in all_deriv if r["date"] == latest_deriv_iso]
    elif cutoff is not None:
        cutoff_iso = cutoff.isoformat()
        window_inv = [r for r in all_inv if r["date"] >= cutoff_iso]
        window_deriv = [r for r in all_deriv if r["date"] >= cutoff_iso]
    else:
        window_inv = all_inv
        window_deriv = all_deriv

    by_date: Dict[str, Dict[str, Any]] = {}
    for row in window_inv:
        d_iso = row["date"]
        slot = by_date.setdefault(
            d_iso,
            {
                "date": d_iso,
                "display_date": row["display_date"],
                "equity_buy_cr": 0.0,
                "equity_sell_cr": 0.0,
                "equity_net_cr": 0.0,
                "equity_net_usd_m": 0.0,
                "debt_net_cr": 0.0,
                "hybrid_mf_net_cr": 0.0,
                "total_buy_cr": 0.0,
                "total_sell_cr": 0.0,
                "total_net_cr": 0.0,
                "total_net_usd_m": 0.0,
            },
        )
        cat = row["category"]
        route = row["route"]
        if cat == "Equity" and route == "Sub-total":
            slot["equity_buy_cr"] = row["buy_cr"]
            slot["equity_sell_cr"] = row["sell_cr"]
            slot["equity_net_cr"] = row["net_cr"]
            slot["equity_net_usd_m"] = row["net_usd_m"]
        elif cat.startswith("Debt") and route == "Sub-total":
            slot["debt_net_cr"] = round(slot["debt_net_cr"] + row["net_cr"], 2)
        elif cat in ("Hybrid", "Mutual Funds") and route == "Sub-total":
            slot["hybrid_mf_net_cr"] = round(slot["hybrid_mf_net_cr"] + row["net_cr"], 2)
        elif route == "Total":
            slot["total_buy_cr"] = row["buy_cr"]
            slot["total_sell_cr"] = row["sell_cr"]
            slot["total_net_cr"] = row["net_cr"]
            slot["total_net_usd_m"] = row["net_usd_m"]

    daily_series = sorted(by_date.values(), key=lambda x: x["date"])

    cat_order: List[str] = []
    cat_agg: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for r in sorted(window_inv, key=lambda x: x["date"]):
        if r["route"] not in ("Sub-total", "Total"):
            continue
        display_cat = "Total (All Categories)" if r["route"] == "Total" else r["category"]
        key = (display_cat, r["route"])
        if key not in cat_agg:
            cat_order.append(f"{display_cat}||{r['route']}")
            cat_agg[key] = {
                "category": display_cat,
                "route": r["route"],
                "buy_cr": 0.0,
                "sell_cr": 0.0,
                "net_cr": 0.0,
                "net_usd_m": 0.0,
            }
        agg = cat_agg[key]
        agg["buy_cr"] = round(agg["buy_cr"] + r["buy_cr"], 2)
        agg["sell_cr"] = round(agg["sell_cr"] + r["sell_cr"], 2)
        agg["net_cr"] = round(agg["net_cr"] + r["net_cr"], 2)
        agg["net_usd_m"] = round(agg["net_usd_m"] + r["net_usd_m"], 2)

    breakdown = []
    for k_str in cat_order:
        c_name, r_name = k_str.split("||", 1)
        breakdown.append(cat_agg[(c_name, r_name)])

    deriv_order: List[str] = []
    deriv_agg: Dict[str, Dict[str, Any]] = {}
    for d in sorted(window_deriv, key=lambda x: x["date"]):
        prod = d["product"]
        if prod not in deriv_agg:
            deriv_order.append(prod)
            deriv_agg[prod] = {
                "product": prod,
                "display_date": d["display_date"],
                "buy_contracts": 0,
                "buy_cr": 0.0,
                "sell_contracts": 0,
                "sell_cr": 0.0,
                "net_cr": 0.0,
                "oi_contracts": 0,
                "oi_cr": 0.0,
            }
        slot = deriv_agg[prod]
        slot["display_date"] = d["display_date"]
        slot["buy_contracts"] += d["buy_contracts"]
        slot["buy_cr"] = round(slot["buy_cr"] + d["buy_cr"], 2)
        slot["sell_contracts"] += d["sell_contracts"]
        slot["sell_cr"] = round(slot["sell_cr"] + d["sell_cr"], 2)
        slot["net_cr"] = round(slot["net_cr"] + d["net_cr"], 2)
        slot["oi_contracts"] = d["oi_contracts"]
        slot["oi_cr"] = d["oi_cr"]

    derivatives = [deriv_agg[p] for p in deriv_order]

    inflow_days = sum(1 for d in daily_series if d["equity_net_cr"] > 0)
    outflow_days = sum(1 for d in daily_series if d["equity_net_cr"] < 0)

    period_summary = {
        "days": len(daily_series),
        "inflow_days": inflow_days,
        "outflow_days": outflow_days,
        "equity_buy_cr": round(sum(d["equity_buy_cr"] for d in daily_series), 2),
        "equity_sell_cr": round(sum(d["equity_sell_cr"] for d in daily_series), 2),
        "equity_net_cr": round(sum(d["equity_net_cr"] for d in daily_series), 2),
        "equity_net_usd_m": round(sum(d["equity_net_usd_m"] for d in daily_series), 2),
        "debt_net_cr": round(sum(d["debt_net_cr"] for d in daily_series), 2),
        "total_net_cr": round(sum(d["total_net_cr"] for d in daily_series), 2),
        "total_net_usd_m": round(sum(d["total_net_usd_m"] for d in daily_series), 2),
    }

    first_disp = daily_series[0]["display_date"] if daily_series else None
    last_disp = daily_series[-1]["display_date"] if daily_series else None
    range_label = (
        f"{first_disp} – {last_disp}"
        if first_disp and last_disp and first_disp != last_disp
        else (last_disp or "Latest")
    )

    return {
        "as_on_date": last_disp,
        "range_label": range_label,
        "period_summary": period_summary,
        "daily_series": daily_series,
        "latest_breakdown": breakdown,
        "derivatives": derivatives,
    }


def _fetch_participant_oi(target_date: Optional[datetime.date] = None) -> Optional[Dict[str, Any]]:
    """Fetch NSE Participant-wise F&O Open Interest CSV (FII, DII, Pro, Client)."""
    headers = {"User-Agent": _USER_AGENT}
    base_date = target_date or datetime.date.today()

    for offset in range(6):
        dt = base_date - datetime.timedelta(days=offset)
        if dt.weekday() >= 5:
            continue
        url = f"https://nsearchives.nseindia.com/content/nsccl/fao_participant_oi_{dt.strftime('%d%m%Y')}.csv"
        try:
            resp = requests.get(url, headers=headers, timeout=8)
            if resp.status_code != 200 or "Client Type" not in resp.text:
                continue
            df = pd.read_csv(io.StringIO(resp.text), skiprows=1)
            df.columns = [str(c).strip() for c in df.columns]
            participants: List[Dict[str, Any]] = []
            fii_summary: Optional[Dict[str, Any]] = None

            for _, rec in df.iterrows():
                ctype = str(rec.get("Client Type") or "").strip()
                if not ctype or ctype.upper() == "TOTAL":
                    continue
                idx_long = int(round(_parse_number(rec.get("Future Index Long"))))
                idx_short = int(round(_parse_number(rec.get("Future Index Short"))))
                idx_total = idx_long + idx_short
                idx_long_pct = round((idx_long / idx_total) * 100, 1) if idx_total > 0 else 0.0

                stk_long = int(round(_parse_number(rec.get("Future Stock Long"))))
                stk_short = int(round(_parse_number(rec.get("Future Stock Short"))))

                opt_idx_call_net = int(
                    round(_parse_number(rec.get("Option Index Call Long")) - _parse_number(rec.get("Option Index Call Short")))
                )
                opt_idx_put_net = int(
                    round(_parse_number(rec.get("Option Index Put Long")) - _parse_number(rec.get("Option Index Put Short")))
                )

                row_obj = {
                    "participant": ctype,
                    "fut_idx_long": idx_long,
                    "fut_idx_short": idx_short,
                    "fut_idx_net": idx_long - idx_short,
                    "fut_idx_long_pct": idx_long_pct,
                    "fut_stk_long": stk_long,
                    "fut_stk_short": stk_short,
                    "fut_stk_net": stk_long - stk_short,
                    "opt_idx_call_net": opt_idx_call_net,
                    "opt_idx_put_net": opt_idx_put_net,
                    "total_long": int(round(_parse_number(rec.get("Total Long Contracts")))),
                    "total_short": int(round(_parse_number(rec.get("Total Short Contracts")))),
                }
                participants.append(row_obj)
                if ctype.upper() == "FII":
                    fii_summary = row_obj

            return {
                "date": dt.isoformat(),
                "display_date": dt.strftime("%d %b %Y"),
                "fii_summary": fii_summary,
                "participants": participants,
            }
        except Exception as exc:
            logger.debug("Participant OI fetch failed for %s: %s", dt, exc)
    return None


def _disk_cache_path(period: str) -> str:
    return os.path.join("cache_data", f"fii_dii_{period}.json")


def _save_disk_cache(period: str, payload: Dict[str, Any]) -> None:
    try:
        path = _disk_cache_path(period)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(payload, f)
    except Exception as exc:
        logger.warning("Failed to write FII/DII disk cache (%s): %s", period, exc)


def _load_disk_cache(period: str) -> Optional[Dict[str, Any]]:
    candidates = [_disk_cache_path(period)]
    if period == "latest":
        candidates.append(os.path.join("cache_data", "fii_dii_latest.json"))
    for path in candidates:
        try:
            if os.path.isfile(path):
                with open(path, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception as exc:
            logger.warning("Failed to read FII/DII disk cache (%s): %s", path, exc)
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


def _refresh_all_periods_live() -> Dict[str, Dict[str, Any]]:
    """
    Fetch NSE Cash, NSDL (current + prior month if 30d crosses month boundary),
    and NSE Participant OI in parallel, then materialize and cache latest, 7d, and 30d.
    """
    today = datetime.date.today()
    cutoff_30 = today - datetime.timedelta(days=30)
    archive_months: List[datetime.date] = []
    if (cutoff_30.year, cutoff_30.month) < (today.year, today.month):
        cursor = today.replace(day=1) - datetime.timedelta(days=1)
        while (cursor.year, cursor.month) >= (cutoff_30.year, cutoff_30.month):
            archive_months.append(cursor)
            cursor = cursor.replace(day=1) - datetime.timedelta(days=1)

    warnings: List[str] = []
    nse_cash: Optional[Dict[str, Any]] = None
    provisional_history: List[Dict[str, Any]] = []
    monthly_inv: List[Dict[str, Any]] = []
    monthly_deriv: List[Dict[str, Any]] = []
    archive_results: List[Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]] = []
    participant_oi: Optional[Dict[str, Any]] = None

    with ThreadPoolExecutor(max_workers=4 + len(archive_months)) as pool:
        fut_cash = pool.submit(_fetch_nse_cash_flows)
        fut_nsdl_m = pool.submit(_fetch_nsdl_monthly_raw)
        fut_oi = pool.submit(_fetch_participant_oi, None)
        fut_archives = [pool.submit(_fetch_nsdl_archive_month, m_end) for m_end in archive_months]

        try:
            nse_cash = fut_cash.result()
            provisional_history = _update_provisional_history(nse_cash["all_exchanges"])
        except Exception as exc:
            warnings.append(f"NSE provisional cash flows unavailable ({exc})")
            provisional_history = _update_provisional_history({})

        try:
            monthly_inv, monthly_deriv = fut_nsdl_m.result()
        except Exception as exc:
            warnings.append(f"NSDL Monthly flows unavailable ({exc})")

        for f_arch in fut_archives:
            try:
                archive_results.append(f_arch.result())
            except Exception as exc:
                logger.warning("NSDL Archive fetch error: %s", exc)

        try:
            participant_oi = fut_oi.result()
        except Exception as exc:
            logger.warning("Participant OI fetch error: %s", exc)

    if participant_oi is None:
        warnings.append("NSE participant F&O open interest unavailable")

    # Combine & deduplicate NSDL rows once
    dedup_inv: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    for row in monthly_inv:
        dedup_inv[(row["date"], row["category"], row["route"])] = row
    for a_inv, _ in archive_results:
        for row in a_inv:
            dedup_inv[(row["date"], row["category"], row["route"])] = row
    all_inv = list(dedup_inv.values())

    dedup_deriv: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for row in monthly_deriv:
        dedup_deriv[(row["date"], row["product"])] = row
    for _, a_deriv in archive_results:
        for row in a_deriv:
            dedup_deriv[(row["date"], row["product"])] = row
    all_deriv = list(dedup_deriv.values())

    has_any_live = bool(
        (nse_cash and (nse_cash["all_exchanges"].get("fii") or nse_cash["all_exchanges"].get("dii")))
        or all_inv
        or participant_oi
    )
    if not has_any_live:
        raise RuntimeError("Unable to load FII/DII data from NSE or NSDL.")

    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    warning_str = "; ".join(warnings) if warnings else None

    built: Dict[str, Dict[str, Any]] = {}
    for p, cfg in PERIOD_CONFIG.items():
        nsdl_slice = _slice_nsdl_window(all_inv, all_deriv, p) if all_inv else None
        as_on_date = (
            (nse_cash or {}).get("all_exchanges", {}).get("date")
            or (nsdl_slice or {}).get("as_on_date")
            or (participant_oi or {}).get("display_date")
            or "Latest"
        )
        payload = {
            "period": p,
            "period_label": cfg["label"],
            "as_on_date": as_on_date,
            "range_label": (nsdl_slice or {}).get("range_label") or as_on_date,
            "fetched_at": now_iso,
            "stale": False,
            "warning": warning_str,
            "nse_cash": nse_cash,
            "provisional_history": provisional_history,
            "nsdl": nsdl_slice,
            "participant_oi": participant_oi,
        }
        cache.set(f"nse:fii_dii:{p}", payload, ttl=_CACHE_TTL_SECONDS)
        _save_disk_cache(p, payload)
        built[p] = payload

    return built


def _trigger_background_refresh() -> None:
    global _REFRESH_IN_FLIGHT
    with _REFRESH_LOCK:
        if _REFRESH_IN_FLIGHT:
            return
        _REFRESH_IN_FLIGHT = True

    def _worker():
        global _REFRESH_IN_FLIGHT
        try:
            _refresh_all_periods_live()
        except Exception as exc:
            logger.debug("Background FII/DII refresh skipped: %s", exc)
        finally:
            with _REFRESH_LOCK:
                _REFRESH_IN_FLIGHT = False

    threading.Thread(target=_worker, daemon=True).start()


def get_fii_dii_overview(period: str = "latest", force_refresh: bool = False) -> Dict[str, Any]:
    """
    Return FII & DII flows for `period` in {'latest', '7d', '30d'}.
    - Checks in-memory cache first (<1ms).
    - Checks disk snapshot next (<5ms); if older than TTL, serves snapshot immediately
      and refreshes all 3 periods asynchronously in the background.
    - Fetches live in parallel only when no disk snapshot exists or `force_refresh=True`.
    """
    if period not in PERIOD_CONFIG:
        raise ValueError(f"Unsupported period '{period}'. Must be one of: {', '.join(PERIOD_CONFIG)}")

    cache_key = f"nse:fii_dii:{period}"
    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

        disk_payload = _load_disk_cache(period)
        if disk_payload is not None:
            cache.set(cache_key, disk_payload, ttl=180 if not _is_fresh_payload(disk_payload) else _CACHE_TTL_SECONDS)
            if not _is_fresh_payload(disk_payload):
                _trigger_background_refresh()
            return disk_payload

    try:
        built = _refresh_all_periods_live()
        return built[period]
    except Exception as exc:
        logger.warning("Live FII/DII fetch failed (%s); checking disk cache.", exc)
        disk_payload = _load_disk_cache(period)
        if disk_payload is not None:
            disk_payload["stale"] = True
            disk_payload["warning"] = "Showing last cached institutional flow snapshot (live sources unavailable)."
            cache.set(cache_key, disk_payload, ttl=120)
            return disk_payload
        raise
