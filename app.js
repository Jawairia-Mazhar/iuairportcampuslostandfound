const ITEMS_KEY = "iu_lf_items_v1";
const CLAIMS_KEY = "iu_lf_claims_v1";
const ADMIN_PASSWORD = "admin123";
const demoItems = [
  {
    id: "LF-101", type: "Lost", name: "Iqra University Student ID Card", category: "ID Cards",
    location: "Library", date: "2026-05-15",
    description: "Blue lanyard with student ID card lost near the second floor reading tables.",
    reporter: "Ayesha Siddiqui", contact: "ayesha.s@iqra.edu.pk", image: "", status: "Active"
  },
  {
    id: "LF-102", type: "Found", name: "Black Leather Wallet", category: "Wallets",
    location: "Cafeteria", date: "2026-05-16",
    description: "Found on a corner table during lunch break. Contains cards and some cash.",
    reporter: "Hamza Tariq", contact: "0300-5551234", image: "", status: "Active"
  },
  {
    id: "LF-103", type: "Found", name: "Data Structures Textbook", category: "Books",
    location: "CS Lab", date: "2026-05-14",
    description: "Paperback textbook with handwritten notes inside the front cover.",
    reporter: "Sana Malik", contact: "sana.m@iqra.edu.pk", image: "", status: "Active"
  },
  {
    id: "LF-104", type: "Lost", name: "Honda Bike Keychain", category: "Keys",
    location: "Parking Area", date: "2026-05-17",
    description: "Single bike key attached to a red metallic keychain.",
    reporter: "Bilal Ahmed", contact: "0321-4449876", image: "", status: "Active"
  },
  {
    id: "LF-105", type: "Found", name: "Wireless Earbuds Case", category: "Electronics",
    location: "Auditorium", date: "2026-05-12",
    description: "White charging case left near row F after the seminar.",
    reporter: "Zainab Raza", contact: "zainab.r@iqra.edu.pk", image: "", status: "Returned"
  },
  {
    id: "LF-106", type: "Lost", name: "Navy Blue Smartphone", category: "Mobile Phones",
    location: "Main Block", date: "2026-05-18",
    description: "In a transparent silicone cover with a cracked screen protector.",
    reporter: "Omar Farooq", contact: "0333-2227788", image: "", status: "Active"
  }
];
const demoClaims = [
  {
    id: "CLM-201", itemId: "LF-102", itemName: "Black Leather Wallet",
    claimantName: "Saad Ali", claimantContact: "0312-9990011",
    proof: "Has a silver university library card and a Metro bus card inside.", status: "Pending"
  },
  {
    id: "CLM-202", itemId: "LF-105", itemName: "Wireless Earbuds Case",
    claimantName: "Hira Noor", claimantContact: "hira.n@iqra.edu.pk",
    proof: "Small scratch near the hinge and paired automatically with my phone.", status: "Returned"
  }
];

let itemStore = [];
let claimStore = [];
let adminItemStore = [];
let adminClaimStore = [];

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function loadItems() {
  return itemStore;
}

function loadClaims() {
  return claimStore;
}

function readStoredArray(key, defaultValue) {
  const saved = localStorage.getItem(key);
  if (saved === null) return defaultValue.map((record) => ({ ...record }));
  const records = JSON.parse(saved);
  if (!Array.isArray(records)) {
    throw new Error(`Saved browser data for ${key} is not valid.`);
  }
  return records;
}

function saveData() {
  localStorage.setItem(ITEMS_KEY, JSON.stringify(itemStore));
  localStorage.setItem(CLAIMS_KEY, JSON.stringify(claimStore));
  adminItemStore = itemStore;
  adminClaimStore = claimStore;
}

function updateData(update) {
  const previousItems = itemStore.map((record) => ({ ...record }));
  const previousClaims = claimStore.map((record) => ({ ...record }));
  itemStore = previousItems.map((record) => ({ ...record }));
  claimStore = previousClaims.map((record) => ({ ...record }));
  update();
  try {
    saveData();
  } catch (error) {
    itemStore = previousItems;
    claimStore = previousClaims;
    adminItemStore = itemStore;
    adminClaimStore = claimStore;
    throw error;
  }
}

function makeId(prefix, records) {
  let number = Date.now();
  while (records.some((record) => record.id === `${prefix}-${number}`)) number += 1;
  return `${prefix}-${number}`;
}

function setAdminView(authenticated) {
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
      <strong>Demo notice:</strong> Reported by ${escapeHTML(item.reporter)}. Contact details are not shown here, but this localStorage demo does not provide real privacy.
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
function handleReportSubmit(e, type) {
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
    id: makeId("LF", itemStore),
    type,
    name,
    category,
    location,
    date,
    description,
    reporter,
    contact,
    image,
    status: "Active"
  };

  try {
    updateData(() => itemStore.unshift(newItem));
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
window.updateClaimStatus = function (claimId, newStatus) {
  const claim = claimStore.find((record) => record.id === claimId);
  if (!claim) {
    window.alert("Could not find that claim.");
    return;
  }
  try {
    updateData(() => {
      const currentClaim = claimStore.find((record) => record.id === claimId);
      currentClaim.status = newStatus;
      if (newStatus === "Returned") {
        const item = itemStore.find((record) => record.id === currentClaim.itemId);
        if (item) item.status = "Returned";
      }
    });
  } catch (error) {
    window.alert(`Could not save claim status: ${error.message}`);
    return;
  }
  renderAll();
};

window.deleteItem = function (itemId) {
  if (!confirm(`Delete item ${itemId}?`)) return;
  if (!itemStore.some((record) => record.id === itemId)) {
    window.alert("Could not find that item.");
    return;
  }
  try {
    updateData(() => {
      itemStore = itemStore.filter((record) => record.id !== itemId);
    });
  } catch (error) {
    window.alert(`Could not delete item: ${error.message}`);
    return;
  }
  renderAll();
};

// Initialize App
document.addEventListener("DOMContentLoaded", () => {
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

  document.getElementById("claimForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const itemId = document.getElementById("claimItemId").value;
    const claimantName = document.getElementById("claimantName").value.trim();
    const claimantContact = document.getElementById("claimantContact").value.trim();
    const proof = document.getElementById("claimProof").value.trim();

    if (!itemId || !claimantName || !claimantContact || !proof) {
      showAlert("claimAlert", "Please fill in all claim request fields.", "error");
      return;
    }

    const item = itemStore.find((record) => record.id === itemId && record.status === "Active");
    if (!item) {
      showAlert("claimAlert", "The selected item is no longer available for claims.", "error");
      return;
    }

    const newClaim = {
      id: makeId("CLM", claimStore),
      itemId,
      itemName: item.name,
      claimantName,
      claimantContact,
      proof,
      status: "Pending"
    };
    try {
      updateData(() => claimStore.unshift(newClaim));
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
  document.getElementById("resetDemoBtn").addEventListener("click", () => {
    try {
      updateData(() => {
        itemStore = demoItems.map((record) => ({ ...record }));
        claimStore = demoClaims.map((record) => ({ ...record }));
      });
    } catch (error) {
      window.alert(`Could not reset demo data: ${error.message}`);
      return;
    }
    renderAll();
  });

  document.getElementById("adminLoginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("adminLoginError");
    errorEl.classList.add("hidden");
    if (document.getElementById("adminPassword").value !== ADMIN_PASSWORD) {
      errorEl.textContent = "Incorrect demo password.";
      errorEl.classList.remove("hidden");
      return;
    }
    document.getElementById("adminPassword").value = "";
    setAdminView(true);
    renderAll();
  });

  document.getElementById("adminLogoutBtn").addEventListener("click", () => {
    adminItemStore = [];
    adminClaimStore = [];
    setAdminView(false);
    renderAll();
  });

  setAdminView(false);
  try {
    itemStore = readStoredArray(ITEMS_KEY, demoItems);
    claimStore = readStoredArray(CLAIMS_KEY, demoClaims);
    saveData();
  } catch (error) {
    window.alert(`Could not load browser data: ${error.message}`);
  }
  renderAll();
});