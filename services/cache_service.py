import json
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from services.db_conn import get_db

CACHE_TTL_HOURS = 24


def init_cache() -> None:
    """Create the business cache table if it does not already exist."""
    with get_db() as db:
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS business_cache (
                place_id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                fetched_at TEXT NOT NULL
            )
            """
        )


def get_cached_business(place_id: str) -> Optional[dict[str, Any]]:
    """Return cached business details if present and within CACHE_TTL_HOURS."""
    with get_db() as db:
        row = db.execute(
            "SELECT payload_json, fetched_at FROM business_cache WHERE place_id = ?",
            (place_id,),
        ).fetchone()
    if not row:
        return None

    try:
        fetched_at = datetime.fromisoformat(row["fetched_at"])
        if datetime.now(timezone.utc) - fetched_at > timedelta(hours=CACHE_TTL_HOURS):
            return None
        payload = json.loads(row["payload_json"])
        payload["cached"] = True
        return payload
    except (ValueError, json.JSONDecodeError):
        return None


def set_cached_business(place_id: str, payload: dict[str, Any]) -> None:
    """Store normalized business details in cache."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        db.execute(
            """
            INSERT INTO business_cache (place_id, payload_json, fetched_at)
            VALUES (?, ?, ?)
            ON CONFLICT(place_id) DO UPDATE SET
                payload_json = excluded.payload_json,
                fetched_at = excluded.fetched_at
            """,
            (place_id, json.dumps(payload), now_iso),
        )


def get_cached_businesses_map(place_ids: list[str]) -> dict[str, dict[str, Any]]:
    """Return a mapping of place_id -> cached payload for all non-expired entries."""
    if not place_ids:
        return {}
    placeholders = ",".join("?" for _ in place_ids)
    with get_db() as db:
        rows = db.execute(
            f"SELECT place_id, payload_json, fetched_at FROM business_cache WHERE place_id IN ({placeholders})",
            place_ids,
        ).fetchall()

    now = datetime.now(timezone.utc)
    result: dict[str, dict[str, Any]] = {}
    for row in rows:
        try:
            fetched_at = datetime.fromisoformat(row["fetched_at"])
            if now - fetched_at > timedelta(hours=CACHE_TTL_HOURS):
                continue
            payload = json.loads(row["payload_json"])
            payload["cached"] = True
            result[row["place_id"]] = payload
        except (ValueError, json.JSONDecodeError):
            continue
    return result


def search_cached_businesses(keyword: str = "", limit: int = 40) -> list[dict[str, Any]]:
    """Return cached businesses optionally filtered by name or address keyword."""
    kw = (keyword or "").strip().lower()
    with get_db() as db:
        rows = db.execute(
            "SELECT payload_json, fetched_at FROM business_cache ORDER BY fetched_at DESC LIMIT 250"
        ).fetchall()

    matches: list[dict[str, Any]] = []
    for row in rows:
        try:
            payload = json.loads(row["payload_json"])
        except (ValueError, json.JSONDecodeError):
            continue
        if kw:
            hay = f"{payload.get('name', '')} {payload.get('address', '')} {payload.get('category', '')}".lower()
            if kw not in hay:
                continue
        matches.append(payload)
        if len(matches) >= limit:
            break
    return matches
