import json
import math
import os
import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from werkzeug.security import check_password_hash, generate_password_hash

from services.db_conn import get_db, pk_col

CATEGORY_LABELS: dict[str, str] = {
    "commercial": "Commercial & Shops",
    "catering": "Restaurants & Cafes",
    "healthcare": "Healthcare & Clinics",
    "office": "Offices & Companies",
    "service": "Services & Finance",
    "accommodation": "Hotels & Stay",
    "education": "Education & Institutes",
    "entertainment": "Entertainment & Leisure",
    "tourism": "Tourism & Attractions",
}


def init_directory_db() -> None:
    """Create users, business_requests, and custom_businesses tables and seed default admin."""
    id_col = pk_col()
    with get_db() as db:
        db.execute(
            f"""
            CREATE TABLE IF NOT EXISTS users (
                id {id_col},
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                created_at TEXT NOT NULL
            )
            """
        )
        db.execute(
            f"""
            CREATE TABLE IF NOT EXISTS business_requests (
                id {id_col},
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                category_key TEXT NOT NULL,
                address TEXT NOT NULL,
                lat DOUBLE PRECISION NOT NULL,
                lon DOUBLE PRECISION NOT NULL,
                phone TEXT,
                email TEXT,
                website TEXT,
                socials_json TEXT NOT NULL DEFAULT '{{}}',
                opening_hours TEXT,
                notes TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                admin_note TEXT,
                created_at TEXT NOT NULL,
                reviewed_at TEXT,
                reviewed_by INTEGER,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        db.execute(
            f"""
            CREATE TABLE IF NOT EXISTS custom_businesses (
                id {id_col},
                place_id TEXT NOT NULL UNIQUE,
                request_id INTEGER,
                name TEXT NOT NULL,
                category_key TEXT NOT NULL,
                category_label TEXT NOT NULL,
                address TEXT NOT NULL,
                lat DOUBLE PRECISION NOT NULL,
                lon DOUBLE PRECISION NOT NULL,
                phone TEXT,
                email TEXT,
                website TEXT,
                socials_json TEXT NOT NULL DEFAULT '{{}}',
                opening_hours TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        db.execute(
            f"""
            CREATE TABLE IF NOT EXISTS business_contact_overrides (
                id {id_col},
                place_id TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                category TEXT,
                address TEXT,
                lat DOUBLE PRECISION,
                lon DOUBLE PRECISION,
                phone TEXT,
                email TEXT,
                website TEXT,
                socials_json TEXT NOT NULL DEFAULT '{{}}',
                opening_hours TEXT,
                updated_by INTEGER,
                updated_at TEXT NOT NULL
            )
            """
        )

    ensure_default_admin()


def ensure_default_admin() -> None:
    """Ensure the admin account exists and stays synced with ADMIN_EMAIL / ADMIN_PASSWORD."""
    admin_email = (os.getenv("ADMIN_EMAIL") or "admin@mapnera.local").strip().lower()
    admin_password = (os.getenv("ADMIN_PASSWORD") or "Admin@12345").strip()
    admin_name = (os.getenv("ADMIN_NAME") or "MapNera Admin").strip()
    now_iso = datetime.now(timezone.utc).isoformat()

    with get_db() as db:
        existing = db.execute(
            "SELECT id, role, password_hash FROM users WHERE email = ?", (admin_email,)
        ).fetchone()
        if not existing:
            db.execute(
                """
                INSERT INTO users (name, email, password_hash, role, created_at)
                VALUES (?, ?, ?, 'admin', ?)
                """,
                (admin_name, admin_email, generate_password_hash(admin_password), now_iso),
            )
        else:
            needs_role = existing["role"] != "admin"
            needs_pw = not check_password_hash(existing["password_hash"], admin_password)
            if needs_role or needs_pw:
                db.execute(
                    "UPDATE users SET role = 'admin', password_hash = ?, name = ? WHERE id = ?",
                    (generate_password_hash(admin_password), admin_name, existing["id"]),
                )


def create_user(name: str, email: str, password: str) -> dict[str, Any]:
    """Register a standard user account and return safe user metadata."""
    clean_email = email.strip().lower()
    clean_name = name.strip()
    now_iso = datetime.now(timezone.utc).isoformat()

    with get_db() as db:
        existing = db.execute(
            "SELECT id FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if existing:
            raise ValueError("An account with this email already exists. Please sign in.")

        user_id = db.insert_returning_id(
            """
            INSERT INTO users (name, email, password_hash, role, created_at)
            VALUES (?, ?, ?, 'user', ?)
            """,
            (clean_name, clean_email, generate_password_hash(password), now_iso),
        )
        row = db.execute(
            "SELECT id, name, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    return dict(row)


def authenticate_user(email: str, password: str) -> Optional[dict[str, Any]]:
    """Verify email and password; return safe user dict or None."""
    clean_email = email.strip().lower()
    with get_db() as db:
        row = db.execute(
            "SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = ?",
            (clean_email,),
        ).fetchone()
    if not row or not check_password_hash(row["password_hash"], password):
        return None
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "role": row["role"],
        "created_at": row["created_at"],
    }


def get_user_by_id(user_id: int) -> Optional[dict[str, Any]]:
    with get_db() as db:
        row = db.execute(
            "SELECT id, name, email, role, created_at FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    return dict(row) if row else None


def count_user_pending_requests(user_id: int) -> int:
    with get_db() as db:
        row = db.execute(
            "SELECT COUNT(*) AS cnt FROM business_requests WHERE user_id = ? AND status = 'pending'",
            (user_id,),
        ).fetchone()
    return int(row["cnt"]) if row else 0


def _row_to_request(row: dict[str, Any]) -> dict[str, Any]:
    socials = json.loads(row.get("socials_json") or "{}")
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "submitted_by_name": row.get("user_name"),
        "submitted_by_email": row.get("user_email"),
        "name": row["name"],
        "category_key": row["category_key"],
        "category_label": CATEGORY_LABELS.get(row["category_key"], row["category_key"].title()),
        "address": row["address"],
        "lat": float(row["lat"]),
        "lon": float(row["lon"]),
        "phone": row["phone"],
        "email": row["email"],
        "website": row["website"],
        "socials": socials,
        "opening_hours": row["opening_hours"],
        "notes": row["notes"],
        "status": row["status"],
        "admin_note": row["admin_note"],
        "created_at": row["created_at"],
        "reviewed_at": row["reviewed_at"],
    }


def create_business_request(user_id: int, data: dict[str, Any]) -> dict[str, Any]:
    """Store a new pending business location request submitted by a signed-in user."""
    now_iso = datetime.now(timezone.utc).isoformat()
    socials_json = json.dumps(data.get("socials") or {})
    with get_db() as db:
        req_id = db.insert_returning_id(
            """
            INSERT INTO business_requests (
                user_id, name, category_key, address, lat, lon,
                phone, email, website, socials_json, opening_hours, notes,
                status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
            """,
            (
                user_id,
                data["name"],
                data["category_key"],
                data["address"],
                float(data["lat"]),
                float(data["lon"]),
                data.get("phone"),
                data.get("email"),
                data.get("website"),
                socials_json,
                data.get("opening_hours"),
                data.get("notes"),
                now_iso,
            ),
        )
        row = db.execute(
            """
            SELECT r.*, u.name AS user_name, u.email AS user_email
            FROM business_requests r
            JOIN users u ON u.id = r.user_id
            WHERE r.id = ?
            """,
            (req_id,),
        ).fetchone()
    return _row_to_request(row)


def list_user_requests(user_id: int) -> list[dict[str, Any]]:
    with get_db() as db:
        rows = db.execute(
            """
            SELECT r.*, u.name AS user_name, u.email AS user_email
            FROM business_requests r
            JOIN users u ON u.id = r.user_id
            WHERE r.user_id = ?
            ORDER BY r.id DESC
            """,
            (user_id,),
        ).fetchall()
    return [_row_to_request(r) for r in rows]


def list_all_requests(status_filter: Optional[str] = None) -> list[dict[str, Any]]:
    with get_db() as db:
        if status_filter and status_filter in ("pending", "approved", "rejected"):
            rows = db.execute(
                """
                SELECT r.*, u.name AS user_name, u.email AS user_email
                FROM business_requests r
                JOIN users u ON u.id = r.user_id
                WHERE r.status = ?
                ORDER BY r.id DESC
                """,
                (status_filter,),
            ).fetchall()
        else:
            rows = db.execute(
                """
                SELECT r.*, u.name AS user_name, u.email AS user_email
                FROM business_requests r
                JOIN users u ON u.id = r.user_id
                ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, r.id DESC
                """
            ).fetchall()
    return [_row_to_request(r) for r in rows]


def get_request_stats() -> dict[str, int]:
    with get_db() as db:
        counts = {
            "pending": 0,
            "approved": 0,
            "rejected": 0,
            "published": 0,
            "edited_companies": 0,
        }
        for row in db.execute(
            "SELECT status, COUNT(*) AS cnt FROM business_requests GROUP BY status"
        ).fetchall():
            counts[row["status"]] = int(row["cnt"])
        pub = db.execute("SELECT COUNT(*) AS cnt FROM custom_businesses").fetchone()
        counts["published"] = int(pub["cnt"]) if pub else 0
        ov = db.execute("SELECT COUNT(*) AS cnt FROM business_contact_overrides").fetchone()
        counts["edited_companies"] = int(ov["cnt"]) if ov else 0
    return counts


def get_request_by_id(req_id: int) -> Optional[dict[str, Any]]:
    with get_db() as db:
        row = db.execute(
            """
            SELECT r.*, u.name AS user_name, u.email AS user_email
            FROM business_requests r
            JOIN users u ON u.id = r.user_id
            WHERE r.id = ?
            """,
            (req_id,),
        ).fetchone()
    return _row_to_request(row) if row else None


def approve_request(
    req_id: int, admin_user_id: int, overrides: Optional[dict[str, Any]] = None
) -> Optional[dict[str, Any]]:
    """Approve a request (with optional admin field edits) and publish to custom_businesses."""
    req = get_request_by_id(req_id)
    if not req:
        return None

    ov = overrides or {}
    name = (ov.get("name") or req["name"]).strip()
    category_key = (ov.get("category_key") or req["category_key"]).strip()
    category_label = CATEGORY_LABELS.get(category_key, category_key.title())
    address = (ov.get("address") or req["address"]).strip()
    lat = float(ov.get("lat") if ov.get("lat") is not None else req["lat"])
    lon = float(ov.get("lon") if ov.get("lon") is not None else req["lon"])
    phone = (ov.get("phone") if "phone" in ov else req["phone"]) or None
    email = (ov.get("email") if "email" in ov else req["email"]) or None
    website = (ov.get("website") if "website" in ov else req["website"]) or None
    opening_hours = (
        ov.get("opening_hours") if "opening_hours" in ov else req["opening_hours"]
    ) or None
    socials = ov.get("socials") if isinstance(ov.get("socials"), dict) else req["socials"]
    admin_note = (ov.get("admin_note") or "").strip() or None

    now_iso = datetime.now(timezone.utc).isoformat()
    place_id = f"custom_{req_id}"

    with get_db() as db:
        db.execute(
            """
            UPDATE business_requests
            SET name = ?, category_key = ?, address = ?, lat = ?, lon = ?,
                phone = ?, email = ?, website = ?, socials_json = ?,
                opening_hours = ?, status = 'approved', admin_note = ?,
                reviewed_at = ?, reviewed_by = ?
            WHERE id = ?
            """,
            (
                name,
                category_key,
                address,
                lat,
                lon,
                phone,
                email,
                website,
                json.dumps(socials or {}),
                opening_hours,
                admin_note,
                now_iso,
                admin_user_id,
                req_id,
            ),
        )
        db.execute(
            """
            INSERT INTO custom_businesses (
                place_id, request_id, name, category_key, category_label,
                address, lat, lon, phone, email, website, socials_json,
                opening_hours, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(place_id) DO UPDATE SET
                name = excluded.name,
                category_key = excluded.category_key,
                category_label = excluded.category_label,
                address = excluded.address,
                lat = excluded.lat,
                lon = excluded.lon,
                phone = excluded.phone,
                email = excluded.email,
                website = excluded.website,
                socials_json = excluded.socials_json,
                opening_hours = excluded.opening_hours
            """,
            (
                place_id,
                req_id,
                name,
                category_key,
                category_label,
                address,
                lat,
                lon,
                phone,
                email,
                website,
                json.dumps(socials or {}),
                opening_hours,
                now_iso,
            ),
        )

    return get_request_by_id(req_id)


def reject_request(
    req_id: int, admin_user_id: int, admin_note: Optional[str] = None
) -> Optional[dict[str, Any]]:
    req = get_request_by_id(req_id)
    if not req:
        return None
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        db.execute(
            """
            UPDATE business_requests
            SET status = 'rejected', admin_note = ?, reviewed_at = ?, reviewed_by = ?
            WHERE id = ?
            """,
            ((admin_note or "").strip() or None, now_iso, admin_user_id, req_id),
        )
        db.execute("DELETE FROM custom_businesses WHERE request_id = ?", (req_id,))
    return get_request_by_id(req_id)


def delete_request_and_custom(req_id: int) -> bool:
    """Delete a business request and remove its published custom listing from the map."""
    with get_db() as db:
        existing = db.execute(
            "SELECT id FROM business_requests WHERE id = ?", (req_id,)
        ).fetchone()
        if not existing:
            return False
        db.execute("DELETE FROM custom_businesses WHERE request_id = ?", (req_id,))
        db.execute("DELETE FROM business_requests WHERE id = ?", (req_id,))
    return True


def create_custom_business_direct(data: dict[str, Any]) -> dict[str, Any]:
    """Allow an admin to publish a new business location directly onto the map."""
    now_iso = datetime.now(timezone.utc).isoformat()
    category_key = data["category_key"]
    category_label = CATEGORY_LABELS.get(category_key, category_key.title())
    place_id = f"custom_admin_{secrets.token_hex(6)}"

    with get_db() as db:
        db.execute(
            """
            INSERT INTO custom_businesses (
                place_id, request_id, name, category_key, category_label,
                address, lat, lon, phone, email, website, socials_json,
                opening_hours, created_at
            ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                place_id,
                data["name"],
                category_key,
                category_label,
                data["address"],
                float(data["lat"]),
                float(data["lon"]),
                data.get("phone"),
                data.get("email"),
                data.get("website"),
                json.dumps(data.get("socials") or {}),
                data.get("opening_hours"),
                now_iso,
            ),
        )
        row = db.execute(
            "SELECT * FROM custom_businesses WHERE place_id = ?", (place_id,)
        ).fetchone()
    return _custom_row_to_business(row)


def list_custom_businesses() -> list[dict[str, Any]]:
    """Return all admin-approved businesses currently published on the map."""
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM custom_businesses ORDER BY id DESC"
        ).fetchall()
    return [_custom_row_to_business(r) for r in rows]


def delete_custom_business(place_id: str) -> bool:
    """Remove an admin-added business from the live map."""
    now_iso = datetime.now(timezone.utc).isoformat()
    with get_db() as db:
        row = db.execute(
            "SELECT request_id FROM custom_businesses WHERE place_id = ?", (place_id,)
        ).fetchone()
        if not row:
            return False
        req_id = row["request_id"]
        db.execute("DELETE FROM custom_businesses WHERE place_id = ?", (place_id,))
        if req_id is not None:
            db.execute(
                """
                UPDATE business_requests
                SET status = 'rejected',
                    admin_note = COALESCE(admin_note, 'Removed from map by admin'),
                    reviewed_at = ?
                WHERE id = ?
                """,
                (now_iso, req_id),
            )
    return True


def _format_socials_dict(raw_socials: Any, source_label: str) -> dict[str, dict[str, str]]:
    """Normalize stored social links dictionary with a source label."""
    if not isinstance(raw_socials, dict):
        return {}
    formatted: dict[str, dict[str, str]] = {}
    for plat, val in raw_socials.items():
        if isinstance(val, dict) and val.get("url"):
            formatted[plat] = {
                "url": val["url"],
                "source_url": val.get("source_url") or source_label,
            }
        elif isinstance(val, str) and val.strip():
            formatted[plat] = {
                "url": val.strip(),
                "source_url": source_label,
            }
    return formatted


def _custom_row_to_business(row: dict[str, Any]) -> dict[str, Any]:
    raw_socials = json.loads(row.get("socials_json") or "{}")
    formatted_socials = _format_socials_dict(raw_socials, "Admin Verified Submission")

    return {
        "place_id": row["place_id"],
        "name": row["name"],
        "category": row["category_label"],
        "categories": [row["category_key"]],
        "address": row["address"],
        "lat": float(row["lat"]),
        "lng": float(row["lon"]),
        "lon": float(row["lon"]),
        "website": row["website"],
        "phone": row["phone"],
        "email": row["email"],
        "opening_hours": row["opening_hours"],
        "contact": {
            "phone": row["phone"],
            "phone_source": "Admin Verified Submission" if row["phone"] else None,
            "extra_phones": [],
            "email": row["email"],
            "email_source": "Admin Verified Submission" if row["email"] else None,
            "extra_emails": [],
        },
        "socials": formatted_socials,
        "enrichment": {
            "attempted": True,
            "source_urls": [],
            "note": "Verified listing published by MapNera Admin.",
        },
        "enriched": True,
        "verified_custom": True,
        "cached": False,
    }


def _override_row_to_dict(row: dict[str, Any]) -> dict[str, Any]:
    """Convert a business_contact_overrides row into a normalized dictionary."""
    raw_socials = json.loads(row.get("socials_json") or "{}")
    return {
        "place_id": row["place_id"],
        "name": row["name"],
        "category": row.get("category") or "Business",
        "address": row.get("address") or "",
        "lat": float(row["lat"]) if row.get("lat") is not None else None,
        "lon": float(row["lon"]) if row.get("lon") is not None else None,
        "phone": row["phone"],
        "email": row["email"],
        "website": row["website"],
        "socials": _format_socials_dict(raw_socials, "Admin Updated"),
        "opening_hours": row["opening_hours"],
        "updated_at": row["updated_at"],
        "admin_edited": True,
    }


def update_custom_business_contacts(place_id: str, data: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Update or clear contact details on an existing custom_businesses entry."""
    socials_json = json.dumps(data.get("socials") or {})
    with get_db() as db:
        row = db.execute(
            "SELECT id, request_id FROM custom_businesses WHERE place_id = ?",
            (place_id,),
        ).fetchone()
        if not row:
            return None
        db.execute(
            """
            UPDATE custom_businesses
            SET phone = ?, email = ?, website = ?, socials_json = ?, opening_hours = ?
            WHERE place_id = ?
            """,
            (
                data.get("phone"),
                data.get("email"),
                data.get("website"),
                socials_json,
                data.get("opening_hours"),
                place_id,
            ),
        )
        if row["request_id"] is not None:
            db.execute(
                """
                UPDATE business_requests
                SET phone = ?, email = ?, website = ?, socials_json = ?, opening_hours = ?
                WHERE id = ?
                """,
                (
                    data.get("phone"),
                    data.get("email"),
                    data.get("website"),
                    socials_json,
                    data.get("opening_hours"),
                    row["request_id"],
                ),
            )
        updated_row = db.execute(
            "SELECT * FROM custom_businesses WHERE place_id = ?", (place_id,)
        ).fetchone()
    return _custom_row_to_business(updated_row) if updated_row else None


def upsert_contact_override(
    place_id: str, admin_user_id: int, data: dict[str, Any]
) -> dict[str, Any]:
    """Create or update an authoritative admin contact override for any company."""
    now_iso = datetime.now(timezone.utc).isoformat()
    socials_json = json.dumps(data.get("socials") or {})
    lat_val = float(data["lat"]) if data.get("lat") is not None else None
    lon_val = float(data["lon"]) if data.get("lon") is not None else None

    with get_db() as db:
        db.execute(
            """
            INSERT INTO business_contact_overrides (
                place_id, name, category, address, lat, lon,
                phone, email, website, socials_json, opening_hours,
                updated_by, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(place_id) DO UPDATE SET
                name = COALESCE(NULLIF(excluded.name, ''), business_contact_overrides.name),
                category = COALESCE(excluded.category, business_contact_overrides.category),
                address = COALESCE(excluded.address, business_contact_overrides.address),
                lat = COALESCE(excluded.lat, business_contact_overrides.lat),
                lon = COALESCE(excluded.lon, business_contact_overrides.lon),
                phone = excluded.phone,
                email = excluded.email,
                website = excluded.website,
                socials_json = excluded.socials_json,
                opening_hours = excluded.opening_hours,
                updated_by = excluded.updated_by,
                updated_at = excluded.updated_at
            """,
            (
                place_id,
                (data.get("name") or "Business").strip(),
                data.get("category"),
                data.get("address"),
                lat_val,
                lon_val,
                data.get("phone"),
                data.get("email"),
                data.get("website"),
                socials_json,
                data.get("opening_hours"),
                admin_user_id,
                now_iso,
            ),
        )
        row = db.execute(
            "SELECT * FROM business_contact_overrides WHERE place_id = ?",
            (place_id,),
        ).fetchone()
    return _override_row_to_dict(row)


def get_contact_override(place_id: str) -> Optional[dict[str, Any]]:
    """Return an admin contact override for place_id, if present."""
    with get_db() as db:
        row = db.execute(
            "SELECT * FROM business_contact_overrides WHERE place_id = ?",
            (place_id,),
        ).fetchone()
    return _override_row_to_dict(row) if row else None


def get_contact_overrides_map(place_ids: list[str]) -> dict[str, dict[str, Any]]:
    """Batch-fetch admin contact overrides keyed by place_id."""
    clean_ids = [pid for pid in place_ids if pid]
    if not clean_ids:
        return {}
    placeholders = ",".join("?" for _ in clean_ids)
    with get_db() as db:
        rows = db.execute(
            f"SELECT * FROM business_contact_overrides WHERE place_id IN ({placeholders})",
            clean_ids,
        ).fetchall()
    return {row["place_id"]: _override_row_to_dict(row) for row in rows}


def list_contact_overrides() -> list[dict[str, Any]]:
    """Return all admin-edited company contact overrides newest first."""
    with get_db() as db:
        rows = db.execute(
            "SELECT * FROM business_contact_overrides ORDER BY updated_at DESC"
        ).fetchall()
    return [_override_row_to_dict(r) for r in rows]


def delete_contact_override(place_id: str) -> bool:
    """Delete an admin contact override so original provider contacts apply again."""
    with get_db() as db:
        existing = db.execute(
            "SELECT id FROM business_contact_overrides WHERE place_id = ?",
            (place_id,),
        ).fetchone()
        if not existing:
            return False
        db.execute(
            "DELETE FROM business_contact_overrides WHERE place_id = ?", (place_id,)
        )
    return True


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def get_custom_business_by_place_id(place_id: str) -> Optional[dict[str, Any]]:
    with get_db() as db:
        row = db.execute(
            "SELECT * FROM custom_businesses WHERE place_id = ?", (place_id,)
        ).fetchone()
    return _custom_row_to_business(row) if row else None


def find_custom_businesses_in_circle(
    center_lat: float,
    center_lon: float,
    radius_m: int,
    category_key: str = "all",
    keyword: Optional[str] = None,
) -> list[dict[str, Any]]:
    with get_db() as db:
        if category_key and category_key != "all":
            rows = db.execute(
                "SELECT * FROM custom_businesses WHERE category_key = ?",
                (category_key,),
            ).fetchall()
        else:
            rows = db.execute("SELECT * FROM custom_businesses").fetchall()

    kw = (keyword or "").strip().lower()
    matched: list[dict[str, Any]] = []
    for row in rows:
        if _haversine_m(center_lat, center_lon, float(row["lat"]), float(row["lon"])) > radius_m:
            continue
        if kw:
            hay = f"{row['name']} {row['category_label']} {row['address']}".lower()
            if kw not in hay:
                continue
        matched.append(_custom_row_to_business(row))
    return matched


def find_custom_businesses_in_rect(
    south: float,
    west: float,
    north: float,
    east: float,
    category_key: str = "all",
    keyword: Optional[str] = None,
) -> list[dict[str, Any]]:
    with get_db() as db:
        if category_key and category_key != "all":
            rows = db.execute(
                """
                SELECT * FROM custom_businesses
                WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?
                  AND category_key = ?
                """,
                (south, north, west, east, category_key),
            ).fetchall()
        else:
            rows = db.execute(
                """
                SELECT * FROM custom_businesses
                WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?
                """,
                (south, north, west, east),
            ).fetchall()

    kw = (keyword or "").strip().lower()
    matched: list[dict[str, Any]] = []
    for row in rows:
        if kw:
            hay = f"{row['name']} {row['category_label']} {row['address']}".lower()
            if kw not in hay:
                continue
        matched.append(_custom_row_to_business(row))
    return matched
