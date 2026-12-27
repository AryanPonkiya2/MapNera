import ipaddress
import json
import re
import socket
from typing import Any, Optional
from urllib.parse import unquote, urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup

USER_AGENT = "BusinessFinderMVP/1.0 (+public-contact-discovery; polite-bot)"
REQUEST_TIMEOUT_S = 8
MAX_RESPONSE_BYTES = 1_000_000  # 1 MB cap per page
MAX_REDIRECTS = 4
MAX_EXTRA_PAGES = 2  # Homepage + up to 2 contact/about pages on the same domain

EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")

IGNORED_EMAIL_DOMAINS = {
    "example.com",
    "example.org",
    "sentry.io",
    "wixpress.com",
    "w3.org",
    "schema.org",
    "googleapis.com",
    "googleusercontent.com",
}
IGNORED_EMAIL_EXTS = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js")

SOCIAL_PLATFORMS = {
    "linkedin": ("linkedin.com",),
    "facebook": ("facebook.com", "fb.com"),
    "instagram": ("instagram.com",),
    "twitter": ("twitter.com", "x.com"),
    "youtube": ("youtube.com", "youtu.be"),
}
SOCIAL_SHARE_PATHS = (
    "/sharer",
    "/share",
    "/sharearticle",
    "/sharing",
    "/intent/",
    "/dialog/",
    "plugins/",
    "/tr",
    "/watch",
    "/embed",
    "/login",
    "/signup",
)


def normalize_http_url(url: Optional[str]) -> Optional[str]:
    """Validate and normalize a URL to http/https only."""
    if not url or not isinstance(url, str):
        return None
    cleaned = url.strip()
    if not cleaned:
        return None
    if not cleaned.startswith(("http://", "https://")):
        cleaned = "https://" + cleaned
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    return cleaned


def _is_public_ip(ip_str: str) -> bool:
    """Return True only if the IP address is globally routable (not private/loopback/reserved)."""
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return not (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def validate_safe_public_url(url: str) -> tuple[bool, Optional[str]]:
    """Block invalid schemes, localhost, and private/internal IPs to prevent SSRF."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        return False, "Unsupported URL scheme"
    hostname = parsed.hostname
    if not hostname:
        return False, "Missing hostname"

    lowered = hostname.lower()
    if lowered in ("localhost", "localhost.localdomain") or lowered.endswith(".local"):
        return False, "Local hostnames are blocked"

    # Direct IP literal check
    try:
        ipaddress.ip_address(lowered)
        if not _is_public_ip(lowered):
            return False, "Private or loopback IP addresses are blocked"
        return True, None
    except ValueError:
        pass

    # DNS resolution check
    try:
        addr_info = socket.getaddrinfo(hostname, None)
    except socket.gaierror:
        return False, "Could not resolve website hostname"

    resolved_ips = {item[4][0] for item in addr_info if item[4]}
    if not resolved_ips:
        return False, "No IP addresses resolved for hostname"
    for ip_str in resolved_ips:
        if not _is_public_ip(ip_str):
            return False, "Target resolves to a non-public IP address"

    return True, None


def _is_allowed_by_robots(url: str) -> bool:
    """Check robots.txt politely; fail open only if robots.txt is unreachable/missing."""
    parsed = urlparse(url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    safe, _ = validate_safe_public_url(robots_url)
    if not safe:
        return False
    try:
        resp = requests.get(
            robots_url,
            headers={"User-Agent": USER_AGENT},
            timeout=4,
            allow_redirects=False,
        )
        if resp.status_code >= 300:
            return True
        rp = RobotFileParser()
        rp.parse(resp.text.splitlines())
        return rp.can_fetch(USER_AGENT, url)
    except requests.RequestException:
        return True


def _safe_fetch_html(url: str) -> tuple[Optional[str], Optional[str], Optional[str]]:
    """
    Fetch an HTML page safely with manual redirect validation, timeout, and size cap.
    Returns (html_text, final_url, error_message).
    """
    current_url = url
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    }

    for _ in range(MAX_REDIRECTS + 1):
        safe, reason = validate_safe_public_url(current_url)
        if not safe:
            return None, None, reason

        if not _is_allowed_by_robots(current_url):
            return None, None, "Blocked by site robots.txt"

        try:
            resp = requests.get(
                current_url,
                headers=headers,
                timeout=REQUEST_TIMEOUT_S,
                allow_redirects=False,
                stream=True,
            )
        except requests.Timeout:
            return None, None, "Website request timed out"
        except requests.exceptions.SSLError:
            return None, None, "Website SSL certificate error"
        except requests.RequestException as exc:
            return None, None, f"Could not fetch website: {exc}"

        if resp.is_redirect or resp.status_code in (301, 302, 303, 307, 308):
            location = resp.headers.get("Location")
            resp.close()
            if not location:
                return None, None, "Redirect missing Location header"
            current_url = urljoin(current_url, location)
            continue

        if resp.status_code >= 400:
            code = resp.status_code
            resp.close()
            return None, None, f"Website returned HTTP {code}"

        content_type = (resp.headers.get("Content-Type") or "").lower()
        if "text/html" not in content_type and "application/xhtml" not in content_type:
            resp.close()
            return None, None, "Website did not return an HTML page"

        chunks = []
        total = 0
        for chunk in resp.iter_content(chunk_size=16384):
            if not chunk:
                continue
            total += len(chunk)
            if total > MAX_RESPONSE_BYTES:
                chunks.append(chunk[: MAX_RESPONSE_BYTES - (total - len(chunk))])
                break
            chunks.append(chunk)
        resp.close()

        raw_bytes = b"".join(chunks)
        encoding = None
        if "charset=" in content_type and resp.encoding:
            encoding = resp.encoding
        if not encoding:
            head_match = re.search(
                br"charset=['\"]?([a-zA-Z0-9_\-]+)", raw_bytes[:4096], re.IGNORECASE
            )
            encoding = (
                head_match.group(1).decode("ascii", errors="ignore")
                if head_match
                else "utf-8"
            )
        html = raw_bytes.decode(encoding or "utf-8", errors="replace")
        return html, current_url, None

    return None, None, "Too many redirects"


def _clean_email(email: str) -> str:
    return (
        email.replace("\u200e", "")
        .replace("\u200f", "")
        .replace("\u200b", "")
        .replace("\ufeff", "")
        .replace("\xa0", "")
        .lower()
        .strip(".,;:!?\"'()[]<> \t\r\n")
    )


def _is_valid_email(email: str) -> bool:
    cleaned = _clean_email(email)
    if not cleaned or len(cleaned) > 80 or "@" not in cleaned:
        return False
    if any(cleaned.endswith(ext) for ext in IGNORED_EMAIL_EXTS):
        return False
    domain = cleaned.split("@")[-1]
    return domain not in IGNORED_EMAIL_DOMAINS


def _same_domain(url_a: str, url_b: str) -> bool:
    host_a = urlparse(url_a).netloc.lower().removeprefix("www.")
    host_b = urlparse(url_b).netloc.lower().removeprefix("www.")
    return bool(host_a and host_a == host_b)


def _decode_cf_email(hex_str: str) -> Optional[str]:
    """Decode Cloudflare's hex-encoded email attribute (data-cfemail)."""
    try:
        key = int(hex_str[:2], 16)
        decoded = "".join(
            chr(int(hex_str[i : i + 2], 16) ^ key)
            for i in range(2, len(hex_str), 2)
        )
        return decoded.strip().lower()
    except (ValueError, IndexError):
        return None


def _extract_ld_json_contacts(soup: BeautifulSoup) -> tuple[list[str], list[str]]:
    """Extract email and telephone fields from Schema.org JSON-LD blocks."""
    emails: list[str] = []
    phones: list[str] = []

    def _walk(node: Any) -> None:
        if isinstance(node, dict):
            for k, v in node.items():
                lk = str(k).lower()
                if lk == "email" and isinstance(v, str):
                    cand = _clean_email(v.replace("mailto:", ""))
                    if _is_valid_email(cand) and cand not in emails:
                        emails.append(cand)
                elif lk == "telephone" and isinstance(v, str):
                    tel = v.strip()
                    if 7 <= len(re.sub(r"\D", "", tel)) <= 15 and tel not in phones:
                        phones.append(tel)
                else:
                    _walk(v)
        elif isinstance(node, list):
            for item in node:
                _walk(item)

    for script in soup.find_all("script", attrs={"type": re.compile("ld\\+json", re.I)}):
        raw = script.string or script.get_text()
        if not raw:
            continue
        try:
            _walk(json.loads(raw))
        except (ValueError, TypeError):
            continue
    return emails, phones


def _extract_from_html(
    html: str, page_url: str
) -> tuple[list[str], list[str], dict[str, dict[str, str]], list[str]]:
    """Parse HTML and return emails, phones, social links (with source_url), and contact subpages."""
    soup = BeautifulSoup(html, "html.parser")
    emails: list[str] = []
    phones: list[str] = []
    socials: dict[str, dict[str, str]] = {}
    contact_priority: list[str] = []
    about_fallback: list[str] = []

    # 1. Extract structured JSON-LD contacts before removing scripts
    ld_emails, ld_phones = _extract_ld_json_contacts(soup)
    for e in ld_emails:
        if e not in emails:
            emails.append(e)
    for p in ld_phones:
        if p not in phones:
            phones.append(p)

    # 2. Extract Cloudflare obfuscated email spans/links if present
    for cf_tag in soup.find_all(attrs={"data-cfemail": True}):
        decoded = _decode_cf_email(cf_tag.get("data-cfemail", ""))
        if decoded and _is_valid_email(decoded) and decoded not in emails:
            emails.append(decoded)

    # 3. Inspect links for mailto:, tel:, /cdn-cgi/l/email-protection, socials, and contact pages
    for anchor in soup.find_all("a", href=True):
        href = anchor["href"].strip()
        lower_href = href.lower()

        if "/cdn-cgi/l/email-protection#" in lower_href:
            hex_part = href.split("#", 1)[1].strip()
            decoded = _decode_cf_email(hex_part)
            if decoded and _is_valid_email(decoded) and decoded not in emails:
                emails.append(decoded)
            continue

        if lower_href.startswith("mailto:"):
            candidate = _clean_email(unquote(href[7:].split("?")[0]))
            if _is_valid_email(candidate) and candidate not in emails:
                emails.append(candidate)
            continue

        if lower_href.startswith("tel:"):
            raw_phone = unquote(href[4:].split("?")[0]).strip()
            digits = re.sub(r"\D", "", raw_phone)
            if 7 <= len(digits) <= 15 and raw_phone not in phones:
                phones.append(raw_phone)
            continue

        full_url = urljoin(page_url, href)
        parsed = urlparse(full_url)
        if parsed.scheme not in ("http", "https"):
            continue
        host = parsed.netloc.lower()

        matched_social = False
        for platform, domains in SOCIAL_PLATFORMS.items():
            if any(host == d or host.endswith("." + d) for d in domains):
                matched_social = True
                if any(skip in lower_href for skip in SOCIAL_SHARE_PATHS):
                    break
                if parsed.path and parsed.path != "/" and platform not in socials:
                    socials[platform] = {
                        "url": full_url.split("#")[0],
                        "source_url": page_url,
                    }
                break

        if not matched_social and _same_domain(full_url, page_url):
            path_lower = parsed.path.lower()
            clean_sub = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
            if clean_sub == page_url:
                continue
            if any(
                k in path_lower
                for k in ("contact", "reach", "support", "connect", "inquiry", "enquiry")
            ):
                if clean_sub not in contact_priority:
                    contact_priority.append(clean_sub)
            elif "about" in path_lower:
                if clean_sub not in about_fallback:
                    about_fallback.append(clean_sub)

    # 4. Strip script/style/noscript/svg before scanning visible text for plain emails
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()

    visible_text = soup.get_text(" ", strip=True)
    for match in EMAIL_RE.findall(visible_text):
        cleaned = _clean_email(match)
        if _is_valid_email(cleaned) and cleaned not in emails:
            emails.append(cleaned)

    ordered_subpages = (contact_priority + about_fallback)[:MAX_EXTRA_PAGES]
    return emails, phones, socials, ordered_subpages


def enrich_from_official_website(website: Optional[str]) -> dict[str, Any]:
    """
    Politely inspect the official website homepage and at most one contact/about page
    to extract publicly displayed emails, phone links, and social profile URLs.
    """
    normalized_url = normalize_http_url(website)
    if not normalized_url:
        return {
            "emails": [],
            "phones": [],
            "socials": {},
            "source_urls": [],
            "error": None,
        }

    html, final_url, err = _safe_fetch_html(normalized_url)
    if err or not html or not final_url:
        return {
            "emails": [],
            "phones": [],
            "socials": {},
            "source_urls": [],
            "error": err or "Unable to read website",
        }

    all_emails: list[str] = []
    all_phones: list[str] = []
    all_socials: dict[str, dict[str, str]] = {}
    visited_urls: list[str] = [final_url]

    emails, phones, socials, subpages = _extract_from_html(html, final_url)
    for e in emails:
        if e not in all_emails:
            all_emails.append(e)
    for p in phones:
        if p not in all_phones:
            all_phones.append(p)
    all_socials.update(socials)

    for subpage in subpages:
        if not _same_domain(subpage, final_url):
            continue
        sub_html, sub_final, _ = _safe_fetch_html(subpage)
        if not sub_html or not sub_final:
            continue
        visited_urls.append(sub_final)
        s_emails, s_phones, s_socials, _ = _extract_from_html(sub_html, sub_final)
        for e in s_emails:
            if e not in all_emails:
                all_emails.append(e)
        for p in s_phones:
            if p not in all_phones:
                all_phones.append(p)
        for platform, info in s_socials.items():
            all_socials.setdefault(platform, info)

    return {
        "emails": all_emails,
        "phones": all_phones,
        "socials": all_socials,
        "source_urls": visited_urls,
        "error": None,
    }
