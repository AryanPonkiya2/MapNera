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
              <div class="d-flex flex-wrap gap-2">
                <button type="button" class="btn btn-xs btn-soft-primary js-pub-preview">
                  <i class="bi bi-geo-alt me-1"></i>Preview Pin
                </button>
                <button type="button" class="btn btn-xs btn-outline-primary js-pub-edit">
                  <i class="bi bi-pencil-square me-1"></i>Edit Contacts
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

      card.querySelector(".js-pub-edit").addEventListener("click", () => {
        openEditContactsModal(biz);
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

  const companySearchBar = document.getElementById("admin-company-search-bar");
  const companySearchForm = document.getElementById("adm-company-search-form");
  const companyQueryInput = document.getElementById("adm-company-query");
  const companyLocationInput = document.getElementById("adm-company-location");
  const companySavedBtn = document.getElementById("adm-company-saved-btn");
  const companySearchBtn = document.getElementById("adm-company-search-btn");

  const editContactsModalEl = document.getElementById("admin-edit-contacts-modal");
  const editContactsModal = editContactsModalEl ? new bootstrap.Modal(editContactsModalEl) : null;
  const editContactsForm = document.getElementById("admin-edit-contacts-form");
  const editContactsErr = document.getElementById("adm-edit-error");
  const editTitleEl = document.getElementById("adm-edit-title");
  const editSubtitleEl = document.getElementById("adm-edit-subtitle");
  const editPhoneEl = document.getElementById("adm-edit-phone");
  const editEmailEl = document.getElementById("adm-edit-email");
  const editWebsiteEl = document.getElementById("adm-edit-website");
  const editHoursEl = document.getElementById("adm-edit-hours");
  const editLinkedinEl = document.getElementById("adm-edit-linkedin");
  const editInstagramEl = document.getElementById("adm-edit-instagram");
  const editFacebookEl = document.getElementById("adm-edit-facebook");
  const editTwitterEl = document.getElementById("adm-edit-twitter");
  const editYoutubeEl = document.getElementById("adm-edit-youtube");
  const editScanBtn = document.getElementById("adm-edit-scan-btn");
  const editClearBtn = document.getElementById("adm-edit-clear-btn");
  const editRevertBtn = document.getElementById("adm-edit-revert-btn");

  let activeEditCompany = null;
  let lastSearchedCompanies = [];

  function extractSocialUrl(socials, plat) {
    if (!socials || !socials[plat]) return "";
    const val = socials[plat];
    return typeof val === "string" ? val : val.url || "";
  }

  function populateEditContactsForm(biz, hasOverride) {
    const contact = biz.contact || {};
    const socials = biz.socials || {};
    editTitleEl.textContent = `Edit Contacts — ${biz.name || "Company"}`;
    editSubtitleEl.textContent = biz.address || biz.place_id || "";
    editPhoneEl.value = contact.phone || biz.phone || "";
    editEmailEl.value = contact.email || biz.email || "";
    editWebsiteEl.value = biz.website || "";
    editHoursEl.value = biz.opening_hours || "";
    editLinkedinEl.value = extractSocialUrl(socials, "linkedin");
    editInstagramEl.value = extractSocialUrl(socials, "instagram");
    editFacebookEl.value = extractSocialUrl(socials, "facebook");
    editTwitterEl.value = extractSocialUrl(socials, "twitter");
    editYoutubeEl.value = extractSocialUrl(socials, "youtube");
    if (editRevertBtn) {
      editRevertBtn.classList.toggle("d-none", !hasOverride || Boolean(biz.verified_custom));
    }
  }

  async function openEditContactsModal(seedBiz) {
    if (!editContactsModal || !seedBiz?.place_id) return;
    editContactsErr.classList.add("d-none");
    activeEditCompany = { ...seedBiz };
    populateEditContactsForm(seedBiz, Boolean(seedBiz.admin_edited));
    editContactsModal.show();

    try {
      const resp = await fetch(`/api/admin/company-contacts/${encodeURIComponent(seedBiz.place_id)}`);
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.business && activeEditCompany?.place_id === seedBiz.place_id) {
        activeEditCompany = data.business;
        populateEditContactsForm(data.business, Boolean(data.has_override));
      }
    } catch (_) {
      // Keep seed fields populated if enrichment request fails transiently.
    }
  }

  function renderCompanyDirectory(items, headingText = "") {
    if (!items || items.length === 0) {
      requestsList.innerHTML = `
        <div class="card control-card p-4 text-center text-muted small">
          No matching companies found. Enter an area or company name above and click <strong>Search Companies</strong>.
        </div>`;
      return;
    }

    const headerHtml = headingText
      ? `<div class="small text-muted fw-semibold px-1">${escapeHtml(headingText)} (${items.length})</div>`
      : "";

    requestsList.innerHTML =
      headerHtml +
      items
        .map((biz) => {
          const contact = biz.contact || {};
          const phone = contact.phone || biz.phone;
          const email = contact.email || biz.email;
          const socials = Object.keys(biz.socials || {});
          const badges = [];
          if (biz.admin_edited) {
            badges.push('<span class="badge text-bg-info"><i class="bi bi-pencil-fill me-1"></i>Admin Edited</span>');
          }
          if (biz.verified_custom) {
            badges.push('<span class="verified-badge"><i class="bi bi-patch-check-fill"></i>Published</span>');
          }
          const hasCoords = biz.lat !== null && biz.lat !== undefined && (biz.lon !== undefined || biz.lng !== undefined);
          return `
            <div class="card control-card p-3" data-company-id="${escapeHtml(biz.place_id)}">
              <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
                <div class="flex-grow-1">
                  <div class="d-flex flex-wrap align-items-center gap-2">
                    <h3 class="h6 fw-bold mb-0">${escapeHtml(biz.name)}</h3>
                    ${badges.join("")}
                    <span class="result-category-pill">${escapeHtml(biz.category || "Business")}</span>
                  </div>
                  <div class="small text-muted mt-1">
                    <i class="bi bi-geo-alt me-1"></i>${escapeHtml(biz.address || "Address unavailable")}
                  </div>
                  <div class="small text-secondary mt-1">
                    <strong>Phone:</strong> ${escapeHtml(phone || "Not available")} &middot;
                    <strong>Email:</strong> ${escapeHtml(email || "Not available")} &middot;
                    <strong>Website:</strong> ${escapeHtml(biz.website || "Not available")}
                    ${socials.length ? ` &middot; <strong>Socials:</strong> ${escapeHtml(socials.join(", "))}` : ""}
                  </div>
                </div>
                <div class="d-flex flex-wrap gap-2">
                  ${
                    hasCoords
                      ? '<button type="button" class="btn btn-xs btn-soft-primary js-co-preview"><i class="bi bi-geo-alt me-1"></i>Preview Pin</button>'
                      : ""
                  }
                  <button type="button" class="btn btn-xs btn-primary js-co-edit">
                    <i class="bi bi-pencil-square me-1"></i>Add / Edit Contacts
                  </button>
                  <button type="button" class="btn btn-xs btn-outline-danger js-co-clear">
                    <i class="bi bi-trash me-1"></i>Remove Contacts
                  </button>
                  ${
                    biz.admin_edited && !biz.verified_custom
                      ? '<button type="button" class="btn btn-xs btn-outline-secondary js-co-revert"><i class="bi bi-arrow-counterclockwise me-1"></i>Revert</button>'
                      : ""
                  }
                </div>
              </div>
            </div>
          `;
        })
        .join("");

    requestsList.querySelectorAll("[data-company-id]").forEach((card) => {
      const placeId = card.dataset.companyId;
      const biz = items.find((b) => b.place_id === placeId);
      if (!biz) return;

      const prevBtn = card.querySelector(".js-co-preview");
      if (prevBtn) {
        prevBtn.addEventListener("click", () => {
          showPinPreview(biz.name, biz.lat, biz.lon ?? biz.lng);
        });
      }

      card.querySelector(".js-co-edit").addEventListener("click", () => {
        openEditContactsModal(biz);
      });

      card.querySelector(".js-co-clear").addEventListener("click", async () => {
        if (!window.confirm(`Remove all contact details (phone, email, website, socials, hours) for "${biz.name}"?`)) {
          return;
        }
        await saveCompanyContactPayload(biz, {
          name: biz.name,
          category: biz.category,
          address: biz.address,
          lat: biz.lat,
          lon: biz.lon ?? biz.lng,
          phone: null,
          email: null,
          website: null,
          opening_hours: null,
          socials: {},
        }, `Removed all contact details for "${biz.name}".`);
      });

      const revertBtn = card.querySelector(".js-co-revert");
      if (revertBtn) {
        revertBtn.addEventListener("click", async () => {
          if (!window.confirm(`Revert "${biz.name}" back to original Geoapify / scraped contact data?`)) {
            return;
          }
          await revertCompanyContacts(biz);
        });
      }
    });
  }

  async function saveCompanyContactPayload(biz, payload, successMessage) {
    const resp = await fetch(`/api/admin/company-contacts/${encodeURIComponent(biz.place_id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) {
      if (editContactsErr && editContactsModalEl?.classList.contains("show")) {
        editContactsErr.textContent = data.error || "Could not update company contacts.";
        editContactsErr.classList.remove("d-none");
      } else {
        showFeedback(data.error || "Could not update company contacts.", "danger");
      }
      return false;
    }
    if (editContactsModal && editContactsModalEl?.classList.contains("show")) {
      editContactsModal.hide();
    }
    showFeedback(successMessage || `Updated contact details for "${biz.name}".`, "success");
    await refreshActiveCompanyView();
    return true;
  }

  async function revertCompanyContacts(biz) {
    const resp = await fetch(`/api/admin/company-contacts/${encodeURIComponent(biz.place_id)}`, {
      method: "DELETE",
    });
    const data = await resp.json();
    if (!resp.ok) {
      showFeedback(data.error || "Could not revert contact details.", "danger");
      return;
    }
    if (editContactsModal && editContactsModalEl?.classList.contains("show")) {
      editContactsModal.hide();
    }
    showFeedback(`Reverted "${biz.name}" to original auto-fetched contacts.`, "info");
    await refreshActiveCompanyView();
  }

  async function searchCompaniesInAdmin(useSavedOnly = false) {
    const q = useSavedOnly ? "" : (companyQueryInput?.value.trim() || "");
    const loc = useSavedOnly ? "" : (companyLocationInput?.value.trim() || "");
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (loc) params.set("location", loc);

    if (companySearchBtn) {
      companySearchBtn.disabled = true;
      companySearchBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Searching...';
    }
    try {
      const resp = await fetch(`/api/admin/companies/search?${params.toString()}`);
      if (resp.status === 401 || resp.status === 403) {
        dashboardSection.classList.add("d-none");
        loginSection.classList.remove("d-none");
        adminLogoutBtn.classList.add("d-none");
        return;
      }
      const data = await resp.json();
      if (!resp.ok) {
        showFeedback(data.error || "Could not search companies.", "danger");
        return;
      }
      const stats = data.stats || {};
      statPending.textContent = String(stats.pending || 0);
      statApproved.textContent = String(stats.approved || 0);
      statRejected.textContent = String(stats.rejected || 0);
      statPublished.textContent = String(stats.published || 0);

      lastSearchedCompanies = data.businesses || [];
      const title = loc ? `Companies in ${loc}${q ? ` matching "${q}"` : ""}` : "Saved & Cached Companies";
      renderCompanyDirectory(lastSearchedCompanies, title);
    } finally {
      if (companySearchBtn) {
        companySearchBtn.disabled = false;
        companySearchBtn.innerHTML = '<i class="bi bi-search me-1"></i>Search Companies';
      }
    }
  }

  async function refreshActiveCompanyView() {
    if (currentStatusFilter === "contacts") {
      await searchCompaniesInAdmin(!lastSearchedCompanies.length && !companyLocationInput?.value.trim());
    } else {
      await loadAdminRequests();
    }
  }

  async function loadAdminRequests() {
    if (companySearchBar) {
      companySearchBar.classList.toggle("d-none", currentStatusFilter !== "contacts");
    }
    if (currentStatusFilter === "contacts") {
      await searchCompaniesInAdmin(false);
      return;
    }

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

  if (companySearchForm) {
    companySearchForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      await searchCompaniesInAdmin(false);
    });
  }

  if (companySavedBtn) {
    companySavedBtn.addEventListener("click", async () => {
      if (companyQueryInput) companyQueryInput.value = "";
      await searchCompaniesInAdmin(true);
    });
  }

  if (editScanBtn) {
    editScanBtn.addEventListener("click", async () => {
      const website = editWebsiteEl.value.trim();
      if (!website) {
        editContactsErr.textContent = "Enter an official website URL first to scan contacts.";
        editContactsErr.classList.remove("d-none");
        return;
      }
      editContactsErr.classList.add("d-none");
      editScanBtn.disabled = true;
      try {
        const resp = await fetch("/api/admin/scrape-website", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ website }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          editContactsErr.textContent = data.error || "Website scan failed.";
          editContactsErr.classList.remove("d-none");
          return;
        }
        const sc = data.scraped || {};
        if (sc.emails?.length && !editEmailEl.value.trim()) editEmailEl.value = sc.emails[0];
        if (sc.phones?.length && !editPhoneEl.value.trim()) editPhoneEl.value = sc.phones[0];
        if (sc.socials?.linkedin?.url && !editLinkedinEl.value.trim()) editLinkedinEl.value = sc.socials.linkedin.url;
        if (sc.socials?.instagram?.url && !editInstagramEl.value.trim()) editInstagramEl.value = sc.socials.instagram.url;
        if (sc.socials?.facebook?.url && !editFacebookEl.value.trim()) editFacebookEl.value = sc.socials.facebook.url;
        if (sc.socials?.twitter?.url && !editTwitterEl.value.trim()) editTwitterEl.value = sc.socials.twitter.url;
        if (sc.socials?.youtube?.url && !editYoutubeEl.value.trim()) editYoutubeEl.value = sc.socials.youtube.url;
      } finally {
        editScanBtn.disabled = false;
      }
    });
  }

  if (editContactsForm) {
    editContactsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!activeEditCompany) return;
      editContactsErr.classList.add("d-none");
      const payload = {
        name: activeEditCompany.name,
        category: activeEditCompany.category,
        address: activeEditCompany.address,
        lat: activeEditCompany.lat,
        lon: activeEditCompany.lon ?? activeEditCompany.lng,
        phone: editPhoneEl.value.trim() || null,
        email: editEmailEl.value.trim() || null,
        website: editWebsiteEl.value.trim() || null,
        opening_hours: editHoursEl.value.trim() || null,
        linkedin: editLinkedinEl.value.trim() || null,
        instagram: editInstagramEl.value.trim() || null,
        facebook: editFacebookEl.value.trim() || null,
        twitter: editTwitterEl.value.trim() || null,
        youtube: editYoutubeEl.value.trim() || null,
      };
      await saveCompanyContactPayload(
        activeEditCompany,
        payload,
        `Saved updated contact details for "${activeEditCompany.name}" (live for all users).`
      );
    });
  }

  if (editClearBtn) {
    editClearBtn.addEventListener("click", async () => {
      if (!activeEditCompany) return;
      if (!window.confirm(`Remove all contact details for "${activeEditCompany.name}"?`)) {
        return;
      }
      await saveCompanyContactPayload(
        activeEditCompany,
        {
          name: activeEditCompany.name,
          category: activeEditCompany.category,
          address: activeEditCompany.address,
          lat: activeEditCompany.lat,
          lon: activeEditCompany.lon ?? activeEditCompany.lng,
          phone: null,
          email: null,
          website: null,
          opening_hours: null,
          socials: {},
        },
        `Removed all contact details for "${activeEditCompany.name}".`
      );
    });
  }

  if (editRevertBtn) {
    editRevertBtn.addEventListener("click", async () => {
      if (!activeEditCompany) return;
      if (!window.confirm(`Revert "${activeEditCompany.name}" back to original Geoapify / scraped contact data?`)) {
        return;
      }
      await revertCompanyContacts(activeEditCompany);
    });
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
