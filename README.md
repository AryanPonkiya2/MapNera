# MapNera — Business Finder & Contact Discovery

A location-based business discovery, interactive mapping, and public contact enrichment web application built with **Python (Flask)**, **Geoapify APIs**, **BeautifulSoup**, **Bootstrap 5**, **Leaflet.js**, and **PostgreSQL (Neon) / SQLite**.

Full technical reference is also available in [DOCUMENTATION.md](DOCUMENTATION.md).

## Use Cases

### 1. Local Territory & Category Discovery
Explore businesses inside any country, city, or neighbourhood using a **500 m – 10,000 m** radius or by panning/zooming anywhere on the interactive map (**Scan Visible Area**). Enable the **2x2 Grid** scan for denser commercial districts, filter by category, switch across **7 map themes**, and distinguish business categories at a glance with **color-coded clustered pins**.

![MapNera Home Overview](docs/screenshots/01-home-overview.png)

![Area Search and Color-Coded Pins](docs/screenshots/02-area-search-pins.png)

### 2. Public Contact, Social Profile Discovery & CSV Export
Click any marker or card in the left list—or use the in-area search bar and contact filter chips (`All`, `Has Phone`, `Has Email`, `Has Socials`)—to slide open the **Business Details & Contacts** drawer. MapNera combines **Geoapify Place Details** with polite, `robots.txt`-respecting scraping of each business's official website to surface verified **phone numbers**, **email addresses**, **official website links**, and **social profiles** (LinkedIn, Instagram, Facebook, Twitter/X, YouTube), alongside batch **Enrich All** and one-click **CSV Export**.

![Business Details and Contact Enrichment Drawer](docs/screenshots/03-contact-details-drawer.png)

### 3. Community Business Submissions (Sign-In Gated)
Public users can browse and search freely without signing in. When a business is missing from third-party map data, clicking **Add Business** prompts the user with the branded **Sign In to MapNera** modal and opens the submission form featuring **Auto-Locate** address geocoding, interactive **Pick on Map** coordinates, and optional contact/social fields.

![Sign In Gate Modal](docs/screenshots/04-signin-modal.png)

![Request to Add a Business Modal](docs/screenshots/05-add-business-modal.png)

### 4. Admin Moderation & Company Contact Editing
Administrators sign in at `/admin` to review incoming user requests, preview submitted pins on a map, run **Scan Website** to verify public contact details, publish or remove custom locations, and use the **Company Contacts** tab to search any existing company on the map and **add, edit, or remove** its phone, email, website, opening hours, and social profiles live for all users.

![MapNera Admin Panel](docs/screenshots/06-admin-panel.png)

![Admin Company Contacts Editor](docs/screenshots/07-admin-company-contacts.png)

## Project Structure

- `app.py` — Flask entry point exposing `/`, `/admin`, `/health`, `/api/search`, `/api/find-business`, `/api/business/<place_id>`, `/api/enrich-batch`, `/api/export-csv`, `/api/tiles/...`, `/api/auth/*`, `/api/business-requests`, and `/api/admin/*`.
- `services/db_conn.py` — Unified database layer supporting PostgreSQL (`DATABASE_URL`, e.g. Neon) with automatic local SQLite fallback (`instance/businesses.db`).
- `services/geoapify_service.py` — Calls Geoapify Geocoding, Places (`circle` / `rect` / `2x2` grid), Place Details, and tile proxy APIs.
- `services/website_scraper.py` — Politely inspects public pages (homepage + up to 2 same-domain contact/about pages) using `requests` and `BeautifulSoup` with SSRF protection, timeouts, size caps, and `robots.txt` checks.
- `services/cache_service.py` — 24-hour `business_cache` storage to speed up repeated business selections.
- `services/directory_service.py` — User authentication, community location requests, admin moderation workflow, and `custom_businesses` persistence.
- `templates/index.html` & `templates/admin.html` — Main workspace UI and Admin Panel UI.
- `static/js/app.js`, `static/js/admin.js`, & `static/css/style.css` — Interactive Leaflet workspace, dropdown/button motion UI, animated aurora background, auth/submission modals, and admin moderation controls.
- `Procfile` & `render.yaml` — Gunicorn production startup and Render deployment blueprint.
- `.env` / `.env.example` — Private environment configuration (never commit `.env`).

## Setup & Run (Windows PowerShell)

```powershell
cd "d:\Job\Companies\BytesVed\Mapper\Second prototype"
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

1. Copy `.env.example` to `.env` and configure your environment variables (`GEOAPIFY_API_KEY`, `FLASK_SECRET_KEY`, optional `DATABASE_URL`, and `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD`).
2. Start the Flask server:
   ```powershell
   .\.venv\Scripts\python.exe app.py
   ```
3. Open `http://127.0.0.1:5000` in your browser (`http://127.0.0.1:5000/admin` for the admin dashboard, or `http://127.0.0.1:5000/health` to verify Flask and database status).

## Honest Scope & Limitations

- Designed for **city/neighbourhood radius and viewport searches** (500 m – 10 km), not exhaustive whole-country scraping.
- Only displays publicly available details returned by Geoapify, published on a business's own official website, or approved by an admin in `custom_businesses`.
- Missing contact fields are explicitly labelled **Not available** rather than guessed or fabricated.
