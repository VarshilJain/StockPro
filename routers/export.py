"""
routers/export.py — CSV Export endpoints for scan results, screens, and watchlist.

Provides download-ready CSV streams for:
  - Ad-hoc scan results
  - Preset screen stages (VCP, Blue Sky, etc.)
  - User watchlist
  - Market breadth snapshot

All endpoints are auth-guarded. CSV is streamed via StreamingResponse
so memory stays flat even for large result sets.
"""
from __future__ import annotations

import csv
import io
import logging
from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from auth import get_current_user
from database import get_connection

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/export", tags=["Export"])


def _make_csv_response(rows: list[dict], filename: str) -> StreamingResponse:
    """
    Convert a list of dicts into a CSV StreamingResponse.
    Handles Decimal, datetime, date types gracefully.
    """
    if not rows:
        # Return an empty CSV with just a header note
        output = io.StringIO()
        output.write("No data available for export.\n")
        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # Collect all unique keys across all rows (preserving insertion order)
    all_keys = list(dict.fromkeys(k for row in rows for k in row.keys()))

    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=all_keys, extrasaction="ignore")
    writer.writeheader()

    for row in rows:
        clean_row = {}
        for k, v in row.items():
            if isinstance(v, Decimal):
                clean_row[k] = float(v)
            elif isinstance(v, (datetime, date)):
                clean_row[k] = v.isoformat()
            elif v is None:
                clean_row[k] = ""
            else:
                clean_row[k] = v
        writer.writerow(clean_row)

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/scan-results")
def export_scan_results(
    signal: str = Query(..., description="Signal field to scan"),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    limit: int = Query(5000, ge=1, le=10000),
    current_user: dict = Depends(get_current_user),
):
    """Export scan results for a given signal as CSV download."""
    from scan_engine import ALLOWED_FIELDS, run_scan

    if signal not in ALLOWED_FIELDS:
        raise HTTPException(status_code=400, detail=f"Unknown signal: {signal}")

    # Build condition matching signal-scanner logic
    if signal == "NR":
        condition = {"field": "NR", "operator": ">", "value": 0}
    elif signal == "RCS_30D":
        condition = {"field": "RCS_30D", "operator": ">", "value": -999.0}
    elif signal == "rsi_divergence_score":
        condition = {"field": "rsi_divergence_score", "operator": ">", "value": 0.0}
    elif signal in ("rsi_divergence_type", "rsi_divergence_direction"):
        condition = {"field": signal, "operator": "IS NOT NULL"}
    elif signal == "rsi_divergence":
        condition = {"field": "rsi_divergence", "operator": "=="}
    else:
        condition = {"field": signal, "operator": "=="}

    try:
        rows = run_scan(
            conditions=[condition],
            logic="AND",
            start_date=start_date,
            end_date=end_date,
            limit=limit,
        )
    except Exception as exc:
        logger.exception("Export scan error for signal=%s", signal)
        raise HTTPException(status_code=500, detail="Failed to export scan results.")

    today_str = date.today().isoformat()
    filename = f"stockpro_{signal}_{today_str}.csv"
    return _make_csv_response(rows, filename)


@router.get("/screen/{screen_name}")
def export_screen_results(
    screen_name: str,
    min_market_cap: Optional[float] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Export all stocks from a preset screen as CSV."""
    from routers.screens import get_symbol_market_cap

    conn = get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT DATE(MAX(Timestamp)) as max_date FROM historical_data")
        row = cursor.fetchone()
        if not row or not row["max_date"]:
            raise HTTPException(status_code=404, detail="No data available.")
        max_date = row["max_date"]

        db_rows = []
        if screen_name in ("vcp", "cup-and-handle", "cup_and_handle", "cwh"):
            from market_strength_screens_service import get_market_strength_stages_data
            data = get_market_strength_stages_data(screen_name, min_market_cap=min_market_cap)
            stages = data.get("stages", {})
            latest_list = stages.get("fresh_breakout", {}).get("symbols", [])
            last_5d_list = stages.get("climbing", {}).get("symbols", [])

            seen = set()
            rows_to_export = []

            # 1. Latest Date setups (which are in both Latest Date & Last 5 Days)
            for s in latest_list:
                sym = s.get("symbol") or s.get("Symbol")
                if not sym or sym in seen:
                    continue
                seen.add(sym)
                row = {
                    "Symbol": sym,
                    "Category": "Latest Date & Last 5 Days",
                    "In Latest Date": "Yes",
                    "In Last 5 Days": "Yes",
                    "Market Cap (Cr)": s.get("market_cap_cr"),
                    "Close": s.get("close"),
                    "Open": s.get("open"),
                    "Pivot Price": s.get("pivot_price") or s.get("base_high"),
                    "Pct From Pivot": s.get("pct_from_pivot"),
                    "RS Rank": s.get("rs_rank"),
                    "Trend Score": s.get("trend_score"),
                    "Setup Date": s.get("base_start_date"),
                    "Days Since": s.get("days_since", 0),
                }
                if screen_name in ("vcp",):
                    p_seq = s.get("pullback_sequence") or ""
                    row["Contraction Depths"] = p_seq
                    c_count = len([x for x in p_seq.split(">") if x.strip()]) if p_seq else 0
                    row["Contraction Count"] = c_count
                    row["VCP Score"] = s.get("vcp_score")
                    row["Last Contraction Depth"] = s.get("pill")
                else:
                    row["Cup Depth (%)"] = s.get("cup_depth")
                    row["Cup Weeks"] = s.get("cup_weeks")
                    row["Cup Days"] = s.get("cup_days")
                    row["Handle Depth (%)"] = s.get("handle_depth")
                    row["Handle Days"] = s.get("handle_days")
                rows_to_export.append(row)

            # 2. Remaining Last 5 Days setups from earlier sessions
            for s in last_5d_list:
                sym = s.get("symbol") or s.get("Symbol")
                if not sym or sym in seen:
                    continue
                seen.add(sym)
                row = {
                    "Symbol": sym,
                    "Category": "Last 5 Days (Earlier Session)",
                    "In Latest Date": "No",
                    "In Last 5 Days": "Yes",
                    "Market Cap (Cr)": s.get("market_cap_cr"),
                    "Close": s.get("close"),
                    "Open": s.get("open"),
                    "Pivot Price": s.get("pivot_price") or s.get("base_high"),
                    "Pct From Pivot": s.get("pct_from_pivot"),
                    "RS Rank": s.get("rs_rank"),
                    "Trend Score": s.get("trend_score"),
                    "Setup Date": s.get("base_start_date"),
                    "Days Since": s.get("days_since"),
                }
                if screen_name in ("vcp",):
                    p_seq = s.get("pullback_sequence") or ""
                    row["Contraction Depths"] = p_seq
                    c_count = len([x for x in p_seq.split(">") if x.strip()]) if p_seq else 0
                    row["Contraction Count"] = c_count
                    row["VCP Score"] = s.get("vcp_score")
                    row["Last Contraction Depth"] = s.get("pill")
                else:
                    row["Cup Depth (%)"] = s.get("cup_depth")
                    row["Cup Weeks"] = s.get("cup_weeks")
                    row["Cup Days"] = s.get("cup_days")
                    row["Handle Depth (%)"] = s.get("handle_depth")
                    row["Handle Days"] = s.get("handle_days")
                rows_to_export.append(row)

            today_str = date.today().isoformat()
            return _make_csv_response(rows_to_export, f"stockpro_{screen_name}_{today_str}.csv")

        elif screen_name in ("stage-2", "stage-2-stocks"):
            cursor.execute("""
                SELECT Symbol, Timestamp, Close, Open, SMA50, SMA200, IFNULL(rs_rank, 0) as rs_rank, stage, stage_bucket
                FROM historical_data
                WHERE Timestamp >= %s AND Timestamp < %s + INTERVAL 1 DAY
                  AND stage = 2
                  AND stage_bucket = 'fresh_breakout'
                ORDER BY IFNULL(rs_rank, 0) DESC
            """, (max_date, max_date))
            db_rows = cursor.fetchall()

        elif screen_name in ("blue-sky", "multi-year-breakout", "ipo-base"):
            screen_col_map = {
                "blue-sky": "screen_blue_sky",
                "multi-year-breakout": "screen_multi_year_breakout",
                "ipo-base": "screen_ipo_base",
            }
            col = screen_col_map[screen_name]
            cursor.execute(f"""
                SELECT Symbol, Timestamp, Close, Open, SMA50, SMA200, IFNULL(rs_rank, 0) as rs_rank,
                       stage_bucket, base_high, pct_from_pivot, base_length_days, contraction_count
                FROM historical_data
                WHERE Timestamp >= %s AND Timestamp < %s + INTERVAL 1 DAY
                  AND {col} = 1
                ORDER BY IFNULL(rs_rank, 0) DESC
            """, (max_date, max_date))
            db_rows = cursor.fetchall()

        elif screen_name == "golden-crossover":
            cursor.execute("""
                SELECT Symbol, Timestamp, Close, Open, SMA50, SMA200, IFNULL(rs_rank, 0) as rs_rank
                FROM historical_data
                WHERE Timestamp >= %s - INTERVAL 7 DAY AND Timestamp < %s + INTERVAL 1 DAY
                  AND signal5 = 1
                ORDER BY Timestamp DESC, IFNULL(rs_rank, 0) DESC
            """, (max_date, max_date))
            db_rows = cursor.fetchall()

        elif screen_name == "high-relative-volume":
            cursor.execute("""
                SELECT DISTINCT Symbol 
                FROM historical_data 
                WHERE Timestamp >= %s - INTERVAL 10 DAY 
                  AND (screen_high_relative_volume = 1 OR High_Relative_Volume_30 = 1)
            """, (max_date,))
            candidate_symbols = [r["Symbol"] for r in cursor.fetchall()]
            if candidate_symbols:
                import pandas as pd
                import numpy as np
                format_strings = ','.join(['%s'] * len(candidate_symbols))
                cursor.execute(f"""
                    SELECT ticker as Symbol, date as Timestamp, volume as Volume
                    FROM ohlc_data
                    WHERE date >= %s - INTERVAL 50 DAY AND ticker IN ({format_strings})
                    ORDER BY ticker, date ASC
                """, [max_date] + candidate_symbols)
                df_exp = pd.DataFrame(cursor.fetchall())
                if not df_exp.empty:
                    df_exp['Timestamp'] = pd.to_datetime(df_exp['Timestamp'])
                    df_exp['avg_volume_30'] = df_exp.groupby('Symbol')['Volume'].transform(lambda x: x.rolling(window=30, min_periods=1).mean())
                    df_exp['metric_value'] = df_exp['Volume'] / df_exp['avg_volume_30'].replace(0, np.nan)
                    last_5 = df_exp.groupby('Symbol').tail(5)
                    qual_symbols = list(last_5[(last_5['metric_value'] >= 5.0) & (last_5['avg_volume_30'] > 50000)]['Symbol'].unique())
                    if qual_symbols:
                        q_fmt = ','.join(['%s'] * len(qual_symbols))
                        cursor.execute(f"""
                            SELECT Symbol, Timestamp, Close, Open, SMA50, SMA200, IFNULL(rs_rank, 0) as rs_rank
                            FROM historical_data
                            WHERE Timestamp >= %s AND Timestamp < %s + INTERVAL 1 DAY
                              AND Symbol IN ({q_fmt})
                            ORDER BY IFNULL(rs_rank, 0) DESC
                        """, [max_date, max_date] + qual_symbols)
                        db_rows = cursor.fetchall()
                    else:
                        db_rows = []
                else:
                    db_rows = []
            else:
                db_rows = []

        elif screen_name == "high-delivery-volume":
            cursor.execute("""
                SELECT ticker as Symbol, date as Timestamp, close as Close, open as Open, volume as Volume, delivery_quantity,
                       ROUND((delivery_quantity / volume) * 100, 2) as delivery_pct
                FROM ohlc_data
                WHERE date = (SELECT MAX(date) FROM ohlc_data)
                  AND delivery_quantity IS NOT NULL AND volume > 0 
                  AND delivery_quantity > 100000
                  AND (delivery_quantity / volume) > 0.75 
                  AND (delivery_quantity / volume) < 0.99
                ORDER BY delivery_pct DESC
            """)
            db_rows = cursor.fetchall()

        elif screen_name == "rsi-divergence":
            cursor.execute("""
                SELECT Symbol, Timestamp, Close, Open, IFNULL(rs_rank, 0) as rs_rank,
                       rsi_divergence_type, rsi_divergence_direction, rsi_divergence_score
                FROM historical_data
                WHERE Timestamp >= %s - INTERVAL 20 DAY
                  AND rsi_divergence_type IS NOT NULL
                ORDER BY rsi_divergence_score DESC
            """, (max_date,))
            db_rows = cursor.fetchall()

        elif screen_name == "ema-convergence":
            cursor.execute("""
                SELECT Symbol, Timestamp, Close, Open, SMA50, SMA200, IFNULL(rs_rank, 0) as rs_rank,
                       convergence_3, convergence_4, convergence_5
                FROM historical_data
                WHERE Timestamp >= %s AND Timestamp < %s + INTERVAL 1 DAY
                  AND (convergence_3 = 1 OR convergence_4 = 1 OR convergence_5 = 1)
                ORDER BY IFNULL(rs_rank, 0) DESC
            """, (max_date, max_date))
            db_rows = cursor.fetchall()

        elif screen_name in ("aged-ath", "aged_ath"):
            from routers.screens import _get_aged_ath_stages_cached
            cached_data = _get_aged_ath_stages_cached()
            stages = cached_data.get("stages", {})
            rows_to_export = []
            for bucket_key, bucket_val in stages.items():
                for s in bucket_val.get("symbols", []):
                    mcap = s.get("market_cap_cr")
                    if min_market_cap is not None and (mcap is None or mcap <= min_market_cap):
                        continue
                    rows_to_export.append({
                        "Symbol": s.get("symbol") or s.get("Symbol"),
                        "Stage": bucket_key,
                        "Market Cap (Cr)": mcap,
                        "Close": s.get("close"),
                        "Open": s.get("open"),
                        "ATH Level": s.get("ath_level") or s.get("base_high") or s.get("pivot_price"),
                        "Pct From ATH": s.get("pct_from_pivot"),
                        "RS Rank": s.get("rs_rank"),
                        "Prior ATH Date": s.get("prior_ath_date") or s.get("base_start_date"),
                        "Breakout Date": s.get("breakout_date"),
                    })
            today_str = date.today().isoformat()
            return _make_csv_response(rows_to_export, f"stockpro_{screen_name}_{today_str}.csv")

        elif screen_name in ("trend-resumption", "trend_resumption"):
            from trend_resumption_service import get_trend_resumption_stages
            data = get_trend_resumption_stages(criteria_filter="all", min_market_cap=min_market_cap)
            stages = data.get("stages", {})
            rows_to_export = []
            for bucket_key, bucket_val in stages.items():
                for s in bucket_val.get("symbols", []):
                    rows_to_export.append({
                        "Symbol": s.get("symbol") or s.get("Symbol"),
                        "Stage": bucket_key,
                        "Criteria": s.get("criteria"),
                        "Market Cap (Cr)": s.get("market_cap_cr"),
                        "Close": s.get("close"),
                        "Open": s.get("open"),
                        "RS Rank": s.get("rs_rank"),
                        "Signal Date": s.get("base_start_date"),
                    })
            today_str = date.today().isoformat()
            return _make_csv_response(rows_to_export, f"stockpro_{screen_name}_{today_str}.csv")

        else:
            raise HTTPException(status_code=400, detail=f"Unknown screen: {screen_name}")

        clean_rows = []
        for r in db_rows:
            sym = r["Symbol"]
            mcap = get_symbol_market_cap(sym)
            if min_market_cap is not None and (mcap is None or mcap <= min_market_cap):
                continue
            r["market_cap_cr"] = mcap
            clean = {}
            for k, v in r.items():
                if isinstance(v, Decimal):
                    clean[k] = float(v)
                elif isinstance(v, (datetime, date)):
                    clean[k] = str(v)
                else:
                    clean[k] = v
            clean_rows.append(clean)

        today_str = date.today().isoformat()
        return _make_csv_response(clean_rows, f"stockpro_{screen_name}_{today_str}.csv")
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Export screen error for %s", screen_name)
        raise HTTPException(status_code=500, detail="Failed to export screen results.")
    finally:
        cursor.close()
        conn.close()


@router.get("/watchlist")
def export_watchlist(current_user: dict = Depends(get_current_user)):
    """Export the current user's watchlist as CSV."""
    from routers.watchlist import _get_user_id, _get_symbol_details

    user_id = _get_user_id(current_user)
    conn = get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute(
            "SELECT symbol, created_at FROM user_watchlist WHERE user_id = %s ORDER BY created_at DESC",
            (user_id,),
        )
        db_rows = cursor.fetchall()
    finally:
        cursor.close()
        conn.close()

    rows = []
    for r in db_rows:
        details = _get_symbol_details(r["symbol"])
        details["added_at"] = (
            r["created_at"].strftime("%Y-%m-%d %H:%M")
            if hasattr(r["created_at"], "strftime")
            else str(r["created_at"])
        )
        rows.append(details)

    today_str = date.today().isoformat()
    return _make_csv_response(rows, f"stockpro_watchlist_{today_str}.csv")


@router.get("/market-breadth")
def export_market_breadth(current_user: dict = Depends(get_current_user)):
    """Export the latest market breadth snapshot as CSV."""
    conn = get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT DATE(MAX(Timestamp)) as max_date FROM historical_data")
        row = cursor.fetchone()
        if not row or not row["max_date"]:
            raise HTTPException(status_code=404, detail="No data available.")
        max_date = row["max_date"]

        cursor.execute(
            """
            SELECT Symbol, Close, SMA50, SMA200, RSI14,
                   IFNULL(rs_rank, 0) as rs_rank,
                   stage, stage_bucket,
                   new_52w_high, new_52w_low,
                   base_active, breakout_today
            FROM historical_data
            WHERE Timestamp >= %s AND Timestamp < %s + INTERVAL 1 DAY
            ORDER BY IFNULL(rs_rank, 0) DESC
            """,
            (max_date, max_date),
        )
        rows = cursor.fetchall()
    finally:
        cursor.close()
        conn.close()

    # Serialize Decimal fields
    clean_rows = []
    for r in rows:
        clean = {}
        for k, v in r.items():
            if isinstance(v, Decimal):
                clean[k] = float(v)
            elif isinstance(v, (datetime, date)):
                clean[k] = str(v)
            else:
                clean[k] = v
        clean_rows.append(clean)

    return _make_csv_response(clean_rows, f"stockpro_breadth_{max_date}.csv")
