const ITEMS_KEY = "iu_lf_items_v1";
const CLAIMS_KEY = "iu_lf_claims_v1";

let itemStore = [];
let claimStore = [];
let adminItemStore = [];
let adminClaimStore = [];
let adminAuthenticated = false;

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function apiRequest(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return response.json();
}

function loadItems() {
  return itemStore;
}

function loadClaims() {
  return claimStore;
}

async function refreshPublicData() {
  const data = await apiRequest("/api/data");
  itemStore = data.items;
  claimStore = data.claims;
}

async function refreshAdminData() {
  const data = await apiRequest("/api/admin/data");
  adminItemStore = data.items;
  adminClaimStore = data.claims;
}

function setAdminView(authenticated) {
  adminAuthenticated = authenticated;
  document.getElementById("adminLoginView").classList.toggle("hidden", authenticated);
  document.getElementById("adminPanel").classList.toggle("hidden", !authenticated);
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showAlert(id, message, type) {
  const el = document.getElementById(id);
  el.textContent = message;
  el.className = `alert alert-${type}`;
  setTimeout(() => {
    el.classList.add("hidden");
  }, 4500);
}

// Navigation
function showSection(sectionId) {
  document.querySelectorAll(".section").forEach((sec) => {
    sec.classList.toggle("active-section", sec.id === sectionId);
  });
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.nav === sectionId);
  });
  document.getElementById("mainNav").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Image Preview Helper (Base64 via FileReader)
function setupImagePreview(inputId, wrapId, imgId) {
  const input = document.getElementById(inputId);
  const wrap = document.getElementById(wrapId);
  const img = document.getElementById(imgId);

  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) {
      wrap.classList.add("hidden");
      img.src = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      img.src = e.target.result;
      wrap.classList.remove("hidden");
    };
    reader.readAsDataURL(file);
  });
}

// Card Template (hides private contact info)
function renderItemCard(item) {
  const thumb = item.image
    ? `<img src="${item.image}" alt="${escapeHTML(item.name)}" class="item-thumb" />`
    : `<div class="item-thumb">${escapeHTML(item.category)}</div>`;

  const typeBadge = item.type === "Lost" ? "badge-lost" : "badge-found";
  const statusBadge = item.status === "Returned" ? "badge-returned" : "badge-active";

  return `
    <article class="item-card">
      ${thumb}
      <div class="item-body">
        <div class="badge-row">
          <span class="badge ${typeBadge}">${escapeHTML(item.type)}</span>
          <span class="badge ${statusBadge}">${escapeHTML(item.status)}</span>
        </div>
        <h3 class="item-title">${escapeHTML(item.name)}</h3>
        <p class="item-meta">${escapeHTML(item.location)} &bull; ${escapeHTML(item.date)}</p>
        <p class="item-desc">${escapeHTML(item.description)}</p>
        <div class="item-actions">
          <button class="btn btn-primary btn-sm" onclick="openItemModal('${item.id}')">View Details</button>
        </div>
      </div>
    </article>
  `;
}

// Item Details Modal
window.openItemModal = function (itemId) {
  const item = loadItems().find((i) => i.id === itemId);
  if (!item) return;

  const imgHTML = item.image
    ? `<img src="${item.image}" alt="${escapeHTML(item.name)}" class="modal-img" />`
    : "";

  const claimBtn =
    item.status === "Active"
      ? `<button class="btn btn-primary" onclick="startClaim('${item.id}')">Claim This Item</button>`
      : `<span class="badge badge-returned">Already Returned</span>`;

  document.getElementById("modalContent").innerHTML = `
    ${imgHTML}
    <div class="badge-row" style="margin-bottom:0.6rem;">
      <span class="badge ${item.type === "Lost" ? "badge-lost" : "badge-found"}">${escapeHTML(item.type)}</span>
      <span class="badge ${item.status === "Returned" ? "badge-returned" : "badge-active"}">${escapeHTML(item.status)}</span>
    </div>
    <h2 style="color:var(--iu-dark);margin-bottom:0.4rem;">${escapeHTML(item.name)}</h2>
    <p class="item-meta" style="margin-bottom:0.8rem;">
      <strong>ID:</strong> ${escapeHTML(item.id)} &bull;
      <strong>Category:</strong> ${escapeHTML(item.category)} &bull;
      <strong>Location:</strong> ${escapeHTML(item.location)} &bull;
      <strong>Date:</strong> ${escapeHTML(item.date)}
    </p>
    <p style="margin-bottom:0.5rem;">${escapeHTML(item.description)}</p>
    <p class="privacy-note">
      <strong>Privacy Notice:</strong> Reported by ${escapeHTML(item.reporter)}. Personal contact details are hidden from public view and verified only by the Campus Administrator.
    </p>
    ${claimBtn}
  `;
  document.getElementById("itemModal").classList.remove("hidden");
};

window.startClaim = function (itemId) {
  document.getElementById("itemModal").classList.add("hidden");
  showSection("claims");
  document.getElementById("claimItemId").value = itemId;
};

// Render All Views
function renderAll() {
  const items = loadItems();
  const claims = loadClaims();

  // Stats
  document.getElementById("statTotal").textContent = items.length;
  document.getElementById("statLost").textContent = items.filter((i) => i.type === "Lost" && i.status === "Active").length;
  document.getElementById("statFound").textContent = items.filter((i) => i.type === "Found" && i.status === "Active").length;
  document.getElementById("statReturned").textContent = items.filter((i) => i.status === "Returned").length;

  // Recent Items (latest 3)
  document.getElementById("recentItemsGrid").innerHTML = items.slice(0, 3).map(renderItemCard).join("");

  // Filtered Browse Grid
  renderBrowseItems();

  // Claim Dropdown (Active items only)
  const activeItems = items.filter((i) => i.status === "Active");
  const select = document.getElementById("claimItemId");
  select.innerHTML = activeItems.length
    ? `<option value="">-- Select an item --</option>` +
      activeItems.map((i) => `<option value="${i.id}">${escapeHTML(i.id)} - ${escapeHTML(i.name)} (${escapeHTML(i.type)})</option>`).join("")
    : `<option value="">No active items available</option>`;

  // Claim Status Tracker
  document.getElementById("claimTrackerBody").innerHTML = claims.length
    ? claims
        .map(
          (c) => `
      <tr>
        <td>${escapeHTML(c.id)}</td>
        <td>${escapeHTML(c.itemName)}</td>
        <td>${escapeHTML(c.claimantName)}</td>
        <td><span class="badge badge-${c.status.toLowerCase()}">${escapeHTML(c.status)}</span></td>
      </tr>
    `
        )
        .join("")
    : `<tr><td colspan="4" style="text-align:center;color:var(--muted);">No claims submitted yet.</td></tr>`;

  // Admin Claims Table
  document.getElementById("adminClaimsBody").innerHTML = adminClaimStore.length
    ? adminClaimStore
        .map(
          (c) => `
      <tr>
        <td>${escapeHTML(c.id)}</td>
        <td>${escapeHTML(c.itemName)}<br><small>${escapeHTML(c.itemId)}</small></td>
        <td>${escapeHTML(c.claimantName)}<br><small>${escapeHTML(c.claimantContact)}</small></td>
        <td>${escapeHTML(c.proof)}</td>
        <td><span class="badge badge-${c.status.toLowerCase()}">${escapeHTML(c.status)}</span></td>
        <td>
          <div class="action-stack">
            <button class="btn btn-primary btn-sm" onclick="updateClaimStatus('${c.id}','Approved')">Approve</button>
            <button class="btn btn-danger btn-sm" onclick="updateClaimStatus('${c.id}','Rejected')">Reject</button>
            <button class="btn btn-success btn-sm" onclick="updateClaimStatus('${c.id}','Returned')">Mark Returned</button>
          </div>
        </td>
      </tr>
    `
        )
        .join("")
    : `<tr><td colspan="6" style="text-align:center;color:var(--muted);">No claims to review.</td></tr>`;

  // Admin Items Table
  document.getElementById("adminItemsBody").innerHTML = adminItemStore.length
    ? adminItemStore
        .map(
          (i) => `
      <tr>
        <td>${escapeHTML(i.id)}</td>
        <td>${escapeHTML(i.name)}<br><small>${escapeHTML(i.category)}</small></td>
        <td><span class="badge ${i.type === "Lost" ? "badge-lost" : "badge-found"}">${escapeHTML(i.type)}</span></td>
        <td>${escapeHTML(i.location)}<br><small>${escapeHTML(i.date)}</small></td>
        <td>${escapeHTML(i.reporter)}<br><small>${escapeHTML(i.contact)}</small></td>
        <td><span class="badge ${i.status === "Returned" ? "badge-returned" : "badge-active"}">${escapeHTML(i.status)}</span></td>
        <td>
          <div class="action-stack">
            <button class="btn btn-danger btn-sm" onclick="deleteItem('${i.id}')">Delete</button>
          </div>
        </td>
      </tr>
    `
        )
        .join("")
    : `<tr><td colspan="7" style="text-align:center;color:var(--muted);">No items in storage.</td></tr>`;
}

function renderBrowseItems() {
  const kw = document.getElementById("filterKeyword").value.trim().toLowerCase();
  const type = document.getElementById("filterType").value;
  const cat = document.getElementById("filterCategory").value;
  const loc = document.getElementById("filterLocation").value;
  const status = document.getElementById("filterStatus").value;

  const filtered = loadItems().filter((item) => {
    const matchKw =
      !kw ||
      item.name.toLowerCase().includes(kw) ||
      item.description.toLowerCase().includes(kw) ||
      item.id.toLowerCase().includes(kw);
    return (
      matchKw &&
      (!type || item.type === type) &&
      (!cat || item.category === cat) &&
      (!loc || item.location === loc) &&
      (!status || item.status === status)
    );
  });

  const grid = document.getElementById("browseItemsGrid");
  const empty = document.getElementById("noResultsState");
  if (filtered.length) {
    grid.innerHTML = filtered.map(renderItemCard).join("");
    empty.classList.add("hidden");
  } else {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
  }
}

// Report Submission Handler (Lost & Found)
async function handleReportSubmit(e, type) {
  e.preventDefault();
  const prefix = type === "Lost" ? "lost" : "found";
  const alertId = `${prefix}Alert`;

  const name = document.getElementById(`${prefix}Name`).value.trim();
  const category = document.getElementById(`${prefix}Category`).value;
  const location = document.getElementById(`${prefix}Location`).value;
  const date = document.getElementById(`${prefix}Date`).value;
  const description = document.getElementById(`${prefix}Description`).value.trim();
  const reporter = document.getElementById(`${prefix}Reporter`).value.trim();
  const contact = document.getElementById(`${prefix}Contact`).value.trim();
  const previewImg = document.getElementById(`${prefix}PreviewImg`);
  const image = previewImg.src && !document.getElementById(`${prefix}PreviewWrap`).classList.contains("hidden") ? previewImg.src : "";

  if (!name || !category || !location || !date || !description || !reporter || !contact) {
    showAlert(alertId, "Please fill in all required fields marked with *.", "error");
    return;
  }

  if (date > getTodayISO()) {
    showAlert(alertId, "Date cannot be in the future. Please select today or an earlier date.", "error");
    return;
  }

  const newItem = {
    type,
    name,
    category,
    location,
    date,
    description,
    reporter,
    contact,
    image,
  };

  try {
    const data = await apiRequest("/api/items", {
      method: "POST",
      body: JSON.stringify(newItem)
    });
    itemStore = data.items;
    claimStore = data.claims;
    newItem.id = data.createdId;
    if (adminAuthenticated) await refreshAdminData();
  } catch (error) {
    showAlert(alertId, `Could not save report: ${error.message}`, "error");
    return;
  }
  e.target.reset();
  document.getElementById(`${prefix}PreviewWrap`).classList.add("hidden");
  previewImg.src = "";

  showAlert(alertId, `${type} item reported successfully! Reference ID: ${newItem.id}`, "success");
  renderAll();
}

// Admin Actions
window.updateClaimStatus = async function (claimId, newStatus) {
  try {
    const data = await apiRequest(`/api/admin/claims/${encodeURIComponent(claimId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: newStatus })
    });
    adminItemStore = data.items;
    adminClaimStore = data.claims;
    await refreshPublicData();
  } catch (error) {
    window.alert(`Could not update claim: ${error.message}`);
    return;
  }
  renderAll();
};

window.deleteItem = async function (itemId) {
  if (!confirm(`Delete item ${itemId}?`)) return;
  try {
    const data = await apiRequest(`/api/admin/items/${encodeURIComponent(itemId)}`, {
      method: "DELETE"
    });
    adminItemStore = data.items;
    adminClaimStore = data.claims;
    await refreshPublicData();
  } catch (error) {
    window.alert(`Could not delete item: ${error.message}`);
    return;
  }
  renderAll();
};

// Initialize App
document.addEventListener("DOMContentLoaded", async () => {
  const today = getTodayISO();
  document.getElementById("lostDate").max = today;
  document.getElementById("foundDate").max = today;

  // Navigation Links & Buttons
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      showSection(el.dataset.nav);
    });
  });

  document.getElementById("menuToggle").addEventListener("click", () => {
    document.getElementById("mainNav").classList.toggle("open");
  });

  // Hero Search
  document.getElementById("heroSearchBtn").addEventListener("click", () => {
    document.getElementById("filterKeyword").value = document.getElementById("heroSearchInput").value;
    showSection("browse");
    renderBrowseItems();
  });

  // Category Shortcuts
  document.querySelectorAll(".cat-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("filterCategory").value = btn.dataset.category;
      showSection("browse");
      renderBrowseItems();
    });
  });

  // Filters
  ["filterKeyword", "filterType", "filterCategory", "filterLocation", "filterStatus"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderBrowseItems);
    document.getElementById(id).addEventListener("change", renderBrowseItems);
  });

  document.getElementById("resetFiltersBtn").addEventListener("click", () => {
    ["filterKeyword", "filterType", "filterCategory", "filterLocation", "filterStatus"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    renderBrowseItems();
  });

  // Forms & Previews
  setupImagePreview("lostImage", "lostPreviewWrap", "lostPreviewImg");
  setupImagePreview("foundImage", "foundPreviewWrap", "foundPreviewImg");
  document.getElementById("lostForm").addEventListener("submit", (e) => handleReportSubmit(e, "Lost"));
  document.getElementById("foundForm").addEventListener("submit", (e) => handleReportSubmit(e, "Found"));

  document.getElementById("claimForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const itemId = document.getElementById("claimItemId").value;
    const claimantName = document.getElementById("claimantName").value.trim();
    const claimantContact = document.getElementById("claimantContact").value.trim();
    const proof = document.getElementById("claimProof").value.trim();

    if (!itemId || !claimantName || !claimantContact || !proof) {
      showAlert("claimAlert", "Please fill in all claim request fields.", "error");
      return;
    }

    try {
      const data = await apiRequest("/api/claims", {
        method: "POST",
        body: JSON.stringify({ itemId, claimantName, claimantContact, proof })
      });
      itemStore = data.items;
      claimStore = data.claims;
      if (adminAuthenticated) await refreshAdminData();
    } catch (error) {
      showAlert("claimAlert", `Could not submit claim: ${error.message}`, "error");
      return;
    }
    e.target.reset();
    showAlert("claimAlert", "Claim request submitted! Status is now Pending Admin Review.", "success");
    renderAll();
  });

  // Modal Close
  document.getElementById("closeModalBtn").addEventListener("click", () => {
    document.getElementById("itemModal").classList.add("hidden");
  });
  document.getElementById("itemModal").addEventListener("click", (e) => {
    if (e.target.id === "itemModal") {
      document.getElementById("itemModal").classList.add("hidden");
    }
  });

  // Admin Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
    });
  });

  // Reset Demo Data
  document.getElementById("resetDemoBtn").addEventListener("click", async () => {
    try {
      const data = await apiRequest("/api/admin/reset", {
        method: "POST",
        body: JSON.stringify({})
      });
      adminItemStore = data.items;
      adminClaimStore = data.claims;
      await refreshPublicData();
    } catch (error) {
      window.alert(`Could not reset demo data: ${error.message}`);
      return;
    }
    renderAll();
  });

  document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("adminLoginError");
    errorEl.classList.add("hidden");
    try {
      const login = await apiRequest("/api/login", {
        method: "POST",
        body: JSON.stringify({ password: document.getElementById("adminPassword").value })
      });
      if (login.legacyMigrationPending) {
        const existingData = await apiRequest("/api/admin/data");
        const oldItems = localStorage.getItem(ITEMS_KEY);
        const oldClaims = localStorage.getItem(CLAIMS_KEY);
        const migration = oldItems || oldClaims
          ? {
              items: oldItems ? JSON.parse(oldItems) : existingData.items,
              claims: oldClaims ? JSON.parse(oldClaims) : existingData.claims
            }
          : {};
        const migrated = await apiRequest("/api/admin/migrate", {
          method: "POST",
          body: JSON.stringify(migration)
        });
        adminItemStore = migrated.items;
        adminClaimStore = migrated.claims;
        localStorage.removeItem(ITEMS_KEY);
        localStorage.removeItem(CLAIMS_KEY);
        await refreshPublicData();
      } else {
        await refreshAdminData();
      }
      document.getElementById("adminPassword").value = "";
      setAdminView(true);
      renderAll();
    } catch (error) {
      errorEl.textContent = error.message;
      errorEl.classList.remove("hidden");
    }
  });

  document.getElementById("adminLogoutBtn").addEventListener("click", async () => {
    try {
      await apiRequest("/api/logout", { method: "POST", body: JSON.stringify({}) });
    } catch (error) {
      window.alert(`Could not log out: ${error.message}`);
    }
    adminItemStore = [];
    adminClaimStore = [];
    setAdminView(false);
    renderAll();
  });

  setAdminView(false);
  try {
    await refreshPublicData();
    const session = await apiRequest("/api/session");
    if (session.authenticated) {
      await refreshAdminData();
      setAdminView(true);
    }
  } catch (error) {
    window.alert(`Could not load data from the local database: ${error.message}`);
  }
  renderAll();
});