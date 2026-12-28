import csv
import io
import os
import re
import secrets
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from typing import Any, Optional

import requests
from dotenv import load_dotenv
from flask import Flask, Response, jsonify, render_template, request, session
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from requests.adapters import HTTPAdapter
from werkzeug.middleware.proxy_fix import ProxyFix

from services import cache_service, db_conn, directory_service, geoapify_service, website_scraper

load_dotenv()

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)
app.secret_key = (os.getenv("FLASK_SECRET_KEY") or "").strip() or secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = (
    os.getenv("RENDER", "").lower() == "true"
    or os.getenv("SESSION_COOKIE_SECURE") == "1"
)

MOBILE_TOKEN_MAX_AGE_S = 60 * 60 * 24 * 30  # 30 days


@app.after_request
def _add_mobile_cors_headers(response: Response) -> Response:
    """Allow React Native / Expo clients to call API endpoints with Authorization headers."""
    origin = request.headers.get("Origin")
    if origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    else:
        response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return response

cache_service.init_cache()
directory_service.init_directory_db()

EMAIL_FORMAT_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

ALLOWED_TILE_STYLES = {
    "osm-bright",
    "klokantech-basic",
    "positron",
    "dark-matter",
    "toner",
}
_tile_session = requests.Session()
_tile_adapter = HTTPAdapter(pool_connections=24, pool_maxsize=24)
_tile_session.mount("https://", _tile_adapter)
_tile_session.mount("http://", _tile_adapter)


def _merge_business_details(
    place: dict[str, Any], scraped: dict[str, Any]
) -> dict[str, Any]:
    """
    Merge Geoapify Place Details with website-scraped contacts.
    Priority: provider details first, then official-website extracted fields.
    """
    provider_phone = place.get("phone")
    provider_email = place.get("email")
    provider_socials = place.get("provider_socials") or {}

    scraped_phones = scraped.get("phones") or []
    scraped_emails = scraped.get("emails") or []
    scraped_socials = scraped.get("socials") or {}

    final_phone = provider_phone or (scraped_phones[0] if scraped_phones else None)
    phone_source = (
        "Geoapify Place Details"
        if provider_phone
        else (scraped.get("source_urls", [None])[0] if scraped_phones else None)
    )

    final_email = provider_email or (scraped_emails[0] if scraped_emails else None)
    email_source = (
        "Geoapify Place Details"
        if provider_email
        else (scraped.get("source_urls", [None])[0] if scraped_emails else None)
    )

    merged_socials: dict[str, dict[str, str]] = {}
    for platform, url in provider_socials.items():
        merged_socials[platform] = {"url": url, "source_url": "Geoapify Place Details"}
    for platform, info in scraped_socials.items():
        merged_socials.setdefault(platform, info)

    return {
        "place_id": place["place_id"],
        "name": place["name"],
        "category": place["category"],
        "categories": place["categories"],
        "address": place["address"],
        "lat": place["lat"],
        "lon": place["lon"],
        "website": place.get("website"),
        "opening_hours": place.get("opening_hours"),
        "contact": {
            "phone": final_phone,
            "phone_source": phone_source,
            "extra_phones": [p for p in scraped_phones if p != final_phone],
            "email": final_email,
            "email_source": email_source,
            "extra_emails": [e for e in scraped_emails if e != final_email],
        },
        "socials": merged_socials,
        "enrichment": {
            "attempted": bool(place.get("website")),
            "source_urls": scraped.get("source_urls") or [],
            "note": scraped.get("error"),
        },
        "enriched": True,
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "cached": False,
    }


def _apply_contact_override(
    biz: dict[str, Any], override: Optional[dict[str, Any]]
) -> dict[str, Any]:
    """Overlay authoritative admin contact edits (additions, edits, or removals) onto a business."""
    if not override:
        return biz
    phone = override.get("phone")
    email = override.get("email")
    website = override.get("website")
    opening_hours = override.get("opening_hours")
    socials = override.get("socials") or {}

    return {
        **biz,
        "website": website,
        "phone": phone,
        "email": email,
        "opening_hours": opening_hours,
        "contact": {
            "phone": phone,
            "phone_source": "Admin Updated" if phone else None,
            "extra_phones": [],
            "email": email,
            "email_source": "Admin Updated" if email else None,
            "extra_emails": [],
        },
        "socials": socials,
        "enriched": True,
        "admin_edited": True,
    }


def _hydrate_with_cache(businesses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Attach any cached contact/social details and admin overrides onto search records."""
    ids = [
        b["place_id"]
        for b in businesses
        if b.get("place_id") and not b.get("verified_custom")
    ]
    cached_map = cache_service.get_cached_businesses_map(ids)
    overrides_map = directory_service.get_contact_overrides_map(ids)
    hydrated: list[dict[str, Any]] = []
    for biz in businesses:
        if biz.get("verified_custom"):
            hydrated.append(biz)
            continue
        cached = cached_map.get(biz["place_id"])
        if cached:
            merged_item = {
                **biz,
                "website": cached.get("website") or biz.get("website"),
                "phone": (cached.get("contact") or {}).get("phone") or biz.get("phone"),
                "email": (cached.get("contact") or {}).get("email") or biz.get("email"),
                "opening_hours": cached.get("opening_hours") or biz.get("opening_hours"),
                "contact": cached.get("contact"),
                "socials": cached.get("socials") or {},
                "enrichment": cached.get("enrichment"),
                "enriched": True,
                "cached": True,
            }
        else:
            merged_item = {
                **biz,
                "contact": {
                    "phone": biz.get("phone"),
                    "email": biz.get("email"),
                },
                "socials": biz.get("provider_socials") or {},
                "enriched": False,
            }
        override = overrides_map.get(biz["place_id"])
        hydrated.append(_apply_contact_override(merged_item, override))
    return hydrated


def _merge_custom_into_results(
    result: dict[str, Any], custom_items: list[dict[str, Any]]
) -> dict[str, Any]:
    """Prepend approved custom businesses (deduplicated) into a search response."""
    if not custom_items:
        return result
    existing = result.get("businesses") or []
    existing_ids = {b["place_id"] for b in existing if b.get("place_id")}
    to_add = [c for c in custom_items if c["place_id"] not in existing_ids]
    result["businesses"] = to_add + existing
    result["count"] = len(result["businesses"])
    return result


def _fetch_and_enrich_business(place_id: str, refresh: bool = False) -> dict[str, Any]:
    """Fetch Place Details + official website contacts (or verified custom business record)."""
    if place_id.startswith("custom_"):
        custom = directory_service.get_custom_business_by_place_id(place_id)
        if not custom:
            raise geoapify_service.GeoapifyNotFoundError(
                f"Custom business '{place_id}' was not found."
            )
        return custom

    merged: Optional[dict[str, Any]] = None
    if not refresh:
        cached = cache_service.get_cached_business(place_id)
        if cached:
            cached["enriched"] = True
            merged = cached

    if merged is None:
        place = geoapify_service.get_place_details(place_id)
        scraped = website_scraper.enrich_from_official_website(place.get("website"))
        merged = _merge_business_details(place, scraped)
        if not scraped.get("error"):
            cache_service.set_cached_business(place_id, merged)

    override = directory_service.get_contact_override(place_id)
    return _apply_contact_override(merged, override)


def _issue_auth_token(user_id: int) -> str:
    """Create a signed bearer token for native mobile clients (Expo SecureStore)."""
    serializer = URLSafeTimedSerializer(app.secret_key, salt="mapnera-mobile-auth")
    return serializer.dumps({"uid": int(user_id)})


def _verify_auth_token(token: str) -> Optional[int]:
    """Verify a bearer token and return user_id if valid and unexpired."""
    if not token:
        return None
    serializer = URLSafeTimedSerializer(app.secret_key, salt="mapnera-mobile-auth")
    try:
        data = serializer.loads(token, max_age=MOBILE_TOKEN_MAX_AGE_S)
        uid = data.get("uid")
        return int(uid) if uid is not None else None
    except (BadSignature, SignatureExpired, TypeError, ValueError):
        return None


def _get_current_user() -> Optional[dict[str, Any]]:
    auth_header = (request.headers.get("Authorization") or "").strip()
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        token_uid = _verify_auth_token(token)
        if token_uid is not None:
            return directory_service.get_user_by_id(token_uid)

    user_id = session.get("user_id")
    if not user_id:
        return None
    return directory_service.get_user_by_id(int(user_id))


def _require_auth() -> tuple[Optional[dict[str, Any]], Any]:
    user = _get_current_user()
    if not user:
        return None, (
            jsonify(
                {
                    "error": "Please sign in to submit a business location request."
                }
            ),
            401,
        )
    return user, None


def _require_admin() -> tuple[Optional[dict[str, Any]], Any]:
    user = _get_current_user()
    if not user:
        return None, (jsonify({"error": "Admin sign-in required."}), 401)
    if user.get("role") != "admin":
        return None, (jsonify({"error": "Admin access required."}), 403)
    return user, None


def _clean_optional_url(raw: Optional[str]) -> Optional[str]:
    if not raw or not isinstance(raw, str):
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    return website_scraper.normalize_http_url(cleaned)


def _extract_socials_from_payload(payload: dict[str, Any]) -> dict[str, str]:
    raw_socials = payload.get("socials") if isinstance(payload.get("socials"), dict) else {}
    cleaned: dict[str, str] = {}
    for plat in ("linkedin", "instagram", "facebook", "twitter", "youtube"):
        val = raw_socials.get(plat) or payload.get(plat)
        norm = _clean_optional_url(val)
        if norm:
            cleaned[plat] = norm
    return cleaned


@app.get("/")
def index():
    """Render the Business Finder & Contact Discovery web interface."""
    return render_template("index.html")


@app.get("/health")
def health():
    """Health check endpoint confirming Flask and database connectivity."""
    try:
        with db_conn.get_db() as db:
            db.execute("SELECT 1").fetchone()
    except Exception as exc:
        return jsonify({"status": "error", "detail": str(exc)}), 500
    return jsonify(
        {
            "status": "ok",
            "database": "postgres" if db_conn.is_postgres() else "sqlite",
        }
    )


KNOWN_COUNTRY_TOKENS = {
    "india",
    "usa",
    "u.s.a",
    "us",
    "united states",
    "uk",
    "u.k",
    "united kingdom",
    "england",
    "canada",
    "australia",
    "germany",
    "uae",
    "united arab emirates",
    "singapore",
    "france",
    "japan",
}


def _build_location_query(location: str, country: str) -> str:
    """Append selected country only when the location text does not already specify a country."""
    if not country:
        return location
    parts = [p.strip().lower() for p in location.split(",") if p.strip()]
    if country.lower() in location.lower():
        return location
    if parts and parts[-1] in KNOWN_COUNTRY_TOKENS:
        return location
    return f"{location}, {country}"


@app.get("/api/search")
def api_search():
    """
    Search businesses either around a geocoded location+radius OR inside a visible map rectangle.
    Supports limit, offset pagination, and deep=1 (2x2 grid scan for visible map area).
    """
    location = (request.args.get("location") or "").strip()
    country = (request.args.get("country") or "").strip()
    category = (request.args.get("category") or "all").strip().lower()
    keyword = (request.args.get("q") or "").strip() or None
    raw_radius = request.args.get("radius_m", "3000")
    raw_limit = request.args.get("limit", "100")
    raw_offset = request.args.get("offset", "0")
    deep_grid = request.args.get("deep") == "1"

    south_raw = request.args.get("south")
    west_raw = request.args.get("west")
    north_raw = request.args.get("north")
    east_raw = request.args.get("east")
    has_rect = all(v is not None and v != "" for v in (south_raw, west_raw, north_raw, east_raw))

    if category not in geoapify_service.SUPPORTED_CATEGORIES:
        return (
            jsonify(
                {
                    "error": f"Unsupported category '{category}'. Choose one of: {', '.join(geoapify_service.SUPPORTED_CATEGORIES)}."
                }
            ),
            400,
        )

    try:
        limit = int(raw_limit)
        offset = int(raw_offset)
    except ValueError:
        return jsonify({"error": "limit and offset must be integers."}), 400

    if has_rect:
        try:
            south = float(south_raw)
            west = float(west_raw)
            north = float(north_raw)
            east = float(east_raw)
        except ValueError:
            return jsonify({"error": "Map bounds must be valid numbers."}), 400

        try:
            result = geoapify_service.search_places_in_rect(
                south=south,
                west=west,
                north=north,
                east=east,
                category_key=category,
                limit=limit,
                offset=offset,
                deep_grid=deep_grid,
                keyword=keyword,
            )
            result["businesses"] = _hydrate_with_cache(result["businesses"])
            if offset == 0:
                custom_rect = directory_service.find_custom_businesses_in_rect(
                    south, west, north, east, category_key=category, keyword=keyword
                )
                _merge_custom_into_results(result, custom_rect)
            return jsonify(result)
        except geoapify_service.GeoapifyConfigError as exc:
            return jsonify({"error": str(exc)}), 500
        except geoapify_service.GeoapifyNotFoundError as exc:
            return jsonify({"error": str(exc)}), 400
        except geoapify_service.GeoapifyUpstreamError as exc:
            return jsonify({"error": str(exc)}), 502

    if not location:
        return (
            jsonify(
                {
                    "error": "Please enter a city or neighbourhood (for example: 'Satellite, Ahmedabad, India')."
                }
            ),
            400,
        )

    try:
        radius_m = int(raw_radius)
    except ValueError:
        return jsonify({"error": "radius_m must be an integer in metres."}), 400

    full_location = _build_location_query(location, country)

    try:
        result = geoapify_service.search_places(
            location_text=full_location,
            category_key=category,
            radius_m=radius_m,
            limit=limit,
            offset=offset,
            keyword=keyword,
        )
        result["businesses"] = _hydrate_with_cache(result["businesses"])
        if offset == 0 and result.get("query", {}).get("center"):
            c = result["query"]["center"]
            custom_circle = directory_service.find_custom_businesses_in_circle(
                c["lat"],
                c["lon"],
                int(result["query"]["radius_m"]),
                category_key=category,
                keyword=keyword,
            )
            _merge_custom_into_results(result, custom_circle)
        return jsonify(result)
    except geoapify_service.GeoapifyConfigError as exc:
        return jsonify({"error": str(exc)}), 500
    except geoapify_service.GeoapifyNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
    except geoapify_service.GeoapifyUpstreamError as exc:
        return jsonify({"error": str(exc)}), 502


@app.get("/api/business/<path:place_id>")
def api_business_details(place_id: str):
    """
    Return normalized place details from Geoapify Place Details API plus
    publicly displayed contact links from the business's official website.
    """
    if not place_id.strip():
        return jsonify({"error": "place_id is required."}), 400

    refresh = request.args.get("refresh") == "1"

    try:
        merged = _fetch_and_enrich_business(place_id, refresh=refresh)
        return jsonify(merged)
    except geoapify_service.GeoapifyConfigError as exc:
        return jsonify({"error": str(exc)}), 500
    except geoapify_service.GeoapifyNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
    except geoapify_service.GeoapifyUpstreamError as exc:
        return jsonify({"error": str(exc)}), 502


@app.post("/api/enrich-batch")
def api_enrich_batch():
    """Concurrently enrich up to 15 businesses at a time (Place Details + public website contacts)."""
    payload = request.get_json(silent=True) or {}
    place_ids = payload.get("place_ids")
    refresh = bool(payload.get("refresh", False))

    if not isinstance(place_ids, list) or not place_ids:
        return jsonify({"error": "place_ids must be a non-empty list."}), 400

    clean_ids = [str(pid).strip() for pid in place_ids if str(pid).strip()][:15]
    if not clean_ids:
        return jsonify({"error": "No valid place_ids provided."}), 400

    results: list[dict[str, Any]] = []
    errors: list[dict[str, str]] = []

    with ThreadPoolExecutor(max_workers=6) as executor:
        future_map = {
            executor.submit(_fetch_and_enrich_business, pid, refresh): pid
            for pid in clean_ids
        }
        for future in as_completed(future_map):
            pid = future_map[future]
            try:
                results.append(future.result())
            except geoapify_service.GeoapifyConfigError as exc:
                return jsonify({"error": str(exc)}), 500
            except (
                geoapify_service.GeoapifyNotFoundError,
                geoapify_service.GeoapifyUpstreamError,
            ) as exc:
                errors.append({"place_id": pid, "error": str(exc)})
            except Exception as exc:
                errors.append({"place_id": pid, "error": str(exc)[:140]})

    return jsonify({"count": len(results), "results": results, "errors": errors})


@app.post("/api/export-csv")
def api_export_csv():
    """Export provided businesses (hydrated with any cached details) to a downloadable CSV file."""
    payload = request.get_json(silent=True) or {}
    businesses = payload.get("businesses")
    if not isinstance(businesses, list) or not businesses:
        return jsonify({"error": "No businesses provided for CSV export."}), 400

    hydrated = _hydrate_with_cache(businesses)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Name",
            "Category",
            "Address",
            "Phone",
            "Email",
            "Website",
            "LinkedIn",
            "Instagram",
            "Facebook",
            "Twitter/X",
            "YouTube",
            "Opening Hours",
            "Latitude",
            "Longitude",
            "Enriched",
        ]
    )
    for b in hydrated:
        contact = b.get("contact") or {}
        socials = b.get("socials") or {}

        def _social_url(plat: str) -> str:
            val = socials.get(plat)
            if isinstance(val, dict):
                return val.get("url") or ""
            return val or ""

        writer.writerow(
            [
                b.get("name") or "",
                b.get("category") or "",
                b.get("address") or "",
                contact.get("phone") or b.get("phone") or "",
                contact.get("email") or b.get("email") or "",
                b.get("website") or "",
                _social_url("linkedin"),
                _social_url("instagram"),
                _social_url("facebook"),
                _social_url("twitter"),
                _social_url("youtube"),
                b.get("opening_hours") or "",
                b.get("lat") if b.get("lat") is not None else "",
                b.get("lon") if b.get("lon") is not None else "",
                "Yes" if b.get("enriched") else "No",
            ]
        )

    output.seek(0)
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=mapnera_businesses.csv"},
    )


@app.get("/api/find-business")
def api_find_business():
    """Search for any business by name/keyword strictly within the selected area."""
    query_text = (request.args.get("q") or "").strip()
    if not query_text:
        return jsonify({"error": "Please enter a business name to search."}), 400

    location = (request.args.get("location") or "").strip()
    country = (request.args.get("country") or "").strip()
    raw_radius = request.args.get("radius_m", "3000")

    try:
        radius_m = int(raw_radius)
    except ValueError:
        return jsonify({"error": "radius_m must be an integer in metres."}), 400

    lat_raw = request.args.get("lat")
    lon_raw = request.args.get("lon")
    lat = None
    lon = None
    if lat_raw not in (None, "") and lon_raw not in (None, ""):
        try:
            lat = float(lat_raw)
            lon = float(lon_raw)
        except ValueError:
            return jsonify({"error": "lat and lon must be valid numbers."}), 400

    south_raw = request.args.get("south")
    west_raw = request.args.get("west")
    north_raw = request.args.get("north")
    east_raw = request.args.get("east")
    south = west = north = east = None
    if all(v is not None and v != "" for v in (south_raw, west_raw, north_raw, east_raw)):
        try:
            south = float(south_raw)
            west = float(west_raw)
            north = float(north_raw)
            east = float(east_raw)
        except ValueError:
            return jsonify({"error": "Map bounds must be valid numbers."}), 400

    full_location = _build_location_query(location, country) if location else None

    try:
        result = geoapify_service.find_businesses_by_query(
            query_text=query_text,
            location_text=full_location,
            radius_m=radius_m,
            lat=lat,
            lon=lon,
            south=south,
            west=west,
            north=north,
            east=east,
            limit=30,
        )
        result["businesses"] = _hydrate_with_cache(result["businesses"])
        if south is not None and west is not None and north is not None and east is not None:
            custom_hits = directory_service.find_custom_businesses_in_rect(
                south, west, north, east, category_key="all", keyword=query_text
            )
            _merge_custom_into_results(result, custom_hits)
        elif result.get("query", {}).get("center"):
            c = result["query"]["center"]
            custom_hits = directory_service.find_custom_businesses_in_circle(
                c["lat"], c["lon"], radius_m, category_key="all", keyword=query_text
            )
            _merge_custom_into_results(result, custom_hits)
        return jsonify(result)
    except geoapify_service.GeoapifyConfigError as exc:
        return jsonify({"error": str(exc)}), 500
    except geoapify_service.GeoapifyNotFoundError as exc:
        return jsonify({"error": str(exc)}), 400
    except geoapify_service.GeoapifyUpstreamError as exc:
        return jsonify({"error": str(exc)}), 502


@app.get("/api/tiles/<style>/<int:z>/<int:x>/<int:y>.png")
def api_tile_proxy(style: str, z: int, x: int, y: int):
    """Proxy Geoapify global map tiles server-side so GEOAPIFY_API_KEY stays private."""
    if style not in ALLOWED_TILE_STYLES:
        return jsonify({"error": "Unsupported map style."}), 400
    if not (0 <= z <= 20) or x < 0 or y < 0:
        return jsonify({"error": "Invalid tile coordinates."}), 400

    try:
        api_key = geoapify_service.get_api_key()
    except geoapify_service.GeoapifyConfigError as exc:
        return jsonify({"error": str(exc)}), 500

    tile_url = f"https://maps.geoapify.com/v1/tile/{style}/{z}/{x}/{y}.png"
    try:
        resp = _tile_session.get(tile_url, params={"apiKey": api_key}, timeout=10)
    except requests.RequestException:
        return Response(status=502)

    if resp.status_code != 200:
        return Response(status=resp.status_code)

    return Response(
        resp.content,
        mimetype=resp.headers.get("Content-Type", "image/png"),
        headers={"Cache-Control": "public, max-age=86400"},
    )


@app.get("/api/auth/me")
def api_auth_me():
    user = _get_current_user()
    if not user:
        return jsonify({"authenticated": False, "user": None})
    return jsonify({"authenticated": True, "user": user})


@app.post("/api/auth/signup")
def api_auth_signup():
    payload = request.get_json(silent=True) or {}
    name = (payload.get("name") or "").strip()
    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""

    if len(name) < 2 or len(name) > 80:
        return jsonify({"error": "Name must be between 2 and 80 characters."}), 400
    if len(email) > 120 or not EMAIL_FORMAT_RE.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 6 or len(password) > 128:
        return jsonify({"error": "Password must be between 6 and 128 characters."}), 400

    try:
        user = directory_service.create_user(name, email, password)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 409

    session["user_id"] = user["id"]
    token = _issue_auth_token(user["id"])
    return jsonify({"authenticated": True, "user": user, "token": token}), 201


@app.post("/api/auth/login")
def api_auth_login():
    payload = request.get_json(silent=True) or {}
    email = (payload.get("email") or "").strip().lower()
    password = payload.get("password") or ""

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    user = directory_service.authenticate_user(email, password)
    if not user:
        return jsonify({"error": "Invalid email or password."}), 401

    session["user_id"] = user["id"]
    token = _issue_auth_token(user["id"])
    return jsonify({"authenticated": True, "user": user, "token": token})


@app.post("/api/auth/logout")
def api_auth_logout():
    session.pop("user_id", None)
    return jsonify({"authenticated": False, "user": None})


@app.get("/api/geocode-address")
def api_geocode_address():
    """Geocode a typed address into lat/lon for placing a new business pin."""
    q = (request.args.get("q") or "").strip()
    if not q:
        return jsonify({"error": "Please enter an address to locate."}), 400
    try:
        center = geoapify_service.geocode_location(q)
        return jsonify(center)
    except geoapify_service.GeoapifyConfigError as exc:
        return jsonify({"error": str(exc)}), 500
    except geoapify_service.GeoapifyNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
    except geoapify_service.GeoapifyUpstreamError as exc:
        return jsonify({"error": str(exc)}), 502


@app.post("/api/business-requests")
def api_create_business_request():
    """Submit a new business location request (compulsory sign-in required)."""
    user, err_resp = _require_auth()
    if err_resp:
        return err_resp

    payload = request.get_json(silent=True) or {}
    name = (payload.get("name") or "").strip()
    category_key = (payload.get("category_key") or "commercial").strip().lower()
    address = (payload.get("address") or "").strip()

    if len(name) < 2 or len(name) > 120:
        return jsonify({"error": "Business name must be between 2 and 120 characters."}), 400
    if category_key not in directory_service.CATEGORY_LABELS:
        return jsonify({"error": "Please choose a valid business category."}), 400
    if len(address) < 4 or len(address) > 250:
        return jsonify({"error": "Business address must be between 4 and 250 characters."}), 400

    if user.get("role") != "admin" and directory_service.count_user_pending_requests(user["id"]) >= 20:
        return jsonify({"error": "You have reached the maximum of 20 pending requests. Wait for admin review."}), 429

    try:
        lat = float(payload.get("lat"))
        lon = float(payload.get("lon"))
    except (TypeError, ValueError):
        return (
            jsonify(
                {
                    "error": "Valid latitude and longitude are required. Click 'Pick on Map' or 'Auto-Locate'."
                }
            ),
            400,
        )

    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return jsonify({"error": "Coordinates are out of valid range."}), 400

    email_val = (payload.get("email") or "").strip().lower() or None
    if email_val and not EMAIL_FORMAT_RE.match(email_val):
        return jsonify({"error": "Please enter a valid business email address."}), 400

    website_val = _clean_optional_url(payload.get("website"))
    socials = _extract_socials_from_payload(payload)

    created = directory_service.create_business_request(
        user["id"],
        {
            "name": name,
            "category_key": category_key,
            "address": address,
            "lat": lat,
            "lon": lon,
            "phone": (payload.get("phone") or "").strip() or None,
            "email": email_val,
            "website": website_val,
            "socials": socials,
            "opening_hours": (payload.get("opening_hours") or "").strip() or None,
            "notes": (payload.get("notes") or "").strip() or None,
        },
    )
    return jsonify({"request": created}), 201


@app.get("/api/my-requests")
def api_my_requests():
    user, err_resp = _require_auth()
    if err_resp:
        return err_resp
    items = directory_service.list_user_requests(user["id"])
    return jsonify({"requests": items})


@app.get("/admin")
def admin_page():
    """Render the MapNera Admin Dashboard."""
    return render_template("admin.html")


@app.get("/api/admin/requests")
def api_admin_requests():
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    status_filter = (request.args.get("status") or "").strip().lower() or None
    items = directory_service.list_all_requests(status_filter)
    stats = directory_service.get_request_stats()
    return jsonify({"requests": items, "stats": stats})


@app.post("/api/admin/requests/<int:req_id>/enrich")
def api_admin_enrich_request(req_id: int):
    """Run MapNera's website scraper on a pending request's website to help admin verify contacts."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    req = directory_service.get_request_by_id(req_id)
    if not req:
        return jsonify({"error": "Request not found."}), 404

    payload = request.get_json(silent=True) or {}
    website = _clean_optional_url(payload.get("website") or req.get("website"))
    if not website:
        return jsonify({"error": "No website URL available to inspect."}), 400

    scraped = website_scraper.enrich_from_official_website(website)
    return jsonify({"scraped": scraped, "website": website})


@app.post("/api/admin/requests/<int:req_id>/approve")
def api_admin_approve_request(req_id: int):
    admin_user, err_resp = _require_admin()
    if err_resp:
        return err_resp

    payload = request.get_json(silent=True) or {}
    overrides: dict[str, Any] = {}
    for field in ("name", "category_key", "address", "phone", "email", "opening_hours", "admin_note"):
        if field in payload:
            overrides[field] = payload[field]
    if "website" in payload:
        overrides["website"] = _clean_optional_url(payload.get("website"))
    if "lat" in payload and "lon" in payload:
        try:
            overrides["lat"] = float(payload["lat"])
            overrides["lon"] = float(payload["lon"])
        except (TypeError, ValueError):
            return jsonify({"error": "lat and lon must be valid numbers."}), 400
    if "socials" in payload or any(k in payload for k in ("linkedin", "instagram", "facebook")):
        overrides["socials"] = _extract_socials_from_payload(payload)

    updated = directory_service.approve_request(req_id, admin_user["id"], overrides)
    if not updated:
        return jsonify({"error": "Request not found."}), 404
    return jsonify({"request": updated, "stats": directory_service.get_request_stats()})


@app.post("/api/admin/requests/<int:req_id>/reject")
def api_admin_reject_request(req_id: int):
    admin_user, err_resp = _require_admin()
    if err_resp:
        return err_resp
    payload = request.get_json(silent=True) or {}
    updated = directory_service.reject_request(
        req_id, admin_user["id"], payload.get("admin_note")
    )
    if not updated:
        return jsonify({"error": "Request not found."}), 404
    return jsonify({"request": updated, "stats": directory_service.get_request_stats()})


@app.delete("/api/admin/requests/<int:req_id>")
def api_admin_delete_request(req_id: int):
    """Delete a request and remove any linked approved business from the live map."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    deleted = directory_service.delete_request_and_custom(req_id)
    if not deleted:
        return jsonify({"error": "Request not found."}), 404
    return jsonify({"deleted": True, "stats": directory_service.get_request_stats()})


@app.get("/api/admin/custom-businesses")
def api_admin_list_custom_businesses():
    """List all admin-published custom businesses currently shown on the map."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    items = directory_service.list_custom_businesses()
    return jsonify({"businesses": items, "stats": directory_service.get_request_stats()})


@app.post("/api/admin/custom-businesses")
def api_admin_create_custom_business():
    """Allow an admin to add and publish a business location directly for all users."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp

    payload = request.get_json(silent=True) or {}
    name = (payload.get("name") or "").strip()
    category_key = (payload.get("category_key") or "commercial").strip().lower()
    address = (payload.get("address") or "").strip()

    if len(name) < 2 or len(name) > 120:
        return jsonify({"error": "Business name must be between 2 and 120 characters."}), 400
    if category_key not in directory_service.CATEGORY_LABELS:
        return jsonify({"error": "Please choose a valid business category."}), 400
    if len(address) < 4 or len(address) > 250:
        return jsonify({"error": "Business address must be between 4 and 250 characters."}), 400

    try:
        lat = float(payload.get("lat"))
        lon = float(payload.get("lon"))
    except (TypeError, ValueError):
        return jsonify({"error": "Valid latitude and longitude are required."}), 400
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        return jsonify({"error": "Coordinates are out of valid range."}), 400

    email_val = (payload.get("email") or "").strip().lower() or None
    if email_val and not EMAIL_FORMAT_RE.match(email_val):
        return jsonify({"error": "Please enter a valid business email address."}), 400

    created = directory_service.create_custom_business_direct(
        {
            "name": name,
            "category_key": category_key,
            "address": address,
            "lat": lat,
            "lon": lon,
            "phone": (payload.get("phone") or "").strip() or None,
            "email": email_val,
            "website": _clean_optional_url(payload.get("website")),
            "socials": _extract_socials_from_payload(payload),
            "opening_hours": (payload.get("opening_hours") or "").strip() or None,
        }
    )
    return jsonify({"business": created, "stats": directory_service.get_request_stats()}), 201


@app.delete("/api/admin/custom-businesses/<place_id>")
def api_admin_delete_custom_business(place_id: str):
    """Remove an admin-added business directly from the live map."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    deleted = directory_service.delete_custom_business(place_id)
    if not deleted:
        return jsonify({"error": "Business not found on map."}), 404
    return jsonify({"deleted": True, "stats": directory_service.get_request_stats()})


@app.get("/api/admin/companies/search")
def api_admin_search_companies():
    """Search present companies across live map results, custom listings, overrides, and cache."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp

    q = (request.args.get("q") or "").strip()
    location = (request.args.get("location") or "").strip()

    if location:
        try:
            if q:
                result = geoapify_service.find_businesses_by_query(
                    query_text=q,
                    location_text=location,
                    radius_m=5000,
                    limit=30,
                )
            else:
                result = geoapify_service.search_places(
                    location_text=location,
                    category_key="all",
                    radius_m=3000,
                    limit=50,
                )
            result["businesses"] = _hydrate_with_cache(result["businesses"])
            center = result.get("query", {}).get("center")
            if center:
                custom_hits = directory_service.find_custom_businesses_in_circle(
                    center["lat"],
                    center["lon"],
                    5000 if q else 3000,
                    category_key="all",
                    keyword=q or None,
                )
                _merge_custom_into_results(result, custom_hits)
            return jsonify(
                {
                    "businesses": result["businesses"],
                    "stats": directory_service.get_request_stats(),
                }
            )
        except geoapify_service.GeoapifyConfigError as exc:
            return jsonify({"error": str(exc)}), 500
        except geoapify_service.GeoapifyNotFoundError as exc:
            return jsonify({"error": str(exc)}), 404
        except geoapify_service.GeoapifyUpstreamError as exc:
            return jsonify({"error": str(exc)}), 502

    # Local directory + overrides + cached lookup when no area text is provided
    kw = q.lower()
    seen: dict[str, dict[str, Any]] = {}

    for ov in directory_service.list_contact_overrides():
        hay = f"{ov.get('name', '')} {ov.get('address', '')}".lower()
        if kw and kw not in hay:
            continue
        seen[ov["place_id"]] = _apply_contact_override(
            {
                "place_id": ov["place_id"],
                "name": ov["name"],
                "category": ov.get("category") or "Business",
                "address": ov.get("address") or "",
                "lat": ov.get("lat"),
                "lon": ov.get("lon"),
            },
            ov,
        )

    for cb in directory_service.list_custom_businesses():
        hay = f"{cb.get('name', '')} {cb.get('address', '')} {cb.get('category', '')}".lower()
        if kw and kw not in hay:
            continue
        seen.setdefault(cb["place_id"], cb)

    for cached in cache_service.search_cached_businesses(q, limit=40):
        pid = cached.get("place_id")
        if pid and pid not in seen:
            ov = directory_service.get_contact_override(pid)
            seen[pid] = _apply_contact_override(cached, ov)

    return jsonify(
        {
            "businesses": list(seen.values()),
            "stats": directory_service.get_request_stats(),
        }
    )


@app.get("/api/admin/company-contacts")
def api_admin_list_company_contacts():
    """List all saved admin contact overrides alongside stats."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    return jsonify(
        {
            "overrides": directory_service.list_contact_overrides(),
            "stats": directory_service.get_request_stats(),
        }
    )


@app.get("/api/admin/company-contacts/<path:place_id>")
def api_admin_get_company_contacts(place_id: str):
    """Fetch current contact details and override state for any company."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp
    try:
        business = _fetch_and_enrich_business(place_id, refresh=False)
    except geoapify_service.GeoapifyConfigError as exc:
        return jsonify({"error": str(exc)}), 500
    except geoapify_service.GeoapifyNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
    except geoapify_service.GeoapifyUpstreamError as exc:
        return jsonify({"error": str(exc)}), 502

    is_custom = place_id.startswith("custom_")
    has_override = False if is_custom else bool(directory_service.get_contact_override(place_id))
    return jsonify(
        {
            "business": business,
            "is_custom": is_custom,
            "has_override": has_override,
        }
    )


@app.put("/api/admin/company-contacts/<path:place_id>")
def api_admin_update_company_contacts(place_id: str):
    """Add, edit, or remove contact details on any present company."""
    admin_user, err_resp = _require_admin()
    if err_resp:
        return err_resp

    payload = request.get_json(silent=True) or {}
    email_val = (payload.get("email") or "").strip().lower() or None
    if email_val and not EMAIL_FORMAT_RE.match(email_val):
        return jsonify({"error": "Please enter a valid email address."}), 400

    contact_data = {
        "name": (payload.get("name") or "").strip(),
        "category": (payload.get("category") or "").strip() or None,
        "address": (payload.get("address") or "").strip() or None,
        "lat": payload.get("lat"),
        "lon": payload.get("lon"),
        "phone": (payload.get("phone") or "").strip() or None,
        "email": email_val,
        "website": _clean_optional_url(payload.get("website")),
        "opening_hours": (payload.get("opening_hours") or "").strip() or None,
        "socials": _extract_socials_from_payload(payload),
    }

    if place_id.startswith("custom_"):
        updated = directory_service.update_custom_business_contacts(place_id, contact_data)
        if not updated:
            return jsonify({"error": "Published custom business not found."}), 404
        return jsonify(
            {
                "business": updated,
                "is_custom": True,
                "has_override": False,
                "stats": directory_service.get_request_stats(),
            }
        )

    override = directory_service.upsert_contact_override(
        place_id, admin_user["id"], contact_data
    )
    return jsonify(
        {
            "override": override,
            "is_custom": False,
            "has_override": True,
            "stats": directory_service.get_request_stats(),
        }
    )


@app.delete("/api/admin/company-contacts/<path:place_id>")
def api_admin_delete_company_contacts(place_id: str):
    """Revert an override (Geoapify company) or clear all contacts (custom company)."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp

    if place_id.startswith("custom_"):
        updated = directory_service.update_custom_business_contacts(
            place_id,
            {"phone": None, "email": None, "website": None, "opening_hours": None, "socials": {}},
        )
        if not updated:
            return jsonify({"error": "Published custom business not found."}), 404
        return jsonify(
            {
                "cleared": True,
                "business": updated,
                "stats": directory_service.get_request_stats(),
            }
        )

    deleted = directory_service.delete_contact_override(place_id)
    if not deleted:
        return jsonify({"error": "No admin contact override exists for this company."}), 404
    return jsonify({"reverted": True, "stats": directory_service.get_request_stats()})


@app.post("/api/admin/scrape-website")
def api_admin_scrape_website():
    """Scrape public contacts from any website URL while editing a company in Admin Panel."""
    _, err_resp = _require_admin()
    if err_resp:
        return err_resp

    payload = request.get_json(silent=True) or {}
    website = _clean_optional_url(payload.get("website"))
    if not website:
        return jsonify({"error": "Please enter a valid website URL to scan."}), 400

    scraped = website_scraper.enrich_from_official_website(website)
    return jsonify({"scraped": scraped, "website": website})


if __name__ == "__main__":
    debug_mode = os.getenv("FLASK_DEBUG", "0") == "1"
    host = (os.getenv("FLASK_HOST") or ("0.0.0.0" if debug_mode else "127.0.0.1")).strip()
    port = int(os.getenv("PORT") or "5000")
    app.run(host=host, port=port, debug=debug_mode)
