(function () {
  "use strict";

  const searchForm = document.getElementById("search-form");
  const countryInput = document.getElementById("country-input");
  const locationInput = document.getElementById("location-input");
  const categorySelect = document.getElementById("category-select");
  const radiusSelect = document.getElementById("radius-select");
  const limitSelect = document.getElementById("limit-select");
  const searchBtn = document.getElementById("search-btn");
  const scanAreaBtn = document.getElementById("scan-area-btn");
  const deepGridCheckbox = document.getElementById("deep-grid-checkbox");
  const loadMoreBtn = document.getElementById("load-more-btn");

  const bizSearchForm = document.getElementById("biz-search-form");
  const bizSearchInput = document.getElementById("biz-search-input");
  const bizFindBtn = document.getElementById("biz-find-btn");
  const bizClearBtn = document.getElementById("biz-clear-btn");

  const enrichAllBtn = document.getElementById("enrich-all-btn");
  const enrichStopBtn = document.getElementById("enrich-stop-btn");
  const exportCsvBtn = document.getElementById("export-csv-btn");
  const enrichProgressWrap = document.getElementById("enrich-progress-wrap");
  const enrichProgressText = document.getElementById("enrich-progress-text");
  const enrichProgressPct = document.getElementById("enrich-progress-pct");
  const enrichProgressBar = document.getElementById("enrich-progress-bar");
  const contactFilterChips = document.getElementById("contact-filter-chips");

  const statusBanner = document.getElementById("status-banner");
  const errorBanner = document.getElementById("error-banner");
  const workspaceRow = document.getElementById("workspace-row");
  const detailsDrawer = document.getElementById("details-drawer");
  const closeDetailsBtn = document.getElementById("close-details-btn");
  const resultsCount = document.getElementById("results-count");
  const resultsList = document.getElementById("results-list");
  const detailsPanel = document.getElementById("details-panel");
  const mapCenterLabel = document.getElementById("map-center-label");

  // Global Leaflet map themes (Geoapify themes proxied server-side so API key stays private)
  const osmBrightLayer = L.tileLayer(
    "/api/tiles/osm-bright/{z}/{x}/{y}.png",
    {
      maxZoom: 20,
      attribution: "Powered by Geoapify | &copy; OpenStreetMap contributors",
    }
  );
  const klokantechLayer = L.tileLayer(
    "/api/tiles/klokantech-basic/{z}/{x}/{y}.png",
    {
      maxZoom: 20,
      attribution: "Powered by Geoapify | &copy; OpenStreetMap contributors",
    }
  );
  const positronLayer = L.tileLayer(
    "/api/tiles/positron/{z}/{x}/{y}.png",
    {
      maxZoom: 20,
      attribution: "Powered by Geoapify | &copy; OpenStreetMap contributors",
    }
  );
  const darkMatterLayer = L.tileLayer(
    "/api/tiles/dark-matter/{z}/{x}/{y}.png",
    {
      maxZoom: 20,
      attribution: "Powered by Geoapify | &copy; OpenStreetMap contributors",
    }
  );
  const tonerLayer = L.tileLayer(
    "/api/tiles/toner/{z}/{x}/{y}.png",
    {
      maxZoom: 20,
      attribution: "Powered by Geoapify | &copy; OpenStreetMap contributors",
    }
  );
  const satelliteLayer = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    {
      maxZoom: 19,
      attribution: "Tiles &copy; Esri",
    }
  );
  const osmStandardLayer = L.tileLayer(
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }
  );

  const map = L.map("map", {
    center: [23.0225, 72.5714],
    zoom: 13,
    layers: [osmBrightLayer],
  });

  let activeTileLayer = osmBrightLayer;
  const MAP_THEMES = [
    {
      value: "osm-bright",
      label: "Modern Bright",
      desc: "Crisp Geoapify street style",
      icon: "bi-sun",
      layer: osmBrightLayer,
    },
    {
      value: "klokantech-basic",
      label: "Clean Basic",
      desc: "Soft muted vector tones",
      icon: "bi-grid",
      layer: klokantechLayer,
    },
    {
      value: "positron",
      label: "Minimal Light",
      desc: "Subtle background for pins",
      icon: "bi-brightness-high",
      layer: positronLayer,
    },
    {
      value: "dark-matter",
      label: "Dark Mode",
      desc: "Sleek night dashboard theme",
      icon: "bi-moon-stars",
      layer: darkMatterLayer,
    },
    {
      value: "toner",
      label: "High-Contrast Toner",
      desc: "Bold monochrome ink style",
      icon: "bi-contrast",
      layer: tonerLayer,
    },
    {
      value: "satellite",
      label: "Satellite Earth",
      desc: "Aerial Esri world imagery",
      icon: "bi-globe2",
      layer: satelliteLayer,
    },
    {
      value: "osm-standard",
      label: "OSM Standard",
      desc: "Classic OpenStreetMap view",
      icon: "bi-map",
      layer: osmStandardLayer,
    },
  ];

  const DROPDOWN_META = {
    "country-input": {
      subtitle: "Select country",
      icon: "bi-globe-americas",
      options: {
        India: { icon: "bi-geo-alt", desc: "Search Indian cities" },
        "United States": { icon: "bi-geo-alt", desc: "Search US areas" },
        "United Kingdom": { icon: "bi-geo-alt", desc: "Search UK areas" },
        Canada: { icon: "bi-geo-alt", desc: "Search Canadian areas" },
        Australia: { icon: "bi-geo-alt", desc: "Search Australian areas" },
        Germany: { icon: "bi-geo-alt", desc: "Search German areas" },
        "United Arab Emirates": { icon: "bi-geo-alt", desc: "Search UAE areas" },
        Singapore: { icon: "bi-geo-alt", desc: "Search Singapore" },
        "": { icon: "bi-globe", desc: "Detect from typed area" },
      },
    },
    "category-select": {
      subtitle: "Business type",
      icon: "bi-tags",
      options: {
        all: { icon: "bi-grid-fill", desc: "Shops, offices, clinics & more" },
        commercial: { icon: "bi-shop", desc: "Retail stores & malls" },
        catering: { icon: "bi-cup-hot", desc: "Restaurants, cafes & bakeries" },
        healthcare: { icon: "bi-heart-pulse", desc: "Clinics, hospitals & pharmacies" },
        office: { icon: "bi-building", desc: "Companies, agencies & corporate" },
        service: { icon: "bi-briefcase", desc: "Banks, salons & local services" },
        accommodation: { icon: "bi-house-door", desc: "Hotels, hostels & stays" },
        education: { icon: "bi-mortarboard", desc: "Schools, colleges & institutes" },
        entertainment: { icon: "bi-controller", desc: "Cinemas, gyms & leisure" },
        tourism: { icon: "bi-camera", desc: "Landmarks & attractions" },
      },
    },
    "radius-select": {
      subtitle: "Scan distance",
      icon: "bi-bullseye",
      options: {
        1000: { icon: "bi-record-circle", desc: "Tight 1 km neighbourhood" },
        3000: { icon: "bi-bullseye", desc: "Standard 3 km district" },
        5000: { icon: "bi-broadcast", desc: "Wide 5 km city zone" },
        10000: { icon: "bi-radar", desc: "Broad 10 km metro radius" },
      },
    },
    "limit-select": {
      subtitle: "Max results",
      icon: "bi-list-ol",
      options: {
        100: { icon: "bi-list-ul", desc: "Fast 100 businesses" },
        200: { icon: "bi-list-check", desc: "Expanded 200 businesses" },
        500: { icon: "bi-stack", desc: "Maximum 500 businesses" },
      },
    },
  };

  const allAnimatedDropdowns = [];

  function closeAllAnimatedDropdowns(exceptEl = null) {
    allAnimatedDropdowns.forEach((dd) => {
      if (dd !== exceptEl) {
        dd.classList.remove("is-open");
        const trigger = dd.querySelector(".mn-dd-trigger");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
      }
    });
  }

  function createAnimatedDropdown(container, config) {
    let selectedVal = config.initialValue;

    const getOption = (val) =>
      config.items.find((it) => it.value === val) || config.items[0];

    const renderTrigger = () => {
      const current = getOption(selectedVal);
      return `
        <button type="button" class="mn-dd-trigger" aria-expanded="false">
          <div class="mn-dd-icon-box"><i class="bi ${current.icon}"></i></div>
          <div class="mn-dd-trigger-text">
            <div class="mn-dd-title">${escapeHtml(current.label)}</div>
            <div class="mn-dd-subtitle">${escapeHtml(config.subtitle)}</div>
          </div>
          <div class="mn-dd-chevron"><i class="bi bi-chevron-up"></i></div>
        </button>
      `;
    };

    const renderItems = () =>
      config.items
        .map((item, idx) => {
          const selected = item.value === selectedVal;
          const delay = idx * 45;
          return `
            <button
              type="button"
              class="mn-dd-item ${selected ? "is-selected" : ""}"
              data-value="${escapeHtml(item.value)}"
              style="transition-delay: ${delay}ms"
            >
              <div class="mn-dd-item-icon"><i class="bi ${item.icon}"></i></div>
              <div class="mn-dd-item-body">
                <div class="mn-dd-item-title">${escapeHtml(item.label)}</div>
                <div class="mn-dd-item-desc">${escapeHtml(item.desc)}</div>
              </div>
              ${
                selected
                  ? '<i class="bi bi-check2 mn-dd-item-check"></i>'
                  : ""
              }
            </button>
          `;
        })
        .join("");

    container.innerHTML = `
      <div class="mn-dd-shell">
        <div class="mn-dd-trigger-slot">${renderTrigger()}</div>
        <div class="mn-dd-panel">
          <div class="mn-dd-panel-inner">
            <div class="mn-dd-list">${renderItems()}</div>
          </div>
        </div>
      </div>
    `;

    allAnimatedDropdowns.push(container);

    // Prevent map click/scroll bleed when floating on map
    if (container.classList.contains("mn-dropdown-map") && window.L) {
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.disableScrollPropagation(container);
    }

    const triggerSlot = container.querySelector(".mn-dd-trigger-slot");
    const listEl = container.querySelector(".mn-dd-list");

    const bindTrigger = () => {
      const btn = triggerSlot.querySelector(".mn-dd-trigger");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !container.classList.contains("is-open");
        closeAllAnimatedDropdowns(container);
        container.classList.toggle("is-open", willOpen);
        btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
      });
    };

    const bindItems = () => {
      listEl.querySelectorAll(".mn-dd-item").forEach((itemBtn) => {
        itemBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const newVal = itemBtn.dataset.value ?? "";
          selectedVal = newVal;
          triggerSlot.innerHTML = renderTrigger();
          listEl.innerHTML = renderItems();
          bindTrigger();
          bindItems();
          closeAllAnimatedDropdowns();
          config.onSelect(newVal);
        });
      });
    };

    bindTrigger();
    bindItems();
  }

  function initSelectDropdowns() {
    document.querySelectorAll(".mn-dropdown[data-for]").forEach((container) => {
      const selectId = container.dataset.for;
      const selectEl = document.getElementById(selectId);
      if (!selectEl) return;

      const meta = DROPDOWN_META[selectId] || {
        subtitle: container.dataset.label || "Choose option",
        icon: "bi-chevron-down",
        options: {},
      };

      const items = Array.from(selectEl.options).map((opt) => {
        const optMeta = meta.options[opt.value] || {};
        return {
          value: opt.value,
          label: opt.textContent.trim(),
          icon: optMeta.icon || meta.icon,
          desc: optMeta.desc || container.dataset.label || "",
        };
      });

      createAnimatedDropdown(container, {
        subtitle: meta.subtitle,
        initialValue: selectEl.value,
        items,
        onSelect: (val) => {
          selectEl.value = val;
          selectEl.dispatchEvent(new Event("change", { bubbles: true }));
        },
      });
    });

    const mapThemeEl = document.getElementById("map-theme-dropdown");
    if (mapThemeEl) {
      createAnimatedDropdown(mapThemeEl, {
        subtitle: "Map Theme",
        initialValue: "osm-bright",
        items: MAP_THEMES,
        onSelect: (val) => {
          const chosen = MAP_THEMES.find((t) => t.value === val);
          if (!chosen || chosen.layer === activeTileLayer) return;
          map.removeLayer(activeTileLayer);
          chosen.layer.addTo(map);
          activeTileLayer = chosen.layer;
        },
      });
    }

    document.addEventListener("click", () => closeAllAnimatedDropdowns());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllAnimatedDropdowns();
    });
  }

  const markersLayer = L.markerClusterGroup({
    maxClusterRadius: 30,
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false,
  }).addTo(map);
  const markersById = new Map();
  let currentBusinesses = [];
  let activeSearchSubset = null; // Holds /api/find-business matches when active
  let activeContactFilter = "all";
  let selectedPlaceId = null;
  let lastSearchParams = null;
  let nextOffset = null;
  let isBatchEnriching = false;
  let stopBatchRequested = false;

  function showError(message) {
    errorBanner.textContent = message;
    errorBanner.classList.remove("d-none");
  }

  function clearError() {
    errorBanner.textContent = "";
    errorBanner.classList.add("d-none");
  }

  function setStatus(htmlMessage) {
    statusBanner.innerHTML = `<i class="bi bi-info-circle me-2 text-primary"></i><span>${htmlMessage}</span>`;
  }

  async function readJsonSafe(resp) {
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch {
      return { error: `Unexpected server response (${resp.status}).` };
    }
  }

  function escapeHtml(text) {
    if (text === null || text === undefined) return "";
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function highlightActiveCard(placeId) {
    const cards = resultsList.querySelectorAll(".result-card");
    cards.forEach((card) => {
      if (card.dataset.placeId === placeId) {
        card.classList.add("active");
      } else {
        card.classList.remove("active");
      }
    });
  }

  function getBizPhone(biz) {
    return (biz.contact && biz.contact.phone) || biz.phone || null;
  }

  function getBizEmail(biz) {
    return (biz.contact && biz.contact.email) || biz.email || null;
  }

  function getBizSocialCount(biz) {
    return Object.keys(biz.socials || {}).length;
  }

  function updateToolbarButtons() {
    const hasBusinesses = currentBusinesses.length > 0;
    const pendingEnrich = currentBusinesses.filter((b) => !b.enriched).length;

    if (hasBusinesses && !isBatchEnriching) {
      enrichAllBtn.classList.remove("d-none");
      enrichAllBtn.disabled = pendingEnrich === 0;
      setOriginBtnHtml(
        enrichAllBtn,
        pendingEnrich === 0
          ? '<i class="bi bi-check2-all me-1"></i>All Enriched'
          : `<i class="bi bi-stars me-1"></i>Enrich All (${pendingEnrich})`
      );
      exportCsvBtn.classList.remove("d-none");
    } else if (!hasBusinesses) {
      enrichAllBtn.classList.add("d-none");
      exportCsvBtn.classList.add("d-none");
    }

    if (isBatchEnriching) {
      enrichAllBtn.classList.add("d-none");
      enrichStopBtn.classList.remove("d-none");
    } else {
      enrichStopBtn.classList.add("d-none");
    }
  }

  function buildCardContactBadges(biz) {
    const phone = getBizPhone(biz);
    const email = getBizEmail(biz);
    const socials = biz.socials || {};
    const socialKeys = Object.keys(socials);
    const badges = [];

    if (phone) {
      badges.push(
        `<span class="contact-mini-badge phone"><i class="bi bi-telephone-fill"></i>${escapeHtml(
          phone
        )}</span>`
      );
    }
    if (email) {
      badges.push(
        `<span class="contact-mini-badge email"><i class="bi bi-envelope-fill"></i>${escapeHtml(
          email
        )}</span>`
      );
    }
    if (socialKeys.length > 0) {
      const icons = socialKeys
        .map((k) => `<i class="bi ${getSocialIcon(k)}"></i>`)
        .join(" ");
      badges.push(
        `<span class="contact-mini-badge social">${icons} <span>${socialKeys.length}</span></span>`
      );
    }
    if (badges.length === 0) {
      if (biz.enriched) {
        badges.push(
          '<span class="contact-mini-badge"><i class="bi bi-dash-circle"></i>No public contacts</span>'
        );
      } else if (biz.website) {
        badges.push(
          '<span class="contact-mini-badge"><i class="bi bi-globe"></i>Website listed</span>'
        );
      }
    }
    return `<div class="card-contacts">${badges.join("")}</div>`;
  }

  const BUSINESS_MARKER_TYPES = [
    {
      key: "healthcare",
      label: "Healthcare",
      color: "#ef4444",
      icon: "bi-heart-pulse-fill",
      match: ["healthcare", "clinic", "hospital", "doctor", "dentist", "pharmacy", "medical"],
    },
    {
      key: "catering",
      label: "Food & Cafes",
      color: "#f97316",
      icon: "bi-cup-hot-fill",
      match: ["catering", "restaurant", "cafe", "bakery", "fast_food", "bar", "pub", "food"],
    },
    {
      key: "commercial",
      label: "Commercial",
      color: "#2563eb",
      icon: "bi-shop",
      match: ["commercial", "shop", "retail", "supermarket", "mall", "clothing", "store"],
    },
    {
      key: "office",
      label: "Offices",
      color: "#6366f1",
      icon: "bi-building-fill",
      match: ["office", "company", "corporate", "agency", "it"],
    },
    {
      key: "service",
      label: "Services",
      color: "#0d9488",
      icon: "bi-briefcase-fill",
      match: ["service", "bank", "atm", "finance", "salon", "repair", "post"],
    },
    {
      key: "accommodation",
      label: "Hotels & Stay",
      color: "#8b5cf6",
      icon: "bi-house-door-fill",
      match: ["accommodation", "hotel", "hostel", "motel", "guest_house", "resort"],
    },
    {
      key: "education",
      label: "Education",
      color: "#d97706",
      icon: "bi-mortarboard-fill",
      match: ["education", "school", "college", "university", "institute", "library"],
    },
    {
      key: "entertainment",
      label: "Entertainment",
      color: "#ec4899",
      icon: "bi-controller",
      match: ["entertainment", "leisure", "sport", "cinema", "gym", "fitness"],
    },
    {
      key: "tourism",
      label: "Tourism",
      color: "#10b981",
      icon: "bi-camera-fill",
      match: ["tourism", "attraction", "museum", "gallery", "viewpoint"],
    },
  ];

  const DEFAULT_MARKER_TYPE = {
    key: "other",
    label: "Other",
    color: "#475569",
    icon: "bi-geo-alt-fill",
  };

  function getBusinessMarkerStyle(biz) {
    const rawCats = Array.isArray(biz.categories) ? biz.categories.join(" ") : "";
    const text = `${rawCats} ${biz.category || ""}`.toLowerCase();
    for (const def of BUSINESS_MARKER_TYPES) {
      if (def.match.some((kw) => text.includes(kw))) {
        return def;
      }
    }
    return DEFAULT_MARKER_TYPE;
  }

  function createColoredPinIcon(biz) {
    const style = getBusinessMarkerStyle(biz);
    const verifiedDot = biz.verified_custom
      ? '<span class="mn-pin-verified-dot" title="Admin Verified"></span>'
      : "";
    return L.divIcon({
      className: "mn-pin-wrapper",
      html: `<div class="mn-pin" style="--pin-color: ${style.color}"><i class="bi ${style.icon}"></i>${verifiedDot}</div>`,
      iconSize: [30, 36],
      iconAnchor: [15, 34],
      popupAnchor: [0, -32],
    });
  }

  function initMapLegend() {
    const legendEl = document.getElementById("map-legend");
    const toggleBtn = document.getElementById("map-legend-toggle");
    const itemsEl = document.getElementById("map-legend-items");
    if (!legendEl || !itemsEl) return;

    if (window.L) {
      L.DomEvent.disableClickPropagation(legendEl);
      L.DomEvent.disableScrollPropagation(legendEl);
    }

    itemsEl.innerHTML = BUSINESS_MARKER_TYPES.concat([DEFAULT_MARKER_TYPE])
      .map(
        (t) =>
          `<span class="map-legend-item"><span class="map-legend-swatch" style="background:${t.color}"></span>${escapeHtml(
            t.label
          )}</span>`
      )
      .join("");

    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const collapsed = legendEl.classList.toggle("is-collapsed");
        toggleBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      });
    }
  }

  function renderResultsList(businesses, totalCount = null) {
    resultsCount.textContent =
      totalCount !== null && totalCount !== businesses.length
        ? `${businesses.length}/${totalCount}`
        : String(businesses.length);
    resultsList.innerHTML = "";
    updateToolbarButtons();

    if (businesses.length === 0) {
      resultsList.innerHTML = `
        <div class="empty-state">
          <i class="bi bi-search empty-state-icon"></i>
          <div class="fw-medium text-dark mb-1">No matching businesses</div>
          <div class="small text-muted">Try a wider radius, "All Businesses", or clearing filters.</div>
        </div>`;
      return;
    }

    businesses.forEach((biz) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "list-group-item list-group-item-action text-start result-card";
      if (biz.place_id === selectedPlaceId) {
        item.classList.add("active");
      }
      item.dataset.placeId = biz.place_id;

      const safeName = escapeHtml(biz.name);
      const safeCategory = escapeHtml(biz.category || "business");
      const safeAddress = escapeHtml(biz.address || "Address not available");

      const markerStyle = getBusinessMarkerStyle(biz);
      const verifiedPill = biz.verified_custom
        ? '<span class="verified-badge ms-1"><i class="bi bi-patch-check-fill"></i>Verified</span>'
        : "";

      item.innerHTML = `
        <div class="d-flex align-items-center justify-content-between gap-1">
          <div class="fw-semibold text-dark">${safeName}</div>
          ${verifiedPill}
        </div>
        <div class="result-category-pill"><span class="cat-dot" style="background:${markerStyle.color}"></span>${safeCategory}</div>
        <div class="small text-muted text-truncate">
          <i class="bi bi-geo-alt me-1"></i>${safeAddress}
        </div>
        ${buildCardContactBadges(biz)}
      `;

      item.addEventListener("click", () => selectBusiness(biz.place_id));
      resultsList.appendChild(item);
    });
  }

  function renderMarkers(businesses, fitView = true) {
    markersLayer.clearLayers();
    markersById.clear();

    const bounds = [];
    businesses.forEach((biz) => {
      if (typeof biz.lat !== "number" || typeof biz.lon !== "number") return;

      const phone = getBizPhone(biz);
      const email = getBizEmail(biz);
      const popupLines = [
        `<strong>${escapeHtml(biz.name)}</strong>`,
        `<div class="text-muted small">${escapeHtml(biz.category || "business")}</div>`,
      ];
      if (phone) popupLines.push(`<div class="small mt-1"><i class="bi bi-telephone"></i> ${escapeHtml(phone)}</div>`);
      if (email) popupLines.push(`<div class="small"><i class="bi bi-envelope"></i> ${escapeHtml(email)}</div>`);

      const marker = L.marker([biz.lat, biz.lon], {
        icon: createColoredPinIcon(biz),
      });
      marker.bindPopup(popupLines.join(""));
      marker.on("click", () => selectBusiness(biz.place_id));
      marker.addTo(markersLayer);

      markersById.set(biz.place_id, marker);
      bounds.push([biz.lat, biz.lon]);
    });

    if (fitView && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
    }
  }

  function renderFieldValue(value, isLink = false) {
    if (!value) {
      return '<span class="text-muted fst-italic">Not available</span>';
    }
    const safe = escapeHtml(value);
    if (isLink) {
      return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`;
    }
    return safe;
  }

  function getSocialIcon(platform) {
    const mapIcons = {
      linkedin: "bi-linkedin",
      instagram: "bi-instagram",
      facebook: "bi-facebook",
      twitter: "bi-twitter-x",
      youtube: "bi-youtube",
    };
    return mapIcons[platform] || "bi-link-45deg";
  }

  function renderDetailsPanel(data) {
    const contact = data.contact || {};
    const socials = data.socials || {};
    const enrichment = data.enrichment || {};
    const socialEntries = Object.entries(socials);

    let socialsHtml =
      '<span class="text-muted fst-italic">Not available</span>';
    if (socialEntries.length > 0) {
      socialsHtml =
        '<div class="social-grid">' +
        socialEntries
          .map(([platform, info]) => {
            const url = typeof info === "string" ? info : info.url;
            const src = typeof info === "object" && info.source_url ? info.source_url : "";
            const safePlat = escapeHtml(platform);
            const safeUrl = escapeHtml(url);
            return `<div>
              <a class="social-pill ${safePlat}" href="${safeUrl}" target="_blank" rel="noopener noreferrer">
                <i class="bi ${getSocialIcon(platform)}"></i>
                <span class="text-capitalize">${safePlat}</span>
                <i class="bi bi-box-arrow-up-right ms-auto small opacity-75"></i>
              </a>
              ${
                src
                  ? `<div class="detail-source">Source: ${escapeHtml(src)}</div>`
                  : ""
              }
            </div>`;
          })
          .join("") +
        "</div>";
    }

    const extraEmails = (contact.extra_emails || []).length
      ? `<div class="small text-muted mt-1">Other: ${contact.extra_emails
          .map(escapeHtml)
          .join(", ")}</div>`
      : "";
    const extraPhones = (contact.extra_phones || []).length
      ? `<div class="small text-muted mt-1">Other: ${contact.extra_phones
          .map(escapeHtml)
          .join(", ")}</div>`
      : "";

    const sourceNote = enrichment.source_urls?.length
      ? `Checked public pages: ${enrichment.source_urls.map(escapeHtml).join(", ")}`
      : data.website
      ? enrichment.note || "No public email or social links detected on website."
      : "No official website listed in place data.";

    const phoneHtml = contact.phone
      ? `<div class="d-flex align-items-center justify-content-between gap-2">
           <a href="tel:${escapeHtml(contact.phone)}" class="text-decoration-none fw-medium">${escapeHtml(contact.phone)}</a>
           <button type="button" class="copy-btn origin-btn" data-copy="${escapeHtml(contact.phone)}">
             <i class="bi bi-clipboard"></i> Copy
           </button>
         </div>`
      : '<span class="text-muted fst-italic">Not available</span>';

    const emailHtml = contact.email
      ? `<div class="d-flex align-items-center justify-content-between gap-2">
           <a href="mailto:${escapeHtml(contact.email)}" class="text-decoration-none fw-medium">${escapeHtml(contact.email)}</a>
           <button type="button" class="copy-btn origin-btn" data-copy="${escapeHtml(contact.email)}">
             <i class="bi bi-clipboard"></i> Copy
           </button>
         </div>`
      : '<span class="text-muted fst-italic">Not available</span>';

    detailsPanel.innerHTML = `
      <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
        <h2 class="h5 fw-bold mb-0">${escapeHtml(data.name)}</h2>
        <button type="button" id="refresh-details-btn" class="btn btn-sm btn-outline-secondary py-0 px-2 origin-btn" title="Re-fetch live details">
          <i class="bi bi-arrow-clockwise"></i>
        </button>
      </div>
      <div class="mb-3 d-flex flex-wrap gap-1 align-items-center">
        <span class="result-category-pill">${escapeHtml(data.category || "business")}</span>
        ${
          data.verified_custom
            ? '<span class="verified-badge"><i class="bi bi-patch-check-fill"></i>Verified Listing</span>'
            : ""
        }
        ${
          data.cached
            ? '<span class="badge text-bg-light border text-secondary">Cached</span>'
            : ""
        }
      </div>

      <div class="detail-section-card">
        <div class="detail-label"><i class="bi bi-geo-alt"></i> Address</div>
        <div class="detail-value">${renderFieldValue(data.address)}</div>
      </div>

      <div class="detail-section-card">
        <div class="detail-label"><i class="bi bi-telephone"></i> Phone</div>
        <div class="detail-value">
          ${phoneHtml}
          ${
            contact.phone_source
              ? `<div class="detail-source">Source: ${escapeHtml(contact.phone_source)}</div>`
              : ""
          }
          ${extraPhones}
        </div>
      </div>

      <div class="detail-section-card">
        <div class="detail-label"><i class="bi bi-envelope"></i> Email</div>
        <div class="detail-value">
          ${emailHtml}
          ${
            contact.email_source
              ? `<div class="detail-source">Source: ${escapeHtml(contact.email_source)}</div>`
              : ""
          }
          ${extraEmails}
        </div>
      </div>

      <div class="detail-section-card">
        <div class="detail-label"><i class="bi bi-globe"></i> Official Website</div>
        <div class="detail-value">${renderFieldValue(data.website, true)}</div>
      </div>

      <div class="detail-section-card">
        <div class="detail-label"><i class="bi bi-share"></i> Social Profiles</div>
        <div class="detail-value">${socialsHtml}</div>
      </div>

      <div class="detail-section-card">
        <div class="detail-label"><i class="bi bi-clock"></i> Opening Hours</div>
        <div class="detail-value">${renderFieldValue(data.opening_hours)}</div>
      </div>

      <div class="small text-muted px-1 pt-1">
        <strong>Enrichment status:</strong> ${sourceNote}
      </div>
    `;

    enhanceOriginButtons(detailsPanel);

    const refreshBtn = document.getElementById("refresh-details-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => selectBusiness(data.place_id, true));
    }

    detailsPanel.querySelectorAll(".copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const val = btn.getAttribute("data-copy");
        if (!val || !navigator.clipboard) return;
        try {
          await navigator.clipboard.writeText(val);
          setOriginBtnHtml(btn, '<i class="bi bi-check2"></i> Copied');
          setTimeout(() => {
            setOriginBtnHtml(btn, '<i class="bi bi-clipboard"></i> Copy');
          }, 1500);
        } catch {
          // Clipboard permission denied
        }
      });
    });
  }

  let drawerResizeTimer = null;

  function scheduleMapResize() {
    if (drawerResizeTimer) clearTimeout(drawerResizeTimer);
    drawerResizeTimer = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 440);
  }

  function openDetailsDrawer() {
    if (!workspaceRow) return;
    const wasOpen = workspaceRow.classList.contains("is-details-open");
    workspaceRow.classList.add("is-details-open");
    if (detailsDrawer) detailsDrawer.setAttribute("aria-hidden", "false");
    if (!wasOpen) {
      scheduleMapResize();
    }
  }

  function closeDetailsDrawer() {
    if (!workspaceRow) return;
    const wasOpen = workspaceRow.classList.contains("is-details-open");
    workspaceRow.classList.remove("is-details-open");
    if (detailsDrawer) detailsDrawer.setAttribute("aria-hidden", "true");
    selectedPlaceId = null;
    highlightActiveCard(null);
    if (wasOpen) {
      scheduleMapResize();
    }
  }

  async function selectBusiness(placeId, forceRefresh = false) {
    selectedPlaceId = placeId;
    highlightActiveCard(placeId);
    openDetailsDrawer();

    const marker = markersById.get(placeId);
    if (marker) {
      markersLayer.zoomToShowLayer(marker, () => {
        marker.openPopup();
      });
    }

    const basic = currentBusinesses.find((b) => b.place_id === placeId);
    detailsPanel.innerHTML = `
      <div class="d-flex align-items-center gap-2 text-primary mb-2">
        <div class="spinner-border spinner-border-sm" role="status"></div>
        <span>Loading place details &amp; checking public website...</span>
      </div>
      ${
        basic
          ? `<div class="small text-muted">${escapeHtml(basic.name)}</div>`
          : ""
      }
    `;

    try {
      const url = `/api/business/${encodeURIComponent(placeId)}${
        forceRefresh ? "?refresh=1" : ""
      }`;
      const resp = await fetch(url);
      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data.error || "Failed to load business details.");
      }

      // Sync enriched details back into currentBusinesses so card badges & filters update live
      mergeEnrichedRecordIntoList(data);
      refreshDisplayedView(false);

      if (selectedPlaceId !== placeId) return;
      renderDetailsPanel(data);
    } catch (err) {
      if (selectedPlaceId !== placeId) return;
      detailsPanel.innerHTML = `
        <div class="alert alert-warning small mb-0">
          ${escapeHtml(err.message)}
        </div>
      `;
    }
  }

  function updateLoadMoreButton() {
    if (nextOffset !== null && lastSearchParams) {
      loadMoreBtn.classList.remove("d-none");
    } else {
      loadMoreBtn.classList.add("d-none");
    }
  }

  function mergeEnrichedRecordIntoList(enriched) {
    if (!enriched || !enriched.place_id) return;
    const applyUpdate = (item) =>
      item.place_id === enriched.place_id
        ? {
            ...item,
            website: enriched.website || item.website,
            phone: (enriched.contact && enriched.contact.phone) || item.phone,
            email: (enriched.contact && enriched.contact.email) || item.email,
            opening_hours: enriched.opening_hours || item.opening_hours,
            contact: enriched.contact || item.contact,
            socials: enriched.socials || item.socials,
            enrichment: enriched.enrichment,
            enriched: true,
            cached: enriched.cached,
          }
        : item;

    currentBusinesses = currentBusinesses.map(applyUpdate);
    if (activeSearchSubset) {
      activeSearchSubset = activeSearchSubset.map(applyUpdate);
    }
  }

  function getFilteredBusinesses() {
    const base = activeSearchSubset || currentBusinesses;
    const term = bizSearchInput.value.trim().toLowerCase();

    return base.filter((biz) => {
      if (activeContactFilter === "phone" && !getBizPhone(biz)) return false;
      if (activeContactFilter === "email" && !getBizEmail(biz)) return false;
      if (activeContactFilter === "socials" && getBizSocialCount(biz) === 0) return false;

      if (!activeSearchSubset && term) {
        const haystack = `${biz.name || ""} ${biz.category || ""} ${
          biz.address || ""
        } ${getBizPhone(biz) || ""} ${getBizEmail(biz) || ""}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }

  function refreshDisplayedView(fitView = false) {
    const visible = getFilteredBusinesses();
    renderResultsList(visible, currentBusinesses.length);
    renderMarkers(visible, fitView);
  }

  async function executeSearch(paramsObj, append = false, fitView = true) {
    clearError();
    stopBatchRequested = true;
    searchBtn.disabled = true;
    scanAreaBtn.disabled = true;
    loadMoreBtn.disabled = true;

    if (!append) {
      activeSearchSubset = null;
      closeDetailsDrawer();
      detailsPanel.innerHTML = `
        <div class="empty-state">
          <i class="bi bi-cursor empty-state-icon"></i>
          <div class="fw-medium text-dark mb-1">Select a business</div>
          <div class="small text-muted">
            Click any marker or card, or click <strong>Enrich All</strong> to fetch contacts for all shown businesses.
          </div>
        </div>`;
    }

    const params = new URLSearchParams(paramsObj);

    try {
      const resp = await fetch(`/api/search?${params.toString()}`);
      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data.error || "Search request failed.");
      }

      const incoming = data.businesses || [];
      if (append) {
        const existingIds = new Set(currentBusinesses.map((b) => b.place_id));
        const added = incoming.filter((b) => !existingIds.has(b.place_id));
        currentBusinesses = currentBusinesses.concat(added);
      } else {
        currentBusinesses = incoming;
        selectedPlaceId = null;
      }

      nextOffset = data.has_more ? data.next_offset : null;
      updateLoadMoreButton();

      if (!append && data.query?.center) {
        const { lat, lon, formatted } = data.query.center;
        mapCenterLabel.textContent = formatted || "Searched area";
        if (currentBusinesses.length === 0) {
          map.setView([lat, lon], 14);
        }
      }

      refreshDisplayedView(fitView && !append);

      const modeLabel =
        data.query?.mode === "grid"
          ? "2x2 grid scan"
          : data.query?.mode === "rect"
          ? "visible map area"
          : `${Number(paramsObj.radius_m || 3000) / 1000} km radius`;

      setStatus(
        `Showing <strong>${currentBusinesses.length}</strong> unique businesses (${escapeHtml(
          modeLabel
        )}). Click <strong>Enrich All</strong> to fetch phones, emails &amp; socials for the whole list.`
      );
    } catch (err) {
      if (!append) {
        currentBusinesses = [];
        refreshDisplayedView(false);
      }
      nextOffset = null;
      updateLoadMoreButton();
      showError(err.message);
      setStatus("Search did not complete. See the error message below.");
    } finally {
      searchBtn.disabled = false;
      scanAreaBtn.disabled = false;
      loadMoreBtn.disabled = false;
    }
  }

  function applyLocalBusinessFilter() {
    activeSearchSubset = null;
    const term = bizSearchInput.value.trim();
    if (term) {
      bizClearBtn.classList.remove("d-none");
    } else {
      bizClearBtn.classList.add("d-none");
    }
    refreshDisplayedView(false);
  }

  async function handleFindAnyBusiness(event) {
    event.preventDefault();
    clearError();

    const query = bizSearchInput.value.trim();
    if (!query) {
      applyLocalBusinessFilter();
      return;
    }

    bizClearBtn.classList.remove("d-none");
    bizFindBtn.disabled = true;
    setOriginBtnHtml(bizFindBtn, "...");
    setStatus(`Searching selected area for "<strong>${escapeHtml(query)}</strong>"...`);

    const params = new URLSearchParams({ q: query });
    if (lastSearchParams && lastSearchParams.south !== undefined) {
      params.set("south", lastSearchParams.south);
      params.set("west", lastSearchParams.west);
      params.set("north", lastSearchParams.north);
      params.set("east", lastSearchParams.east);
    } else if (locationInput.value.trim()) {
      params.set("location", locationInput.value.trim());
      params.set("country", countryInput.value.trim());
      params.set("radius_m", radiusSelect.value);
    } else {
      const bounds = map.getBounds();
      params.set("south", bounds.getSouth().toFixed(6));
      params.set("west", bounds.getWest().toFixed(6));
      params.set("north", bounds.getNorth().toFixed(6));
      params.set("east", bounds.getEast().toFixed(6));
    }

    try {
      const resp = await fetch(`/api/find-business?${params.toString()}`);
      const data = await readJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data.error || "Business search failed.");
      }

      const found = data.businesses || [];
      if (found.length === 0) {
        showError(`No matching business found in the selected area for "${query}". Try increasing Radius or switching to another area.`);
        setStatus("No matching businesses found in the selected area.");
        return;
      }

      const existingById = new Map(currentBusinesses.map((b) => [b.place_id, b]));
      found.forEach((b) => existingById.set(b.place_id, b));
      currentBusinesses = Array.from(existingById.values());
      activeSearchSubset = found;

      refreshDisplayedView(true);
      mapCenterLabel.textContent = `${data.query?.area || "Selected area"} — "${query}"`;
      setStatus(
        `Found <strong>${found.length}</strong> match(es) for "<strong>${escapeHtml(
          query
        )}</strong>" inside the selected area.`
      );
    } catch (err) {
      showError(err.message);
      setStatus("Business search failed.");
    } finally {
      bizFindBtn.disabled = false;
      setOriginBtnHtml(bizFindBtn, "Find");
    }
  }

  function handleClearBusinessSearch() {
    bizSearchInput.value = "";
    activeSearchSubset = null;
    applyLocalBusinessFilter();
  }

  async function handleEnrichAll() {
    if (isBatchEnriching) return;
    const pool = activeSearchSubset || currentBusinesses;
    const pendingIds = pool.filter((b) => !b.enriched).map((b) => b.place_id);
    if (pendingIds.length === 0) {
      setStatus("All shown businesses are already enriched.");
      return;
    }

    clearError();
    isBatchEnriching = true;
    stopBatchRequested = false;
    updateToolbarButtons();
    enrichProgressWrap.classList.remove("d-none");

    const total = pendingIds.length;
    let processed = 0;
    const chunkSize = 12;

    try {
      for (let i = 0; i < total; i += chunkSize) {
        if (stopBatchRequested) break;

        const chunk = pendingIds.slice(i, i + chunkSize);
        const pct = Math.round((processed / total) * 100);
        enrichProgressText.textContent = `Enriching ${processed} / ${total} businesses...`;
        enrichProgressPct.textContent = `${pct}%`;
        enrichProgressBar.style.width = `${pct}%`;

        const resp = await fetch("/api/enrich-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ place_ids: chunk }),
        });
        const data = await readJsonSafe(resp);
        if (!resp.ok) {
          throw new Error(data.error || "Batch enrichment failed.");
        }

        (data.results || []).forEach(mergeEnrichedRecordIntoList);
        processed += chunk.length;
        refreshDisplayedView(false);

        if (selectedPlaceId) {
          const updatedSelected = (data.results || []).find(
            (r) => r.place_id === selectedPlaceId
          );
          if (updatedSelected) renderDetailsPanel(updatedSelected);
        }
      }

      const finalPct = Math.round((processed / total) * 100);
      enrichProgressText.textContent = stopBatchRequested
        ? `Paused at ${processed} / ${total} businesses`
        : `Completed ${processed} / ${total} businesses`;
      enrichProgressPct.textContent = `${finalPct}%`;
      enrichProgressBar.style.width = `${finalPct}%`;

      const withPhone = currentBusinesses.filter((b) => getBizPhone(b)).length;
      const withEmail = currentBusinesses.filter((b) => getBizEmail(b)).length;
      const withSocials = currentBusinesses.filter((b) => getBizSocialCount(b) > 0).length;
      setStatus(
        `Enrichment ${stopBatchRequested ? "paused" : "complete"}: <strong>${withPhone}</strong> with phone, <strong>${withEmail}</strong> with email, <strong>${withSocials}</strong> with social links.`
      );
    } catch (err) {
      showError(err.message);
      setStatus("Batch enrichment interrupted.");
    } finally {
      isBatchEnriching = false;
      updateToolbarButtons();
      setTimeout(() => {
        if (!isBatchEnriching) enrichProgressWrap.classList.add("d-none");
      }, 2500);
    }
  }

  async function handleExportCsv() {
    const visible = getFilteredBusinesses();
    if (visible.length === 0) return;

    exportCsvBtn.disabled = true;
    try {
      const resp = await fetch("/api/export-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businesses: visible }),
      });
      if (!resp.ok) {
        const data = await readJsonSafe(resp);
        throw new Error(data.error || "CSV export failed.");
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "mapnera_businesses.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      showError(err.message);
    } finally {
      exportCsvBtn.disabled = false;
    }
  }

  async function handleSearch(event) {
    event.preventDefault();
    const location = locationInput.value.trim();
    const country = countryInput.value.trim();
    const category = categorySelect.value;
    const radiusM = radiusSelect.value;
    const limit = limitSelect.value;

    if (!location) {
      showError("Please enter a city or neighbourhood before searching.");
      return;
    }

    bizSearchInput.value = "";
    bizClearBtn.classList.add("d-none");

    lastSearchParams = {
      location,
      country,
      category,
      radius_m: radiusM,
      limit,
      offset: "0",
    };
    setStatus("Searching Geoapify Geocoding &amp; Places API...");
    await executeSearch(lastSearchParams, false, true);
  }

  async function handleScanVisibleArea() {
    const bounds = map.getBounds();
    const deep = deepGridCheckbox.checked ? "1" : "0";
    bizSearchInput.value = "";
    bizClearBtn.classList.add("d-none");

    lastSearchParams = {
      south: bounds.getSouth().toFixed(6),
      west: bounds.getWest().toFixed(6),
      north: bounds.getNorth().toFixed(6),
      east: bounds.getEast().toFixed(6),
      category: categorySelect.value,
      limit: limitSelect.value,
      offset: "0",
      deep,
    };
    setStatus(
      deep === "1"
        ? "Running 2x2 Grid Deep Scan on visible map area..."
        : "Scanning businesses inside visible map area..."
    );
    await executeSearch(lastSearchParams, false, false);
  }

  async function handleLoadMore() {
    if (nextOffset === null || !lastSearchParams) return;
    const pagedParams = { ...lastSearchParams, offset: String(nextOffset) };
    setStatus("Loading more businesses...");
    await executeSearch(pagedParams, true, false);
  }

  searchForm.addEventListener("submit", handleSearch);
  scanAreaBtn.addEventListener("click", handleScanVisibleArea);
  loadMoreBtn.addEventListener("click", handleLoadMore);
  bizSearchForm.addEventListener("submit", handleFindAnyBusiness);
  bizSearchInput.addEventListener("input", applyLocalBusinessFilter);
  bizClearBtn.addEventListener("click", handleClearBusinessSearch);
  enrichAllBtn.addEventListener("click", handleEnrichAll);
  enrichStopBtn.addEventListener("click", () => {
    stopBatchRequested = true;
  });
  exportCsvBtn.addEventListener("click", handleExportCsv);

  if (closeDetailsBtn) {
    closeDetailsBtn.addEventListener("click", closeDetailsDrawer);
  }
  if (detailsDrawer) {
    detailsDrawer.addEventListener("transitionend", (e) => {
      if (e.target === detailsDrawer && e.propertyName === "width") {
        map.invalidateSize({ animate: false });
      }
    });
  }

  if (contactFilterChips) {
    contactFilterChips.querySelectorAll(".filter-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        contactFilterChips
          .querySelectorAll(".filter-chip")
          .forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        activeContactFilter = chip.dataset.filter || "all";
        refreshDisplayedView(false);
      });
    });
  }
  function getCoverDiameter(width, height, x, y) {
    return Math.ceil(
      2 *
        Math.max(
          Math.hypot(x, y),
          Math.hypot(width - x, y),
          Math.hypot(x, height - y),
          Math.hypot(width - x, height - y)
        )
    );
  }

  function ensureOriginMarkup(btn) {
    if (!btn) return null;
    let fill = btn.querySelector(":scope > .origin-btn-fill");
    let label = btn.querySelector(":scope > .origin-btn-label");
    if (!fill || !label) {
      const existingHtml = btn.innerHTML;
      btn.innerHTML = "";
      fill = document.createElement("span");
      fill.className = "origin-btn-fill";
      fill.setAttribute("aria-hidden", "true");
      label = document.createElement("span");
      label.className = "origin-btn-label";
      label.innerHTML = existingHtml;
      btn.appendChild(fill);
      btn.appendChild(label);
    }
    return { fill, label };
  }

  function setOriginBtnHtml(btn, html) {
    if (!btn) return;
    if (btn.classList.contains("origin-btn")) {
      const parts = ensureOriginMarkup(btn);
      if (parts && parts.label) {
        parts.label.innerHTML = html;
        return;
      }
    }
    btn.innerHTML = html;
  }

  function positionOriginFill(btn, x, y) {
    const parts = ensureOriginMarkup(btn);
    if (!parts) return;
    const rect = btn.getBoundingClientRect();
    const diameter = getCoverDiameter(rect.width, rect.height, x, y);
    parts.fill.style.left = `${x}px`;
    parts.fill.style.top = `${y}px`;
    parts.fill.style.width = `${diameter}px`;
    parts.fill.style.height = `${diameter}px`;
  }

  function attachOriginButton(btn) {
    if (!btn || btn.dataset.originBound === "1") return;
    btn.dataset.originBound = "1";
    ensureOriginMarkup(btn);

    const setFilled = (filled) => {
      if (btn.disabled) {
        btn.classList.remove("is-origin-filled");
        btn.setAttribute("data-pressed", "false");
        return;
      }
      btn.classList.toggle("is-origin-filled", filled);
    };

    const updateFromPointer = (e) => {
      const rect = btn.getBoundingClientRect();
      positionOriginFill(btn, e.clientX - rect.left, e.clientY - rect.top);
    };

    const updateFromCenter = () => {
      const rect = btn.getBoundingClientRect();
      positionOriginFill(btn, rect.width / 2, rect.height / 2);
    };

    btn.addEventListener("pointerenter", (e) => {
      if (btn.disabled) return;
      updateFromPointer(e);
      setFilled(true);
    });

    btn.addEventListener("pointerleave", () => {
      setFilled(false);
      btn.setAttribute("data-pressed", "false");
    });

    btn.addEventListener("pointerdown", (e) => {
      if (btn.disabled || e.button !== 0) return;
      updateFromPointer(e);
      btn.setAttribute("data-pressed", "true");
      setFilled(true);
    });

    btn.addEventListener("pointerup", () => {
      btn.setAttribute("data-pressed", "false");
    });

    btn.addEventListener("pointercancel", () => {
      btn.setAttribute("data-pressed", "false");
      setFilled(false);
    });

    btn.addEventListener("focus", () => {
      if (btn.disabled) return;
      if (btn.matches(":focus-visible")) {
        updateFromCenter();
        setFilled(true);
      }
    });

    btn.addEventListener("blur", () => {
      btn.setAttribute("data-pressed", "false");
      setFilled(false);
    });

    btn.addEventListener("keydown", (e) => {
      if (btn.disabled || e.repeat || (e.key !== " " && e.key !== "Enter")) {
        return;
      }
      updateFromCenter();
      btn.setAttribute("data-pressed", "true");
      setFilled(true);
    });

    btn.addEventListener("keyup", (e) => {
      if (e.key === " " || e.key === "Enter") {
        btn.setAttribute("data-pressed", "false");
        if (!btn.matches(":focus-visible")) {
          setFilled(false);
        }
      }
    });
  }

  function enhanceOriginButtons(root = document) {
    root.querySelectorAll(".origin-btn").forEach(attachOriginButton);
  }

  function initAuroraBackground() {
    const aurora = document.getElementById("aurora-bg");
    if (!aurora) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let targetX = 0.5;
    let targetY = 0.3;
    let currentX = 0.5;
    let currentY = 0.3;
    let rafId = null;

    const tick = () => {
      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.07;
      currentY += dy * 0.07;

      const shiftX = ((currentX - 0.5) * 90).toFixed(2);
      const shiftY = ((currentY - 0.5) * 70).toFixed(2);
      aurora.style.setProperty("--aurora-px", `${shiftX}px`);
      aurora.style.setProperty("--aurora-py", `${shiftY}px`);
      aurora.style.setProperty("--aurora-mx", `${(currentX * 100).toFixed(2)}%`);
      aurora.style.setProperty("--aurora-my", `${(currentY * 100).toFixed(2)}%`);

      if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    window.addEventListener(
      "pointermove",
      (e) => {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        targetX = Math.max(0, Math.min(1, e.clientX / w));
        targetY = Math.max(0, Math.min(1, e.clientY / h));
        if (!rafId) {
          rafId = window.requestAnimationFrame(tick);
        }
      },
      { passive: true }
    );
  }

  function initAuthAndRequests() {
    const openRequestBtn = document.getElementById("open-request-btn");
    const openMyRequestsBtn = document.getElementById("open-my-requests-btn");
    const adminPanelLink = document.getElementById("admin-panel-link");
    const openAuthBtn = document.getElementById("open-auth-btn");
    const userMenu = document.getElementById("user-menu");
    const userBadge = document.getElementById("user-badge");
    const logoutBtn = document.getElementById("logout-btn");

    const authModalEl = document.getElementById("auth-modal");
    const requestModalEl = document.getElementById("request-modal");
    const myRequestsModalEl = document.getElementById("my-requests-modal");
    if (!authModalEl || !requestModalEl || !myRequestsModalEl || !window.bootstrap) {
      return;
    }

    const authModal = new bootstrap.Modal(authModalEl);
    const requestModal = new bootstrap.Modal(requestModalEl);
    const myRequestsModal = new bootstrap.Modal(myRequestsModalEl);

    const authModalTitle = document.getElementById("auth-modal-title");
    const authReasonAlert = document.getElementById("auth-reason-alert");
    const authErrorAlert = document.getElementById("auth-error-alert");
    const tabLoginBtn = document.getElementById("tab-login-btn");
    const tabSignupBtn = document.getElementById("tab-signup-btn");
    const authNameGroup = document.getElementById("auth-name-group");
    const authNameInput = document.getElementById("auth-name");
    const authEmailInput = document.getElementById("auth-email");
    const authPasswordInput = document.getElementById("auth-password");
    const authSubmitBtn = document.getElementById("auth-submit-btn");
    const authForm = document.getElementById("auth-form");

    const requestForm = document.getElementById("request-form");
    const reqErrorAlert = document.getElementById("req-error-alert");
    const reqSuccessAlert = document.getElementById("req-success-alert");
    const reqNameInput = document.getElementById("req-name");
    const reqCategorySelect = document.getElementById("req-category");
    const reqAddressInput = document.getElementById("req-address");
    const reqLatInput = document.getElementById("req-lat");
    const reqLonInput = document.getElementById("req-lon");
    const reqPhoneInput = document.getElementById("req-phone");
    const reqEmailInput = document.getElementById("req-email");
    const reqWebsiteInput = document.getElementById("req-website");
    const reqLinkedinInput = document.getElementById("req-linkedin");
    const reqInstagramInput = document.getElementById("req-instagram");
    const reqFacebookInput = document.getElementById("req-facebook");
    const reqNotesInput = document.getElementById("req-notes");
    const reqAutolocateBtn = document.getElementById("req-autolocate-btn");
    const reqPickMapBtn = document.getElementById("req-pick-map-btn");
    const reqSubmitBtn = document.getElementById("req-submit-btn");
    const myRequestsBody = document.getElementById("my-requests-body");

    const mapPickBanner = document.getElementById("map-pick-banner");
    const cancelMapPickBtn = document.getElementById("cancel-map-pick-btn");
    const mapWrapper = document.querySelector(".map-wrapper");

    let currentUser = null;
    let authMode = "login";
    let pendingAction = null;
    let isPickingMapPoint = false;
    let pickPreviewMarker = null;

    function syncAuthUi() {
      if (currentUser) {
        openAuthBtn.classList.add("d-none");
        userMenu.classList.remove("d-none");
        userMenu.classList.add("d-flex");
        userBadge.innerHTML = `<i class="bi bi-person-check-fill text-primary"></i> ${escapeHtml(
          currentUser.name
        )}`;
        openMyRequestsBtn.classList.remove("d-none");
        if (currentUser.role === "admin") {
          adminPanelLink.classList.remove("d-none");
        } else {
          adminPanelLink.classList.add("d-none");
        }
      } else {
        openAuthBtn.classList.remove("d-none");
        userMenu.classList.add("d-none");
        userMenu.classList.remove("d-flex");
        openMyRequestsBtn.classList.add("d-none");
        adminPanelLink.classList.add("d-none");
      }
    }

    function setAuthMode(mode) {
      authMode = mode;
      authErrorAlert.classList.add("d-none");
      if (mode === "signup") {
        authModalTitle.textContent = "Create MapNera Account";
        tabSignupBtn.className = "btn btn-sm btn-primary";
        tabLoginBtn.className = "btn btn-sm btn-outline-secondary";
        authNameGroup.classList.remove("d-none");
        authNameInput.required = true;
        setOriginBtnHtml(authSubmitBtn, "Create Account");
      } else {
        authModalTitle.textContent = "Sign In to MapNera";
        tabLoginBtn.className = "btn btn-sm btn-primary";
        tabSignupBtn.className = "btn btn-sm btn-outline-secondary";
        authNameGroup.classList.add("d-none");
        authNameInput.required = false;
        setOriginBtnHtml(authSubmitBtn, "Sign In");
      }
    }

    async function loadSession() {
      try {
        const resp = await fetch("/api/auth/me");
        const data = await readJsonSafe(resp);
        currentUser = data.authenticated ? data.user : null;
      } catch {
        currentUser = null;
      }
      syncAuthUi();
    }

    function openRequestModalClean() {
      reqErrorAlert.classList.add("d-none");
      reqSuccessAlert.classList.add("d-none");
      if (!reqLatInput.value || !reqLonInput.value) {
        const c = map.getCenter();
        reqLatInput.value = c.lat.toFixed(6);
        reqLonInput.value = c.lng.toFixed(6);
      }
      requestModal.show();
    }

    function stopMapPickMode(reopenModal = true) {
      isPickingMapPoint = false;
      if (mapPickBanner) mapPickBanner.classList.add("d-none");
      if (mapWrapper) mapWrapper.classList.remove("map-pick-active");
      if (reopenModal) requestModal.show();
    }

    tabLoginBtn.addEventListener("click", () => setAuthMode("login"));
    tabSignupBtn.addEventListener("click", () => setAuthMode("signup"));

    openAuthBtn.addEventListener("click", () => {
      pendingAction = null;
      authReasonAlert.classList.add("d-none");
      setAuthMode("login");
      authModal.show();
    });

    openRequestBtn.addEventListener("click", () => {
      if (!currentUser) {
        pendingAction = "open_request";
        authReasonAlert.classList.remove("d-none");
        setAuthMode("login");
        authModal.show();
        return;
      }
      openRequestModalClean();
    });

    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      currentUser = null;
      syncAuthUi();
      setStatus("Signed out. You can still search and explore MapNera without signing in.");
    });

    authForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      authErrorAlert.classList.add("d-none");
      authSubmitBtn.disabled = true;

      const endpoint = authMode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const payload = {
        email: authEmailInput.value.trim(),
        password: authPasswordInput.value,
      };
      if (authMode === "signup") {
        payload.name = authNameInput.value.trim();
      }

      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await readJsonSafe(resp);
        if (!resp.ok) {
          throw new Error(data.error || "Authentication failed.");
        }

        currentUser = data.user;
        syncAuthUi();
        authForm.reset();
        authModal.hide();
        setStatus(`Signed in as <strong>${escapeHtml(currentUser.name)}</strong>.`);

        if (pendingAction === "open_request") {
          pendingAction = null;
          setTimeout(() => openRequestModalClean(), 250);
        }
      } catch (err) {
        authErrorAlert.textContent = err.message;
        authErrorAlert.classList.remove("d-none");
      } finally {
        authSubmitBtn.disabled = false;
      }
    });

    reqAutolocateBtn.addEventListener("click", async () => {
      const addr = reqAddressInput.value.trim();
      if (!addr) {
        reqErrorAlert.textContent = "Enter an address first before clicking Auto-Locate.";
        reqErrorAlert.classList.remove("d-none");
        return;
      }
      reqErrorAlert.classList.add("d-none");
      reqAutolocateBtn.disabled = true;
      try {
        const resp = await fetch(`/api/geocode-address?q=${encodeURIComponent(addr)}`);
        const data = await readJsonSafe(resp);
        if (!resp.ok) {
          throw new Error(data.error || "Could not locate that address.");
        }
        reqLatInput.value = Number(data.lat).toFixed(6);
        reqLonInput.value = Number(data.lon).toFixed(6);
        map.setView([data.lat, data.lon], 16);
      } catch (err) {
        reqErrorAlert.textContent = err.message;
        reqErrorAlert.classList.remove("d-none");
      } finally {
        reqAutolocateBtn.disabled = false;
      }
    });

    reqPickMapBtn.addEventListener("click", () => {
      isPickingMapPoint = true;
      requestModal.hide();
      if (mapPickBanner) mapPickBanner.classList.remove("d-none");
      if (mapWrapper) mapWrapper.classList.add("map-pick-active");
    });

    if (cancelMapPickBtn) {
      cancelMapPickBtn.addEventListener("click", () => stopMapPickMode(true));
    }

    map.on("click", (e) => {
      if (!isPickingMapPoint) return;
      const { lat, lng } = e.latlng;
      reqLatInput.value = lat.toFixed(6);
      reqLonInput.value = lng.toFixed(6);
      if (pickPreviewMarker) {
        pickPreviewMarker.setLatLng([lat, lng]);
      } else {
        pickPreviewMarker = L.marker([lat, lng]).addTo(map);
      }
      stopMapPickMode(true);
    });

    requestForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      reqErrorAlert.classList.add("d-none");
      reqSuccessAlert.classList.add("d-none");
      reqSubmitBtn.disabled = true;

      const payload = {
        name: reqNameInput.value.trim(),
        category_key: reqCategorySelect.value,
        address: reqAddressInput.value.trim(),
        lat: Number(reqLatInput.value),
        lon: Number(reqLonInput.value),
        phone: reqPhoneInput.value.trim() || null,
        email: reqEmailInput.value.trim() || null,
        website: reqWebsiteInput.value.trim() || null,
        linkedin: reqLinkedinInput.value.trim() || null,
        instagram: reqInstagramInput.value.trim() || null,
        facebook: reqFacebookInput.value.trim() || null,
        notes: reqNotesInput.value.trim() || null,
      };

      try {
        const resp = await fetch("/api/business-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await readJsonSafe(resp);
        if (resp.status === 401) {
          requestModal.hide();
          pendingAction = "open_request";
          authReasonAlert.classList.remove("d-none");
          authModal.show();
          return;
        }
        if (!resp.ok) {
          throw new Error(data.error || "Could not submit request.");
        }

        if (pickPreviewMarker) {
          map.removeLayer(pickPreviewMarker);
          pickPreviewMarker = null;
        }
        requestForm.reset();
        reqSuccessAlert.textContent =
          "Request submitted! The MapNera Admin will review and approve it shortly.";
        reqSuccessAlert.classList.remove("d-none");
        setStatus(
          `Submitted location request for <strong>${escapeHtml(
            payload.name
          )}</strong> (Pending Admin Approval).`
        );
      } catch (err) {
        reqErrorAlert.textContent = err.message;
        reqErrorAlert.classList.remove("d-none");
      } finally {
        reqSubmitBtn.disabled = false;
      }
    });

    openMyRequestsBtn.addEventListener("click", async () => {
      myRequestsBody.innerHTML =
        '<p class="text-muted small mb-0">Loading your submitted requests...</p>';
      myRequestsModal.show();
      try {
        const resp = await fetch("/api/my-requests");
        const data = await readJsonSafe(resp);
        if (!resp.ok) {
          throw new Error(data.error || "Failed to load requests.");
        }
        const items = data.requests || [];
        if (items.length === 0) {
          myRequestsBody.innerHTML =
            '<p class="text-muted small mb-0">You have not submitted any business location requests yet.</p>';
          return;
        }
        myRequestsBody.innerHTML = items
          .map((item) => {
            const badge =
              item.status === "approved"
                ? '<span class="badge text-bg-success">Approved</span>'
                : item.status === "rejected"
                ? '<span class="badge text-bg-danger">Rejected</span>'
                : '<span class="badge text-bg-warning">Pending</span>';
            return `
              <div class="border rounded p-2 mb-2 bg-light">
                <div class="d-flex justify-content-between align-items-center">
                  <strong>${escapeHtml(item.name)}</strong>
                  ${badge}
                </div>
                <div class="small text-muted">${escapeHtml(item.category_label)} · ${escapeHtml(
              item.address
            )}</div>
                ${
                  item.admin_note
                    ? `<div class="small text-secondary mt-1">Admin note: ${escapeHtml(
                        item.admin_note
                      )}</div>`
                    : ""
                }
              </div>
            `;
          })
          .join("");
      } catch (err) {
        myRequestsBody.innerHTML = `<div class="alert alert-danger small mb-0">${escapeHtml(
          err.message
        )}</div>`;
      }
    });

    loadSession();
  }

  initSelectDropdowns();
  initMapLegend();
  enhanceOriginButtons();
  initAuroraBackground();
  initAuthAndRequests();
})();
