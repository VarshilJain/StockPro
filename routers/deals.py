"""
routers/deals.py — NSE Bulk & Block Deals API endpoints (latest, 7d, 30d).
"""

from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse

from auth import get_current_user
import deals_service

router = APIRouter(prefix="/api/deals", tags=["Deals"])


@router.get("")
@router.get("/latest")
def get_deals(
    period: Literal["latest", "7d", "30d"] = Query(
        "latest", description="Time window: 'latest', '7d', or '30d'"
    ),
    refresh: bool = Query(False, description="Force fresh fetch from NSE bypassing cache"),
    current_user: dict = Depends(get_current_user),
):
    """Return NSE Bulk & Block deals for the latest date, last 7 days, or last 30 days."""
    try:
        payload = deals_service.get_bulk_block_deals(period=period, force_refresh=refresh)
        return JSONResponse(content=payload)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to load Bulk & Block deals: {exc}")
