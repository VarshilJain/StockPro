"""
cache.py — In-memory caching layer with data-version fingerprinting and TTL.

Provides fast O(1) in-memory response caching for screen stages, summaries, and scanner results.
Entries are validated against a data_version string (e.g. latest DB Timestamp).
When test.py or ingest.py updates the database, the data_version changes and
all stale entries are automatically invalidated.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

_lock = threading.Lock()
_store: Dict[str, Dict[str, Any]] = {}
_hits = 0
_misses = 0


def get(key: str, data_version: Optional[str] = None) -> Optional[Any]:
    """
    Retrieve cached value for key.
    If data_version is provided, entry is valid only if entry['data_version'] matches.
    If TTL is expired, returns None.
    """
    global _hits, _misses
    now = time.monotonic()
    with _lock:
        entry = _store.get(key)
        if entry is None:
            _misses += 1
            return None

        # Check TTL
        if entry.get("expires_at") is not None and now > entry["expires_at"]:
            del _store[key]
            _misses += 1
            return None

        # Check data version if given
        if data_version is not None and entry.get("data_version") != data_version:
            del _store[key]
            _misses += 1
            return None

        _hits += 1
        return entry["value"]


def set(key: str, value: Any, data_version: Optional[str] = None, ttl: Optional[int] = 300) -> None:
    """
    Store value in cache with optional data_version fingerprint and TTL (seconds).
    Default TTL is 5 minutes (300s).
    """
    now = time.monotonic()
    expires_at = (now + ttl) if ttl else None
    with _lock:
        _store[key] = {
            "value": value,
            "data_version": data_version,
            "expires_at": expires_at,
            "created_at": now,
        }


def invalidate(key: str) -> None:
    """Remove a specific key from cache."""
    with _lock:
        _store.pop(key, None)


def invalidate_all() -> None:
    """Clear entire cache."""
    with _lock:
        _store.clear()


def get_stats() -> Dict[str, Any]:
    """Return active key count and hit/miss counters for admin monitoring."""
    now = time.monotonic()
    with _lock:
        expired = [k for k, v in _store.items() if v.get("expires_at") is not None and now > v["expires_at"]]
        for k in expired:
            del _store[k]
        total = _hits + _misses
        hit_rate = round((_hits / total) * 100, 1) if total > 0 else 0.0
        return {
            "keys": len(_store),
            "hits": _hits,
            "misses": _misses,
            "hit_rate_pct": hit_rate,
        }
