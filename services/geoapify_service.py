import math
import os
from typing import Any, Optional

import requests

GEOCODE_URL = "https://api.geoapify.com/v1/geocode/search"
PLACES_URL = "https://api.geoapify.com/v2/places"
PLACE_DETAILS_URL = "https://api.geoapify.com/v2/place-details"

REQUEST_TIMEOUT_S = 15
MAX_RADIUS_M = 10000
MIN_RADIUS_M = 500
MAX_LIMIT = 500
MAX_RECT_SPAN_DEG = 0.25

SUPPORTED_CATEGORIES: dict[str, str] = {
    "all": (
        "commercial,catering,healthcare,office,service,"
        "accommodation,education,entertainment,tourism,sport,"
        "building.commercial,production,leisure,activity"
    ),
    "commercial": "commercial,building.commercial",
    "catering": "catering",
    "healthcare": "healthcare",
    "office": "office",
    "service": "service",
    "accommodation": "accommodation",
    "education": "education",
    "entertainment": "entertainment,leisure",
    "tourism": "tourism",
}


class GeoapifyConfigError(Exception):
    """Raised when GEOAPIFY_API_KEY is missing or still set to the placeholder."""


class GeoapifyNotFoundError(Exception):
    """Raised when geocoding or place lookup returns no matching record."""


class GeoapifyUpstreamError(Exception):
    """Raised when Geoapify returns an error status or times out."""


def get_api_key() -> str:
    """Read and validate the Geoapify API key from environment variables."""
    api_key = (os.getenv("GEOAPIFY_API_KEY") or "").strip()
    if not api_key or api_key == "PASTE_YOUR_REAL_KEY_HERE":
        raise GeoapifyConfigError(
            "GEOAPIFY_API_KEY is not configured. Add your real Geoapify key in .env and restart Flask."
        )
    return api_key


IGNORED_CATEGORY_PREFIXES = (
    "building",
    "wheelchair",
    "internet_access",
    "access",
    "payment",
    "fee",
    "smoking",
    "vegetarian",
    "vegan",
    "organic",
    "drive_through",
)


def _clean_str(value: Any) -> Optional[str]:
    if isinstance(value, str):
        cleaned = value.strip()
        return cleaned if cleaned else None
    return None


def _normalize_website_url(url: Optional[str]) -> Optional[str]:
    cleaned = _clean_str(url)
    if not cleaned:
        return None
    if not cleaned.startswith(("http://", "https://")):
        cleaned = "https://" + cleaned
    return cleaned


def _pick_display_category(categories: list[str]) -> str:
    """Choose the most specific business category, skipping generic tag prefixes."""
    business_cats = [
        c
        for c in categories
        if isinstance(c, str)
        and not any(
            c == prefix or c.startswith(prefix + ".")
            for prefix in IGNORED_CATEGORY_PREFIXES
        )
    ]
    pool = business_cats or [c for c in categories if isinstance(c, str)]
    if not pool:
        return "business"
    # Prefer the most specific dotted subcategory (e.g. commercial.clothing.clothes)
    best = max(pool, key=lambda c: (c.count("."), len(c)))
    return best.replace(".", " › ").replace("_", " ").title()


def _extract_contact_fields(props: dict[str, Any]) -> dict[str, Optional[str]]:
    """Extract normalized website, phone, and email from Geoapify feature properties."""
    contact = props.get("contact") if isinstance(props.get("contact"), dict) else {}
    datasource_raw = (
        props.get("datasource", {}).get("raw", {})
        if isinstance(props.get("datasource"), dict)
        else {}
    )

    website = _normalize_website_url(
        _clean_str(props.get("website"))
        or _clean_str(datasource_raw.get("website"))
        or _clean_str(datasource_raw.get("contact:website"))
    )
    phone = (
        _clean_str(contact.get("phone"))
        or _clean_str(props.get("phone"))
        or _clean_str(datasource_raw.get("phone"))
        or _clean_str(datasource_raw.get("contact:phone"))
    )
    email = (
        _clean_str(contact.get("email"))
        or _clean_str(props.get("email"))
        or _clean_str(datasource_raw.get("email"))
        or _clean_str(datasource_raw.get("contact:email"))
    )
    return {"website": website, "phone": phone, "email": email}


def _extract_provider_socials(props: dict[str, Any]) -> dict[str, str]:
    """Extract any social links explicitly present in Geoapify raw tags."""
    datasource_raw = (
        props.get("datasource", {}).get("raw", {})
        if isinstance(props.get("datasource"), dict)
        else {}
    )
    socials: dict[str, str] = {}
    for platform, keys in (
        ("linkedin", ("contact:linkedin", "linkedin")),
        ("facebook", ("contact:facebook", "facebook")),
        ("instagram", ("contact:instagram", "instagram")),
    ):
        for key in keys:
            val = _clean_str(datasource_raw.get(key))
            if val:
                socials[platform] = val
                break
    return socials


def _normalize_place_feature(
    feature: dict[str, Any], fallback_place_id: Optional[str] = None
) -> Optional[dict[str, Any]]:
    """Normalize a Geoapify GeoJSON feature into a stable business dictionary."""
    props = feature.get("properties") or {}
    geom = feature.get("geometry") or {}
    coords = geom.get("coordinates") or []

    lat = props.get("lat")
    lon = props.get("lon")
    if (lat is None or lon is None) and len(coords) >= 2:
        lon, lat = coords[0], coords[1]

    try:
        lat_val = float(lat)
        lon_val = float(lon)
    except (TypeError, ValueError):
        return None

    place_id = _clean_str(props.get("place_id")) or _clean_str(fallback_place_id)
    if not place_id:
        return None

    categories = props.get("categories")
    if not isinstance(categories, list):
        categories = []

    name = (
        _clean_str(props.get("name"))
        or _clean_str(props.get("address_line1"))
        or "Unnamed business"
    )
    address = _clean_str(props.get("formatted")) or _clean_str(
        props.get("address_line2")
    )
    contacts = _extract_contact_fields(props)

    return {
        "place_id": place_id,
        "name": name,
        "category": _pick_display_category(categories),
        "categories": categories,
        "address": address,
        "lat": lat_val,
        "lon": lon_val,
        "website": contacts["website"],
        "phone": contacts["phone"],
        "email": contacts["email"],
        "opening_hours": _clean_str(props.get("opening_hours")),
        "provider_socials": _extract_provider_socials(props),
    }


def _call_geoapify(url: str, params: dict[str, Any]) -> dict[str, Any]:
    """Execute a GET request to Geoapify with clear error handling and timeout."""
    try:
        resp = requests.get(url, params=params, timeout=REQUEST_TIMEOUT_S)
    except requests.Timeout as exc:
        raise GeoapifyUpstreamError(
            "Geoapify request timed out. Please try again in a moment."
        ) from exc
    except requests.RequestException as exc:
        raise GeoapifyUpstreamError(
            f"Could not reach Geoapify service: {exc}"
        ) from exc

    if resp.status_code in (401, 403):
        raise GeoapifyConfigError(
            "Geoapify rejected the API key (401/403). Check GEOAPIFY_API_KEY and enabled APIs in your Geoapify dashboard."
        )
    if resp.status_code == 429:
        raise GeoapifyUpstreamError(
            "Geoapify rate limit or quota reached (429). Please wait or check your quota."
        )
    if resp.status_code >= 400:
        detail = ""
        try:
            detail = resp.json().get("message") or resp.text[:160]
        except ValueError:
            detail = resp.text[:160]
        if resp.status_code == 400 and "invalid place id" in detail.lower():
            raise GeoapifyNotFoundError("Invalid or unknown place_id.")
        raise GeoapifyUpstreamError(
            f"Geoapify returned HTTP {resp.status_code}: {detail}"
        )

    try:
        return resp.json()
    except ValueError as exc:
        raise GeoapifyUpstreamError("Geoapify returned invalid JSON.") from exc


def geocode_location(location_text: str) -> dict[str, Any]:
    """Convert an area/city text query into latitude and longitude using Geoapify Geocoding."""
    api_key = get_api_key()
    data = _call_geoapify(
        GEOCODE_URL,
        {
            "text": location_text,
            "format": "json",
            "limit": 1,
            "apiKey": api_key,
        },
    )
    results = data.get("results") or []
    if not results:
        raise GeoapifyNotFoundError(
            f"Could not find location '{location_text}'. Try a more specific city or neighbourhood."
        )

    first = results[0]
    try:
        lat = float(first["lat"])
        lon = float(first["lon"])
    except (KeyError, TypeError, ValueError) as exc:
        raise GeoapifyNotFoundError(
            f"Location '{location_text}' did not return valid coordinates."
        ) from exc

    return {
        "lat": lat,
        "lon": lon,
        "formatted": first.get("formatted") or location_text,
        "country": first.get("country"),
    }


def _fetch_places_with_filter(
    geoapify_categories: str,
    filter_expr: str,
    limit: int,
    offset: int = 0,
    keyword: Optional[str] = None,
) -> tuple[list[dict[str, Any]], int]:
    """Call Geoapify Places API once for a given spatial filter and return normalized items + raw feature count."""
    api_key = get_api_key()
    params: dict[str, Any] = {
        "categories": geoapify_categories,
        "conditions": "named",
        "filter": filter_expr,
        "limit": limit,
        "offset": max(0, int(offset)),
        "apiKey": api_key,
    }
    if keyword:
        params["name"] = keyword

    data = _call_geoapify(PLACES_URL, params)
    raw_features = data.get("features") or []
    items: list[dict[str, Any]] = []
    for feature in raw_features:
        normalized = _normalize_place_feature(feature)
        if normalized:
            items.append(normalized)
    return items, len(raw_features)


def _search_venues_by_keyword(
    keyword: str,
    center_lon: float,
    center_lat: float,
    location_text: Optional[str] = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """
    Query Geoapify Geocoding for specific named stores/venues (e.g., GeoNames venues)
    that may lack OpenStreetMap category tags in /v2/places.
    """
    api_key = get_api_key()
    text = f"{keyword}, {location_text}" if location_text else keyword
    data = _call_geoapify(
        GEOCODE_URL,
        {
            "text": text,
            "bias": f"proximity:{center_lon},{center_lat}",
            "limit": min(limit, 20),
            "apiKey": api_key,
        },
    )
    items: list[dict[str, Any]] = []
    kw_lower = keyword.lower()
    for feature in data.get("features") or []:
        props = feature.get("properties") or {}
        result_type = props.get("result_type")
        if result_type not in ("amenity", "building", "unknown", None):
            continue
        name = _clean_str(props.get("name")) or ""
        formatted = _clean_str(props.get("formatted")) or ""
        if kw_lower not in name.lower() and kw_lower not in formatted.lower():
            continue
        normalized = _normalize_place_feature(feature)
        if normalized:
            # Keep results reasonably near the searched area (~0.15 deg)
            if (
                abs(normalized["lat"] - center_lat) <= 0.15
                and abs(normalized["lon"] - center_lon) <= 0.15
            ):
                items.append(normalized)
    return items


def search_places(
    location_text: str,
    category_key: str = "commercial",
    radius_m: int = 3000,
    limit: int = 100,
    offset: int = 0,
    keyword: Optional[str] = None,
) -> dict[str, Any]:
    """Geocode an area and return normalized businesses within the requested radius."""
    capped_radius = max(MIN_RADIUS_M, min(int(radius_m), MAX_RADIUS_M))
    capped_limit = max(1, min(int(limit), MAX_LIMIT))
    capped_offset = max(0, int(offset))
    clean_keyword = _clean_str(keyword)
    geoapify_categories = SUPPORTED_CATEGORIES.get(
        category_key, SUPPORTED_CATEGORIES["all"]
    )

    center = geocode_location(location_text)

    # Geoapify circle filter strictly requires longitude first, then latitude, then radius in metres
    circle_filter = f"circle:{center['lon']},{center['lat']},{capped_radius}"
    raw_items, raw_count = _fetch_places_with_filter(
        geoapify_categories,
        circle_filter,
        capped_limit,
        capped_offset,
        keyword=clean_keyword,
    )

    businesses: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for item in raw_items:
        if item["place_id"] in seen_ids:
            continue
        seen_ids.add(item["place_id"])
        businesses.append(item)

    if clean_keyword and capped_offset == 0:
        for venue in _search_venues_by_keyword(
            clean_keyword,
            center["lon"],
            center["lat"],
            location_text=location_text,
        ):
            if venue["place_id"] not in seen_ids:
                seen_ids.add(venue["place_id"])
                businesses.append(venue)

    has_more = raw_count >= capped_limit
    return {
        "query": {
            "mode": "circle",
            "location": location_text,
            "category": category_key,
            "keyword": clean_keyword,
            "radius_m": capped_radius,
            "limit": capped_limit,
            "offset": capped_offset,
            "center": center,
        },
        "count": len(businesses),
        "has_more": has_more,
        "next_offset": capped_offset + raw_count if has_more else None,
        "businesses": businesses,
    }


def search_places_in_rect(
    south: float,
    west: float,
    north: float,
    east: float,
    category_key: str = "all",
    limit: int = 100,
    offset: int = 0,
    deep_grid: bool = False,
    keyword: Optional[str] = None,
) -> dict[str, Any]:
    """Search businesses inside a visible map bounding box (optionally split into a 2x2 grid)."""
    lat_span = abs(north - south)
    lng_span = abs(east - west)
    if lat_span > MAX_RECT_SPAN_DEG or lng_span > MAX_RECT_SPAN_DEG:
        raise GeoapifyNotFoundError(
            "Visible map area is too wide. Please zoom closer into a city district or neighbourhood before scanning."
        )

    capped_limit = max(1, min(int(limit), MAX_LIMIT))
    capped_offset = max(0, int(offset))
    clean_keyword = _clean_str(keyword)
    geoapify_categories = SUPPORTED_CATEGORIES.get(
        category_key, SUPPORTED_CATEGORIES["all"]
    )

    businesses: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    has_more = False
    raw_total = 0

    if deep_grid:
        mid_lat = (south + north) / 2.0
        mid_lng = (west + east) / 2.0
        sub_rects = [
            (west, south, mid_lng, mid_lat),
            (mid_lng, south, east, mid_lat),
            (west, mid_lat, mid_lng, north),
            (mid_lng, mid_lat, east, north),
        ]
        per_cell_limit = min(MAX_LIMIT, max(60, capped_limit))
        for w, s, e, n in sub_rects:
            cell_items, cell_raw = _fetch_places_with_filter(
                geoapify_categories,
                f"rect:{w},{s},{e},{n}",
                per_cell_limit,
                0,
                keyword=clean_keyword,
            )
            raw_total += cell_raw
            if cell_raw >= per_cell_limit:
                has_more = True
            for item in cell_items:
                if item["place_id"] not in seen_ids:
                    seen_ids.add(item["place_id"])
                    businesses.append(item)
    else:
        rect_filter = f"rect:{west},{south},{east},{north}"
        raw_items, raw_count = _fetch_places_with_filter(
            geoapify_categories,
            rect_filter,
            capped_limit,
            capped_offset,
            keyword=clean_keyword,
        )
        raw_total = raw_count
        has_more = raw_count >= capped_limit
        for item in raw_items:
            if item["place_id"] not in seen_ids:
                seen_ids.add(item["place_id"])
                businesses.append(item)

    if clean_keyword and capped_offset == 0:
        center_lat = (south + north) / 2.0
        center_lon = (west + east) / 2.0
        for venue in _search_venues_by_keyword(clean_keyword, center_lon, center_lat):
            if (
                south <= venue["lat"] <= north
                and west <= venue["lon"] <= east
                and venue["place_id"] not in seen_ids
            ):
                seen_ids.add(venue["place_id"])
                businesses.append(venue)

    return {
        "query": {
            "mode": "grid" if deep_grid else "rect",
            "category": category_key,
            "keyword": clean_keyword,
            "limit": capped_limit,
            "offset": capped_offset,
            "center": {
                "lat": (south + north) / 2.0,
                "lon": (west + east) / 2.0,
                "formatted": "Visible map area",
            },
        },
        "count": len(businesses),
        "has_more": False if deep_grid else has_more,
        "next_offset": (capped_offset + raw_total) if (not deep_grid and has_more) else None,
        "businesses": businesses,
    }


def get_place_details(place_id: str) -> dict[str, Any]:
    """Fetch detailed place metadata from Geoapify Place Details API by place_id."""
    api_key = get_api_key()
    data = _call_geoapify(
        PLACE_DETAILS_URL,
        {
            "id": place_id,
            "apiKey": api_key,
        },
    )
    features = data.get("features") or []
    if not features:
        raise GeoapifyNotFoundError(
            f"No place details found for place_id '{place_id}'."
        )

    normalized = _normalize_place_feature(features[0], fallback_place_id=place_id)
    if not normalized:
        raise GeoapifyNotFoundError(
            f"Place details for '{place_id}' did not contain valid coordinates."
        )
    return normalized


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return distance in metres between two WGS84 points."""
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def find_businesses_by_query(
    query_text: str,
    location_text: Optional[str] = None,
    radius_m: int = 3000,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    south: Optional[float] = None,
    west: Optional[float] = None,
    north: Optional[float] = None,
    east: Optional[float] = None,
    limit: int = 30,
) -> dict[str, Any]:
    """
    Search for any business by name/keyword strictly inside the selected area
    (either a bounding rectangle or a location+radius circle).
    """
    api_key = get_api_key()
    clean_query = _clean_str(query_text)
    if not clean_query:
        raise GeoapifyNotFoundError("Please enter a business name to search.")

    capped_limit = max(1, min(int(limit), 50))
    capped_radius = max(MIN_RADIUS_M, min(int(radius_m), MAX_RADIUS_M))
    has_rect = all(v is not None for v in (south, west, north, east))

    center_info: Optional[dict[str, Any]] = None
    if has_rect:
        filter_expr = f"rect:{west},{south},{east},{north}"
        center_lat = (south + north) / 2.0
        center_lon = (west + east) / 2.0
        area_label = "Visible map area"
    else:
        if location_text:
            center_info = geocode_location(location_text)
            center_lat = center_info["lat"]
            center_lon = center_info["lon"]
            area_label = center_info.get("formatted") or location_text
        elif lat is not None and lon is not None:
            center_lat = float(lat)
            center_lon = float(lon)
            area_label = "Selected map area"
        else:
            raise GeoapifyNotFoundError(
                "Please select or search a city/area first."
            )
        filter_expr = f"circle:{center_lon},{center_lat},{capped_radius}"

    def _inside_area(item: dict[str, Any]) -> bool:
        if has_rect:
            return (
                south <= item["lat"] <= north
                and west <= item["lon"] <= east
            )
        return _haversine_m(center_lat, center_lon, item["lat"], item["lon"]) <= (
            capped_radius + 250
        )

    businesses: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    kw_lower = clean_query.lower()

    # 1. Geoapify Places exact/name query inside the area
    try:
        nearby_items, _ = _fetch_places_with_filter(
            SUPPORTED_CATEGORIES["all"],
            filter_expr,
            capped_limit,
            0,
            keyword=clean_query,
        )
        for item in nearby_items:
            if _inside_area(item) and item["place_id"] not in seen_ids:
                seen_ids.add(item["place_id"])
                businesses.append(item)
    except GeoapifyUpstreamError:
        pass

    # 2. Geoapify Geocoding strictly constrained by the same spatial filter
    geo_params: dict[str, Any] = {
        "text": clean_query,
        "filter": filter_expr,
        "limit": capped_limit,
        "apiKey": api_key,
    }
    data = _call_geoapify(GEOCODE_URL, geo_params)
    for feature in data.get("features") or []:
        props = feature.get("properties") or {}
        result_type = props.get("result_type")
        if result_type in ("country", "state", "county", "city", "postcode", "street"):
            continue
        name = _clean_str(props.get("name"))
        if not name:
            continue
        normalized = _normalize_place_feature(feature)
        if (
            normalized
            and _inside_area(normalized)
            and normalized["place_id"] not in seen_ids
        ):
            seen_ids.add(normalized["place_id"])
            businesses.append(normalized)

    # 3. Partial-name fallback within the area if exact Places/Geocoding returned few matches
    if len(businesses) < 5:
        try:
            area_items, _ = _fetch_places_with_filter(
                SUPPORTED_CATEGORIES["all"],
                filter_expr,
                200,
                0,
                keyword=None,
            )
            for item in area_items:
                haystack = f"{item['name']} {item.get('category', '')}".lower()
                if (
                    kw_lower in haystack
                    and _inside_area(item)
                    and item["place_id"] not in seen_ids
                ):
                    seen_ids.add(item["place_id"])
                    businesses.append(item)
        except GeoapifyUpstreamError:
            pass

    businesses.sort(
        key=lambda b: (b["lat"] - center_lat) ** 2 + (b["lon"] - center_lon) ** 2
    )

    return {
        "query": {
            "mode": "business_search",
            "q": clean_query,
            "area": area_label,
            "center": center_info
            or {"lat": center_lat, "lon": center_lon, "formatted": area_label},
        },
        "count": len(businesses),
        "has_more": False,
        "next_offset": None,
        "businesses": businesses,
    }
