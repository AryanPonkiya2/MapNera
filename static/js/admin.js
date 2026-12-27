(function () {
  "use strict";

  const loginSection = document.getElementById("admin-login-section");
  const dashboardSection = document.getElementById("admin-dashboard-section");
  const loginForm = document.getElementById("admin-login-form");
  const loginError = document.getElementById("admin-login-error");
  const adminLogoutBtn = document.getElementById("admin-logout-btn");
  const adminRefreshBtn = document.getElementById("admin-refresh-btn");
  const statusTabs = document.getElementById("admin-status-tabs");
  const requestsList = document.getElementById("admin-requests-list");
  const adminFeedback = document.getElementById("admin-feedback");

  const statPending = document.getElementById("stat-pending");
  const statApproved = document.getElementById("stat-approved");
  const statRejected = document.getElementById("stat-rejected");
  const statPublished = document.getElementById("stat-published");

  const pinModalEl = document.getElementById("pin-preview-modal");
  const pinModal = new bootstrap.Modal(pinModalEl);
  const pinPreviewTitle = document.getElementById("pin-preview-title");
  let previewMap = null;
  let previewMarker = null;

  let currentStatusFilter = "pending";

  function escapeHtml(text) {
    if (text === null || text === undefined) return "";
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function showFeedback(msg, type = "info") {
    adminFeedback.className = `alert alert-${type} py-2 small`;
    adminFeedback.textContent = msg;
    adminFeedback.classList.remove("d-none");
  }

  function showPinPreview(name, lat, lon) {
    pinPreviewTitle.textContent = `${name} (${lat}, ${lon})`;
    pinModal.show();
    setTimeout(() => {
      if (!previewMap) {
        previewMap = L.map("admin-preview-map").setView([lat, lon], 16);
        L.tileLayer("/api/tiles/osm-bright/{z}/{x}/{y}.png", {
          maxZoom: 20,
          attribution: "Powered by Geoapify | &copy; OpenStreetMap contributors",
        }).addTo(previewMap);
        previewMarker = L.marker([lat, lon]).addTo(previewMap);
      } else {
        previewMap.setView([lat, lon], 16);
        previewMarker.setLatLng([lat, lon]);
        previewMap.invalidateSize();
      }
    }, 250);
  }

  function getStatusBadge(status) {
    if (status === "approved") return '<span class="badge text-bg-success">Approved</span>';
    if (status === "rejected") return '<span class="badge text-bg-danger">Rejected</span>';
    return '<span class="badge text-bg-warning">Pending</span>';
  }

  function renderRequests(items) {
    if (!items || items.length === 0) {
      requestsList.innerHTML = `
        <div class="card control-card p-4 text-center text-muted small">
          No business location requests in this view.
        </div>`;
      return;
    }

    requestsList.innerHTML = items
      .map((req) => {
        const socials = req.socials || {};
        return `
          <div class="card control-card p-3" data-req-id="${req.id}">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
              <div>
                <div class="d-flex align-items-center gap-2">
                  <h3 class="h6 fw-bold mb-0">${escapeHtml(req.name)}</h3>
                  ${getStatusBadge(req.status)}
                  <span class="result-category-pill">${escapeHtml(req.category_label)}</span>
                </div>
                <div class="small text-muted mt-1">
                  Submitted by <strong>${escapeHtml(req.submitted_by_name || "User")}</strong>
                  (${escapeHtml(req.submitted_by_email || "")}) · ${escapeHtml(
          (req.created_at || "").slice(0, 19).replace("T", " ")
        )} UTC
                </div>
              </div>
              <div class="d-flex gap-2">
                <button type="button" class="btn btn-xs btn-soft-primary js-preview-pin">
                  <i class="bi bi-geo-alt me-1"></i>Preview Pin
                </button>
                <button type="button" class="btn btn-xs btn-outline-secondary js-enrich-req">
                  <i class="bi bi-magic me-1"></i>Scan Website
                </button>
              </div>
            </div>

            <div class="row g-2">
              <div class="col-md-4">
                <label class="form-label small fw-semibold mb-0">Business Name</label>
                <input type="text" class="form-control form-control-sm js-f-name" value="${escapeHtml(req.name)}" />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold mb-0">Address</label>
                <input type="text" class="form-control form-control-sm js-f-address" value="${escapeHtml(req.address)}" />
              </div>
              <div class="col-md-2">
                <label class="form-label small fw-semibold mb-0">Latitude</label>
                <input type="number" step="any" class="form-control form-control-sm js-f-lat" value="${req.lat}" />
              </div>
              <div class="col-md-2">
                <label class="form-label small fw-semibold mb-0">Longitude</label>
                <input type="number" step="any" class="form-control form-control-sm js-f-lon" value="${req.lon}" />
              </div>

              <div class="col-md-3">
                <label class="form-label small fw-semibold mb-0">Phone</label>
                <input type="text" class="form-control form-control-sm js-f-phone" value="${escapeHtml(req.phone || "")}" />
              </div>
              <div class="col-md-3">
                <label class="form-label small fw-semibold mb-0">Email</label>
                <input type="email" class="form-control form-control-sm js-f-email" value="${escapeHtml(req.email || "")}" />
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-0">Website</label>
                <input type="text" class="form-control form-control-sm js-f-website" value="${escapeHtml(req.website || "")}" />
              </div>

              <div class="col-md-4">
                <label class="form-label small fw-semibold mb-0">LinkedIn</label>
                <input type="text" class="form-control form-control-sm js-f-linkedin" value="${escapeHtml(socials.linkedin || "")}" />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold mb-0">Instagram</label>
                <input type="text" class="form-control form-control-sm js-f-instagram" value="${escapeHtml(socials.instagram || "")}" />
              </div>
              <div class="col-md-4">
                <label class="form-label small fw-semibold mb-0">Facebook</label>
                <input type="text" class="form-control form-control-sm js-f-facebook" value="${escapeHtml(socials.facebook || "")}" />
              </div>

              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-0">User Notes</label>
                <div class="small text-muted border rounded px-2 py-1 bg-light">${escapeHtml(req.notes || "None")}</div>
              </div>
              <div class="col-md-6">
                <label class="form-label small fw-semibold mb-0">Admin Note (Optional)</label>
                <input type="text" class="form-control form-control-sm js-f-admin-note" value="${escapeHtml(req.admin_note || "")}" placeholder="Reason or verification note..." />
              </div>
            </div>

            <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-3">
              <button type="button" class="btn btn-sm btn-outline-danger js-delete-req-btn">
                <i class="bi bi-trash me-1"></i>Delete
              </button>
              <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn btn-sm btn-outline-secondary js-reject-btn">
                  <i class="bi bi-x-circle me-1"></i>Reject
                </button>
                <button type="button" class="btn btn-sm btn-success js-approve-btn">
                  <i class="bi bi-check2-circle me-1"></i>Approve &amp; Add to Map
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    requestsList.querySelectorAll("[data-req-id]").forEach((card) => {
      const reqId = Number(card.dataset.reqId);

      card.querySelector(".js-preview-pin").addEventListener("click", () => {
        const name = card.querySelector(".js-f-name").value.trim();
        const lat = Number(card.querySelector(".js-f-lat").value);
        const lon = Number(card.querySelector(".js-f-lon").value);
        showPinPreview(name, lat, lon);
      });

      card.querySelector(".js-enrich-req").addEventListener("click", async () => {
        const website = card.querySelector(".js-f-website").value.trim();
        if (!website) {
          showFeedback("Enter a website URL first to scan contacts.", "warning");
          return;
        }
        const resp = await fetch(`/api/admin/requests/${reqId}/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ website }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          showFeedback(data.error || "Website scan failed.", "danger");
          return;
        }
        const sc = data.scraped || {};
        if (sc.emails?.length && !card.querySelector(".js-f-email").value.trim()) {
          card.querySelector(".js-f-email").value = sc.emails[0];
        }
        if (sc.phones?.length && !card.querySelector(".js-f-phone").value.trim()) {
          card.querySelector(".js-f-phone").value = sc.phones[0];
        }
        if (sc.socials?.linkedin?.url && !card.querySelector(".js-f-linkedin").value.trim()) {
          card.querySelector(".js-f-linkedin").value = sc.socials.linkedin.url;
        }
        if (sc.socials?.instagram?.url && !card.querySelector(".js-f-instagram").value.trim()) {
          card.querySelector(".js-f-instagram").value = sc.socials.instagram.url;
        }
        if (sc.socials?.facebook?.url && !card.querySelector(".js-f-facebook").value.trim()) {
          card.querySelector(".js-f-facebook").value = sc.socials.facebook.url;
        }
        showFeedback(
          sc.error
            ? `Website scan note: ${sc.error}`
            : `Scanned ${website} — filled available email/phone/socials into the form.`,
          sc.error ? "warning" : "success"
        );
      });

      card.querySelector(".js-approve-btn").addEventListener("click", async () => {
        const payload = {
          name: card.querySelector(".js-f-name").value.trim(),
          address: card.querySelector(".js-f-address").value.trim(),
          lat: Number(card.querySelector(".js-f-lat").value),
          lon: Number(card.querySelector(".js-f-lon").value),
          phone: card.querySelector(".js-f-phone").value.trim() || null,
          email: card.querySelector(".js-f-email").value.trim() || null,
          website: card.querySelector(".js-f-website").value.trim() || null,
          linkedin: card.querySelector(".js-f-linkedin").value.trim() || null,
          instagram: card.querySelector(".js-f-instagram").value.trim() || null,
          facebook: card.querySelector(".js-f-facebook").value.trim() || null,
          admin_note: card.querySelector(".js-f-admin-note").value.trim() || null,
        };
        const resp = await fetch(`/api/admin/requests/${reqId}/approve`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok) {
          showFeedback(data.error || "Could not approve request.", "danger");
          return;
        }
        showFeedback(`Approved "${payload.name}" — it is now live on the MapNera map!`, "success");
        await loadAdminRequests();
      });

      card.querySelector(".js-reject-btn").addEventListener("click", async () => {
        const adminNote = card.querySelector(".js-f-admin-note").value.trim();
        const resp = await fetch(`/api/admin/requests/${reqId}/reject`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ admin_note: adminNote }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          showFeedback(data.error || "Could not reject request.", "danger");
          return;
        }
        showFeedback("Request rejected.", "secondary");
        await loadAdminRequests();
      });

      card.querySelector(".js-delete-req-btn").addEventListener("click", async () => {
        const name = card.querySelector(".js-f-name").value.trim();
        if (!window.confirm(`Delete "${name}" and remove it from the map if published?`)) {
          return;
        }
        const resp = await fetch(`/api/admin/requests/${reqId}`, {
          method: "DELETE",
        });
        const data = await resp.json();
        if (!resp.ok) {
          showFeedback(data.error || "Could not delete request.", "danger");
          return;
        }
        showFeedback(`Deleted "${name}" and removed it from the map.`, "success");
        await loadAdminRequests();
      });
    });
  }

  function renderPublishedBusinesses(items) {
    if (!items || items.length === 0) {
      requestsList.innerHTML = `
        <div class="card control-card p-4 text-center text-muted small">
          No admin-added businesses are currently published on the map.
        </div>`;
      return;
    }

    requestsList.innerHTML = items
      .map((biz) => {
        const contact = biz.contact || {};
        const socials = Object.keys(biz.socials || {});
        return `
          <div class="card control-card p-3" data-place-id="${escapeHtml(biz.place_id)}">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
              <div>
                <div class="d-flex align-items-center gap-2">
                  <h3 class="h6 fw-bold mb-0">${escapeHtml(biz.name)}</h3>
                  <span class="verified-badge"><i class="bi bi-patch-check-fill"></i>Published</span>
                  <span class="result-category-pill">${escapeHtml(biz.category)}</span>
                </div>
                <div class="small text-muted mt-1">
                  <i class="bi bi-geo-alt me-1"></i>${escapeHtml(biz.address)} (${biz.lat}, ${biz.lon})
                </div>
                <div class="small text-secondary mt-1">
                  Phone: ${escapeHtml(contact.phone || "Not available")} |
                  Email: ${escapeHtml(contact.email || "Not available")} |
                  Website: ${escapeHtml(biz.website || "Not available")}
                  ${socials.length ? ` | Socials: ${escapeHtml(socials.join(", "))}` : ""}
                </div>
              </div>
              <div class="d-flex gap-2">
                <button type="button" class="btn btn-xs btn-soft-primary js-pub-preview">
                  <i class="bi bi-geo-alt me-1"></i>Preview Pin
                </button>
                <button type="button" class="btn btn-xs btn-outline-danger js-pub-delete">
                  <i class="bi bi-trash me-1"></i>Remove from Map
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    requestsList.querySelectorAll("[data-place-id]").forEach((card) => {
      const placeId = card.dataset.placeId;
      const biz = items.find((b) => b.place_id === placeId);
      if (!biz) return;

      card.querySelector(".js-pub-preview").addEventListener("click", () => {
        showPinPreview(biz.name, biz.lat, biz.lon);
      });

      card.querySelector(".js-pub-delete").addEventListener("click", async () => {
        if (!window.confirm(`Remove "${biz.name}" from the live map?`)) {
          return;
        }
        const resp = await fetch(`/api/admin/custom-businesses/${encodeURIComponent(placeId)}`, {
          method: "DELETE",
        });
        const data = await resp.json();
        if (!resp.ok) {
          showFeedback(data.error || "Could not remove location.", "danger");
          return;
        }
        showFeedback(`Removed "${biz.name}" from the live map.`, "success");
        await loadAdminRequests();
      });
    });
  }

  async function loadAdminRequests() {
    const endpoint =
      currentStatusFilter === "published"
        ? "/api/admin/custom-businesses"
        : `/api/admin/requests${
            currentStatusFilter ? `?status=${encodeURIComponent(currentStatusFilter)}` : ""
          }`;
    const resp = await fetch(endpoint);
    if (resp.status === 401 || resp.status === 403) {
      dashboardSection.classList.add("d-none");
      loginSection.classList.remove("d-none");
      adminLogoutBtn.classList.add("d-none");
      return;
    }
    const data = await resp.json();
    loginSection.classList.add("d-none");
    dashboardSection.classList.remove("d-none");
    adminLogoutBtn.classList.remove("d-none");

    const stats = data.stats || {};
    statPending.textContent = String(stats.pending || 0);
    statApproved.textContent = String(stats.approved || 0);
    statRejected.textContent = String(stats.rejected || 0);
    statPublished.textContent = String(stats.published || 0);

    if (currentStatusFilter === "published") {
      renderPublishedBusinesses(data.businesses || []);
    } else {
      renderRequests(data.requests || []);
    }
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.classList.add("d-none");
    const email = document.getElementById("admin-email").value.trim();
    const password = document.getElementById("admin-password").value;

    const resp = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      loginError.textContent = data.error || "Invalid credentials.";
      loginError.classList.remove("d-none");
      return;
    }
    if (data.user?.role !== "admin") {
      loginError.textContent = "This account does not have admin privileges.";
      loginError.classList.remove("d-none");
      return;
    }
    await loadAdminRequests();
  });

  adminLogoutBtn.addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    await loadAdminRequests();
  });

  adminRefreshBtn.addEventListener("click", loadAdminRequests);

  const addDirectBtn = document.getElementById("admin-add-direct-btn");
  const addModalEl = document.getElementById("admin-add-modal");
  const addForm = document.getElementById("admin-add-form");
  const addErr = document.getElementById("adm-add-error");
  const addLocateBtn = document.getElementById("adm-add-locate-btn");
  if (addDirectBtn && addModalEl && addForm) {
    const addModal = new bootstrap.Modal(addModalEl);
    addDirectBtn.addEventListener("click", () => {
      addErr.classList.add("d-none");
      addModal.show();
    });
    addLocateBtn.addEventListener("click", async () => {
      const addr = document.getElementById("adm-add-address").value.trim();
      if (!addr) return;
      const resp = await fetch(`/api/geocode-address?q=${encodeURIComponent(addr)}`);
      const data = await resp.json();
      if (!resp.ok) {
        addErr.textContent = data.error || "Could not locate address.";
        addErr.classList.remove("d-none");
        return;
      }
      document.getElementById("adm-add-lat").value = Number(data.lat).toFixed(6);
      document.getElementById("adm-add-lon").value = Number(data.lon).toFixed(6);
    });
    addForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      addErr.classList.add("d-none");
      const payload = {
        name: document.getElementById("adm-add-name").value.trim(),
        category_key: document.getElementById("adm-add-category").value,
        address: document.getElementById("adm-add-address").value.trim(),
        lat: Number(document.getElementById("adm-add-lat").value),
        lon: Number(document.getElementById("adm-add-lon").value),
        phone: document.getElementById("adm-add-phone").value.trim() || null,
        email: document.getElementById("adm-add-email").value.trim() || null,
        website: document.getElementById("adm-add-website").value.trim() || null,
        linkedin: document.getElementById("adm-add-linkedin").value.trim() || null,
        instagram: document.getElementById("adm-add-instagram").value.trim() || null,
        facebook: document.getElementById("adm-add-facebook").value.trim() || null,
      };
      const resp = await fetch("/api/admin/custom-businesses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok) {
        addErr.textContent = data.error || "Failed to publish location.";
        addErr.classList.remove("d-none");
        return;
      }
      addForm.reset();
      addModal.hide();
      showFeedback(`Published "${payload.name}" directly to the live map for all users!`, "success");
      await loadAdminRequests();
    });
  }

  statusTabs.querySelectorAll(".filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      statusTabs.querySelectorAll(".filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      currentStatusFilter = chip.dataset.status || "";
      loadAdminRequests();
    });
  });

  loadAdminRequests();
})();
