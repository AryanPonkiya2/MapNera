# MapNera Documentation

MapNera is a location-based business finder and public contact discovery web application. It combines Geoapify place data, polite official-website contact extraction, interactive map exploration, and a moderated community directory with an admin dashboard.

---

## 1. Key Features

- **Area & Map Search**: Search businesses by city/neighbourhood and radius (500 m – 10,000 m), scan the visible map bounding box, or run a 2x2 deep-grid scan for dense areas.
- **Targeted Business Lookup**: Find specific businesses by name inside the selected area or map viewport.
- **Contact Enrichment**: Fetch Place Details from Geoapify and extract publicly listed emails, phone numbers, and social links (LinkedIn, Facebook, Instagram, Twitter/X, YouTube) from official business websites.
- **Batch Enrichment & Export**: Enrich up to 15 businesses concurrently and export displayed results to CSV.
- **Interactive Map**: Leaflet map with marker clustering, category-colored pins, contact filters (`All`, `Has Phone`, `Has Email`, `Has Socials`), and 7 map styles (5 proxied Geoapify styles, Esri Satellite, and OpenStreetMap).
- **Community Submissions, Admin Review & Contact Editor**: Signed-in users can submit missing business locations; admins can verify websites, edit fields, approve/reject requests, publish or remove custom listings, and add, edit, or remove contact details for any present company on the map at `/admin`.
- **Dual Database Support**: Uses PostgreSQL when `DATABASE_URL` is configured (e.g., Neon) and falls back to local SQLite (`instance/businesses.db`).

---

## 2. Use Cases

### 2.1 Home Workspace & Default Map Exploration
On load, MapNera opens a clean workspace featuring the interactive Leaflet map with **7 switchable themes**, category **Pin Colors** legend, **Country / City / Category / Radius / Limit** selectors, and a hidden details drawer that only slides in once a business is selected.

![MapNera Home Overview](docs/screenshots/01-home-overview.png)

### 2.2 Local Business Discovery (Area & Map Search)
A user selects a country, enters a city or neighbourhood (for example, *Satellite, Ahmedabad, Gujarat*), chooses a category and search radius, and clicks **Search Area**. MapNera plots clustered, category-colored markers on the Leaflet map and lists matching businesses on the left. Users can also pan/zoom and click **Scan Visible Area** (with optional **2x2 Grid**).

![Area Search and Map View](docs/screenshots/02-area-search-pins.png)

### 2.3 Contact Enrichment, Verification & CSV Export
Selecting a business from the list or map slides open the **Business Details & Contacts** drawer on the right. MapNera combines Geoapify Place Details with publicly available phone numbers, emails, website links, and social profiles extracted from the business's official website, showing the source URL for each contact field. Users can also run **Enrich All** in batches and export results as CSV.

![Business Details and Contact Enrichment](docs/screenshots/03-contact-details-drawer.png)

### 2.4 Submitting a Missing Business Location (Sign-In Gated)
Public users can browse without an account, while clicking **Add Business** opens the branded **Sign In to MapNera** gate so contributors sign in or register before submitting missing locations. Once signed in, the **Request to Add a Business** modal supports **Auto-Locate** (address geocoding) or **Pick on Map** (interactive coordinate selection), along with optional phone, email, website, and social profile URLs.

![Sign In to MapNera Modal](docs/screenshots/04-signin-modal.png)

![Request to Add a Business Modal](docs/screenshots/05-add-business-modal.png)

### 2.5 Admin Review & Directory Management
Administrators sign in at `/admin` to review pending user submissions, preview pins, run **Scan Website** contact verification, edit fields if needed, and approve, reject, or delete requests. Admins can also publish or remove custom business listings directly on the live map.

![Admin Dashboard](docs/screenshots/06-admin-panel.png)

### 2.6 Managing Contact Details for Existing Companies
Inside the Admin Panel's **Company Contacts** tab (or via **Edit Contacts** on **Published on Map** cards), administrators can search any company currently present on the map, pre-fill or scan its official website, and add, edit, or remove phone numbers, emails, websites, opening hours, and social profiles. Edits apply immediately across live searches, details drawers, filters, and CSV exports, and Geoapify overrides can be reverted at any time.

![Admin Company Contacts Tab](docs/screenshots/07-admin-company-contacts.png)

---

## 3. Architecture

```mermaid
flowchart LR
    UI["Browser UI (index.html, admin.html, Leaflet)"] --> Flask["Flask Server (app.py)"]

    Flask --> Geo["geoapify_service.py"]
    Flask --> Scraper["website_scraper.py"]
    Flask --> Cache["cache_service.py"]
    Flask --> Dir["directory_service.py"]

    Geo --> GeoAPI["Geoapify APIs (Geocode, Places, Place Details, Tiles)"]
    Scraper --> Sites["Public Business Websites"]
    Cache --> DB["db_conn.py"]
    Dir --> DB
    DB --> Store[("SQLite or PostgreSQL")]
```

### Request & Approval Workflow

```mermaid
sequenceDiagram
    participant U as User
    participant App as Flask App
    participant DB as Database
    participant A as Admin (/admin)

    U->>App: Sign up / Sign in (/api/auth/*)
    U->>App: Submit business location (/api/business-requests)
    App->>DB: Save row in business_requests (status = pending)
    A->>App: View requests (/api/admin/requests)
    opt Verify website
        A->>App: Run scraper (/api/admin/requests/:id/enrich)
    end
    alt Approve
        A->>App: Approve request (/api/admin/requests/:id/approve)
        App->>DB: Mark approved & upsert into custom_businesses
        Note over DB: Listing appears in subsequent searches
    else Reject
        A->>App: Reject request (/api/admin/requests/:id/reject)
        App->>DB: Mark rejected
    end
```

---

## 4. Project Structure

| File / Directory | Purpose |
| :--- | :--- |
| `app.py` | Flask entry point, route handlers, tile proxy, CSV export, and batch enrichment. |
| `services/db_conn.py` | Unified database session wrapper for PostgreSQL (`DATABASE_URL`) and SQLite. |
| `services/geoapify_service.py` | Geoapify Geocoding, Places (`circle` / `rect` / 2x2 grid), and Place Details client. |
| `services/website_scraper.py` | Polite HTML/JSON-LD contact scraper with SSRF checks and `robots.txt` compliance. |
| `services/cache_service.py` | 24-hour `business_cache` store for enriched business payloads. |
| `services/directory_service.py` | User auth, business submission requests, admin moderation, `custom_businesses` queries, and `business_contact_overrides` storage. |
| `templates/index.html` | Main search interface, map workspace, details drawer, and auth/request modals. |
| `templates/admin.html` | Admin dashboard UI for reviewing submissions, managing custom listings, and editing company contacts. |
| `static/js/app.js` | Frontend map, search, filtering, batch enrichment, CSV export, and user request logic. |
| `static/js/admin.js` | Frontend logic for the admin review queue, direct business publishing, and live company contact editing. |
| `static/css/style.css` | Application styling and responsive layout. |
| `requirements.txt` | Python dependencies (`Flask`, `requests`, `beautifulsoup4`, `python-dotenv`, `gunicorn`, `psycopg[binary]`). |
| `Procfile` / `render.yaml` | Production Gunicorn startup and Render deployment configuration. |

---

## 5. Database Schema

Tables are created automatically on startup by `cache_service.init_cache()` and `directory_service.init_directory_db()`.

- **`business_cache`**: Stores enriched Geoapify + website payloads keyed by `place_id` with a 24-hour TTL (`fetched_at`).
- **`users`**: Stores registered accounts (`id`, `name`, `email`, `password_hash`, `role` as `user` or `admin`, `created_at`). A default admin account is seeded/synced from environment variables on startup.
- **`business_requests`**: Stores user-submitted business requests (`user_id`, `name`, `category_key`, `address`, `lat`, `lon`, contact fields, `socials_json`, `status`, `admin_note`, `reviewed_at`, `reviewed_by`). Standard users are limited to 20 pending requests.
- **`custom_businesses`**: Stores approved or admin-created listings (`place_id` prefixed with `custom_`, `request_id`, business fields, `category_label`, `created_at`) that are merged into search results.
- **`business_contact_overrides`**: Stores admin additions, edits, and explicit removals of `phone`, `email`, `website`, `socials_json`, and `opening_hours` keyed by `place_id` so updates appear live across searches, details drawers, and CSV exports.

---

## 6. API Endpoints

### Pages & Health
- `GET /` — Main MapNera search UI.
- `GET /admin` — Admin review dashboard.
- `GET /health` — Health check returning database backend status (`postgres` or `sqlite`).

### Search, Enrichment & Map Tiles
- `GET /api/search` — Search by `location` + `radius_m`, or map bounds (`south`, `west`, `north`, `east`), with optional `category`, `q`, `limit`, `offset`, and `deep=1`.
- `GET /api/find-business` — Search for a business by name (`q`) within the selected circle or map bounds.
- `GET /api/business/<place_id>` — Return cached or freshly enriched details (`?refresh=1` bypasses cache).
- `POST /api/enrich-batch` — Enrich up to 15 `place_ids` concurrently (6 worker threads).
- `POST /api/export-csv` — Generate and download `mapnera_businesses.csv` from provided business records.
- `GET /api/geocode-address` — Geocode an address string (`q`) into coordinates for placing a pin.
- `GET /api/tiles/<style>/<z>/<x>/<y>.png` — Server-side proxy for Geoapify map tiles (`osm-bright`, `klokantech-basic`, `positron`, `dark-matter`, `toner`).

### Authentication & User Requests
- `GET /api/auth/me` — Return current session user.
- `POST /api/auth/signup` — Create a standard user account and start session.
- `POST /api/auth/login` — Authenticate user and start session.
- `POST /api/auth/logout` — Clear user session.
- `POST /api/business-requests` — Submit a new business location request (auth required).
- `GET /api/my-requests` — List requests submitted by the signed-in user (auth required).

### Admin Management (Admin Role Required)
- `GET /api/admin/requests` — List all requests (optional `?status=pending|approved|rejected`) with summary counts.
- `POST /api/admin/requests/<req_id>/enrich` — Scrape the submitted website for verification.
- `POST /api/admin/requests/<req_id>/approve` — Approve request (with optional field overrides) and publish to `custom_businesses`.
- `POST /api/admin/requests/<req_id>/reject` — Reject request and remove any linked custom listing.
- `DELETE /api/admin/requests/<req_id>` — Delete a request and any linked custom listing.
- `GET /api/admin/custom-businesses` — List all published custom businesses.
- `POST /api/admin/custom-businesses` — Publish a custom business directly without a user request.
- `DELETE /api/admin/custom-businesses/<place_id>` — Remove a published custom business from the map.
- `GET /api/admin/companies/search` — Search present companies across live Geoapify results, custom listings, saved overrides, and cache.
- `GET /api/admin/company-contacts` — List all saved admin contact overrides alongside dashboard stats.
- `GET /api/admin/company-contacts/<place_id>` — Fetch current contact details and override status for a company.
- `PUT /api/admin/company-contacts/<place_id>` — Add, edit, or clear contact details for any Geoapify or custom company.
- `DELETE /api/admin/company-contacts/<place_id>` — Revert a Geoapify contact override to original data (or clear contacts on a custom business).
- `POST /api/admin/scrape-website` — Scrape public contacts from a website URL while editing a company in the Admin Panel.

---

## 7. Configuration & Running

### Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Description |
| :--- | :--- |
| `GEOAPIFY_API_KEY` | Required Geoapify API key (kept server-side). |
| `FLASK_DEBUG` | Set to `1` for local development, `0` in production. |
| `FLASK_SECRET_KEY` | Secret key for signing Flask session cookies. |
| `DATABASE_URL` | Optional PostgreSQL connection string. Omit to use local SQLite. |
| `ADMIN_NAME` | Display name for the seeded admin account. |
| `ADMIN_EMAIL` | Email for the seeded admin account. |
| `ADMIN_PASSWORD` | Password for the seeded admin account. |

### Local Setup (Windows PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Open `http://127.0.0.1:5000` (or `http://127.0.0.1:5000/admin` for the admin dashboard).

### Production Deployment

The repository includes `Procfile` and `render.yaml` configured to run with Gunicorn:

```bash
gunicorn app:app --workers 2 --threads 4 --timeout 120
```

---

## 8. Security & Scraping Guardrails

- **API Key Isolation**: `GEOAPIFY_API_KEY` is never exposed to the browser; all Geoapify API and tile requests are proxied through Flask.
- **SSRF Protection**: `website_scraper.py` restricts URLs to `http`/`https`, blocks `.local`/localhost targets and non-public IP ranges, and validates every redirect hop (max 4).
- **Polite Crawling**: Checks `robots.txt`, enforces an 8-second request timeout, caps responses at 1 MB, and inspects only the homepage plus up to 2 same-domain contact/about pages.
- **Session Security**: Passwords are hashed using `werkzeug.security`, and session cookies use `HttpOnly` and `SameSite=Lax` (with `Secure` enabled on Render or when `SESSION_COOKIE_SECURE=1`).
