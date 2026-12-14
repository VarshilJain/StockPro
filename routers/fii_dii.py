"""
routers/fii_dii.py — Institutional FII & DII Flows API endpoints (latest, 7d, 30d).
"""

from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse

from auth import get_current_user
import fii_dii_service

router = APIRouter(prefix="/api/fii-dii", tags=["FII / DII Flows"])


@router.get("")
def get_fii_dii(
    period: Literal["latest", "7d", "30d"] = Query(
        "latest", description="Time window: 'latest', '7d', or '30d'"
    ),
    refresh: bool = Query(False, description="Force fresh fetch from NSE/NSDL bypassing cache"),
    current_user: dict = Depends(get_current_user),
):
    """Return NSE FII/DII cash flows, NSDL FPI flows for the requested window, and F&O positioning."""
    try:
        payload = fii_dii_service.get_fii_dii_overview(period=period, force_refresh=refresh)
        return JSONResponse(content=payload)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to load FII/DII flows: {exc}")
