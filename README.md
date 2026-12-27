# MapNera — Business Finder & Contact Discovery (MVP)

A location-based business search and public contact discovery web application built with **Python (Flask)**, **Geoapify APIs**, **BeautifulSoup**, **Bootstrap 5**, and **Leaflet.js**.

## Project Structure

- `app.py` — Flask entry point exposing `/`, `/health`, `/api/search`, and `/api/business/<place_id>`.
- `services/geoapify_service.py` — Calls Geoapify Geocoding, Places, and Place Details APIs and normalizes JSON records.
- `services/website_scraper.py` — Politely inspects public pages (homepage + at most one contact/about page on the same domain) using `requests` and `BeautifulSoup` with SSRF protection, timeouts, size caps, and `robots.txt` checks.
- `services/cache_service.py` — Optional SQLite cache (`instance/businesses.db`) to speed up repeated business selections.
- `templates/index.html` — Responsive search form, results list, Leaflet map container, and details panel.
- `static/js/app.js` — Connects the search UI to Flask endpoints, updates Leaflet markers, and renders business details.
- `static/css/style.css` — Layout and responsive styling.
- `.env` / `.env.example` — Private environment configuration (never commit `.env`).

## Setup & Run (Windows PowerShell)

```powershell
cd "d:\Job\Companies\BytesVed\Mapper\Second prototype"
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

1. Open `.env` and set your real Geoapify API key:
   ```env
   GEOAPIFY_API_KEY=your_actual_geoapify_key
   FLASK_DEBUG=1
   ```
2. Start the Flask server:
   ```powershell
   .\.venv\Scripts\python.exe app.py
   ```
3. Open `http://127.0.0.1:5000` in your browser (or `http://127.0.0.1:5000/health` to verify Flask is running).

## Honest Scope & Limitations

- Designed for **city/neighbourhood radius searches** (1 km – 5 km), not exhaustive whole-country scraping.
- Only displays publicly available details returned by Geoapify or published on a business's own official website.
- Missing contact fields are explicitly labelled **Not available** rather than guessed or fabricated.
