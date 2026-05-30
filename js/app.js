/* ================================================================
   RK KNIT FAB – Undispatched Lots Dashboard
   app.js  |  All logic: fetch · filter · render · PDF · PTR
   ================================================================ */

(() => {
  "use strict";

  // ── CONFIG ──────────────────────────────────────────────────
  // 🔧 Replace with your deployed Apps Script Web App URL
  const API_URL = "https://script.google.com/macros/s/AKfycbzo1MNQlkWBPQ8XgMmY3XDDpvnRzDJ5HjfJN8Ya9KNh7kOQYdm1YWWEsh5Xf3b9zMq5Zw/exec";

  const REFRESH_INTERVAL_MS = 5 * 60 * 1000; // 5 min auto-refresh
  const PAGE_SIZE            = 20;            // lazy-load batch size

  // ── STATE ────────────────────────────────────────────────────
  let allLots       = [];
  let filteredLots  = [];
  let renderedCount = 0;
  let isLoading     = false;
  let refreshTimer  = null;
  let filterCount   = 0;

  // Filter values
  const filters = {
    search  : "",
    party   : "",
    lot     : "",
    item    : "",
    color   : "",
    gsm     : "",
    dyeing  : "",
    priceMin: "",
    priceMax: "",
  };

  // ── DOM REFS ─────────────────────────────────────────────────
  const $ = id => document.getElementById(id);

  const el = {
    appHeader      : $("appHeader"),
    statsBar       : $("statsBar"),
    statTotal      : $("statTotal"),
    filteredCount  : $("filteredCount"),
    statWeight     : $("statWeight"),
    lastSync       : $("lastSync"),
    globalSearch   : $("globalSearch"),
    clearSearch    : $("clearSearch"),
    filterToggleBtn: $("filterToggleBtn"),
    filterDrawer   : $("filterDrawer"),
    filterBadge    : $("filterBadge"),
    fabFilter      : $("fabFilter"),
    fabBadge       : $("fabBadge"),
    clearFiltersBtn: $("clearFiltersBtn"),
    fParty         : $("fParty"),
    fLot           : $("fLot"),
    fItem          : $("fItem"),
    fColor         : $("fColor"),
    fGSM           : $("fGSM"),
    fDyeing        : $("fDyeing"),
    fPriceMin      : $("fPriceMin"),
    fPriceMax      : $("fPriceMax"),
    skeletonFeed   : $("skeletonFeed"),
    cardFeed       : $("cardFeed"),
    emptyState     : $("emptyState"),
    errorState     : $("errorState"),
    errorMsg       : $("errorMsg"),
    ptrIndicator   : $("ptrIndicator"),
    refreshBtn     : $("refreshBtn"),
    exportPdfBtn   : $("exportPdfBtn"),
    modalOverlay   : $("modalOverlay"),
    modalCard      : $("modalCard"),
    modalContent   : $("modalContent"),
    modalClose     : $("modalClose"),
    toast          : $("toast"),
  };

  // ── INIT ─────────────────────────────────────────────────────
  function init() {
    bindEvents();
    loadData();
    setupIntersectionObserver();
    setupPullToRefresh();
    registerServiceWorker();
    scheduleAutoRefresh();
  }

  // ── DATA FETCHING ────────────────────────────────────────────
  async function loadData(force = false) {
    if (isLoading) return;
    isLoading = true;
    showSkeleton(true);
    hideStates();

    try {
      const url = force ? `${API_URL}?refresh=1&_=${Date.now()}` : `${API_URL}?_=${Date.now()}`;
      const res  = await fetch(url, { method: "GET", cache: "no-cache" });

      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

      const data = await res.json();

      if (!data.success) throw new Error(data.error || "Unknown server error");

      allLots = data.rows || [];
      populateFilterOptions();
      applyFilters();
      updateSyncTime();
      scheduleAutoRefresh();

    } catch (err) {
      console.error("loadData error:", err);
      showError(err.message);
    } finally {
      isLoading = false;
      showSkeleton(false);
    }
  }

  // ── FILTER LOGIC ─────────────────────────────────────────────
  function applyFilters() {
    const q = filters.search.toLowerCase().trim();

    filteredLots = allLots.filter(lot => {
      // Global search
      if (q) {
        const haystack = [
          lot.partyName, lot.lotNo, lot.item, lot.color, lot.dyeingHouse
        ].join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (filters.party  && lot.partyName.toLowerCase() !== filters.party.toLowerCase()) return false;
      if (filters.lot    && lot.lotNo !== filters.lot)     return false;
      if (filters.item   && lot.item.toLowerCase() !== filters.item.toLowerCase()) return false;
      if (filters.color  && lot.color.toLowerCase() !== filters.color.toLowerCase()) return false;
      if (filters.gsm    && lot.gsm !== filters.gsm)       return false;
      if (filters.dyeing && lot.dyeingHouse.toLowerCase() !== filters.dyeing.toLowerCase()) return false;

      if (filters.priceMin !== "") {
        const p = parseFloat(lot.price);
        if (isNaN(p) || p < parseFloat(filters.priceMin)) return false;
      }
      if (filters.priceMax !== "") {
        const p = parseFloat(lot.price);
        if (isNaN(p) || p > parseFloat(filters.priceMax)) return false;
      }

      return true;
    });

    updateStats();
    renderFeed(true);
  }

  function countActiveFilters() {
    return ["party","lot","item","color","gsm","dyeing","priceMin","priceMax"]
      .filter(k => filters[k] !== "").length;
  }

  function updateFilterBadge() {
    filterCount = countActiveFilters();
    const show = filterCount > 0;
    el.filterBadge.textContent = filterCount;
    el.filterBadge.style.display = show ? "flex" : "none";
    el.fabBadge.textContent = filterCount;
    el.fabBadge.style.display = show ? "flex" : "none";
    el.filterToggleBtn.classList.toggle("active", show);
  }

  // ── RENDER ───────────────────────────────────────────────────
  function renderFeed(reset = false) {
    if (reset) {
      el.cardFeed.innerHTML = "";
      renderedCount = 0;
    }

    if (filteredLots.length === 0) {
      el.emptyState.style.display = "flex";
      return;
    }
    el.emptyState.style.display = "none";

    const batch = filteredLots.slice(renderedCount, renderedCount + PAGE_SIZE);
    const frag  = document.createDocumentFragment();

    batch.forEach((lot, batchIdx) => {
      const card = createCard(lot);
      card.style.animationDelay = `${batchIdx * 40}ms`;
      frag.appendChild(card);
    });

    el.cardFeed.appendChild(frag);
    renderedCount += batch.length;
  }

  function createCard(lot) {
    const div = document.createElement("div");
    div.className = "lot-card";
    div.setAttribute("data-lot-id", lot.rowIndex);

    const priceDisplay = lot.price ? `₹${lot.price}` : "N/A";
    const rollDisplay  = lot.roll  ? `Roll ${lot.roll}` : "";
    const weightDisplay= lot.weight ? `${lot.weight} kg` : "–";

    div.innerHTML = `
      <div class="card-header">
        <div class="card-identity">
          <div class="party-name">${esc(lot.partyName || "Unknown Party")}</div>
          <div class="lot-row">
            <span class="lot-badge">Lot ${esc(lot.lotNo)}</span>
            <span class="timestamp-text">${esc(lot.timestamp)}</span>
          </div>
        </div>
        <div class="price-badge">${esc(priceDisplay)}<br><span>per kg</span></div>
      </div>

      <div class="card-tags">
        ${lot.item       ? `<span class="tag tag-item">📦 ${esc(lot.item)}</span>` : ""}
        ${lot.color      ? `<span class="tag tag-colour">🎨 ${esc(lot.color)}</span>` : ""}
        ${lot.gsm        ? `<span class="tag tag-gsm">${esc(lot.gsm)} GSM</span>` : ""}
        ${lot.size       ? `<span class="tag tag-size">📐 ${esc(lot.size)}</span>` : ""}
        ${lot.dyeingHouse? `<span class="tag tag-dye">🏭 ${esc(lot.dyeingHouse)}</span>` : ""}
      </div>

      <div class="card-footer">
        <div class="weight-row">
          <span class="weight-val">${esc(weightDisplay)}</span>
          ${rollDisplay ? `<span class="roll-val">· ${esc(rollDisplay)}</span>` : ""}
        </div>
        <div class="card-actions">
          <a href="${buildWALink(lot)}" target="_blank" rel="noopener noreferrer"
             class="wa-btn" onclick="event.stopPropagation()" aria-label="Share on WhatsApp">
            ${whatsappIcon()}
          </a>
          <button class="detail-btn" onclick="event.stopPropagation(); window.app.openModal(${lot.rowIndex})" aria-label="View details">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
              <polyline points="9,18 15,12 9,6"/>
            </svg>
          </button>
        </div>
      </div>
    `;

    div.addEventListener("click", () => openModal(lot.rowIndex));
    return div;
  }

  // ── MODAL ────────────────────────────────────────────────────
  function openModal(rowIndex) {
    const lot = allLots.find(l => l.rowIndex === rowIndex);
    if (!lot) return;

    el.modalContent.innerHTML = `
      <div class="modal-party">${esc(lot.partyName || "Unknown Party")}</div>
      <div class="modal-lot">Lot No: ${esc(lot.lotNo)}</div>

      <div class="modal-grid">
        <div class="modal-field highlight">
          <div class="modal-field-label">Price / kg</div>
          <div class="modal-field-value">₹${esc(lot.price || "N/A")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Weight</div>
          <div class="modal-field-value">${esc(lot.weight || "–")} kg</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Item</div>
          <div class="modal-field-value">${esc(lot.item || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Colour</div>
          <div class="modal-field-value">${esc(lot.color || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Roll</div>
          <div class="modal-field-value">${esc(lot.roll || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Size</div>
          <div class="modal-field-value">${esc(lot.size || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">GSM</div>
          <div class="modal-field-value">${esc(lot.gsm || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Finish</div>
          <div class="modal-field-value">${esc(lot.finish || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Dyeing House</div>
          <div class="modal-field-value">${esc(lot.dyeingHouse || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Payment Mode</div>
          <div class="modal-field-value">${esc(lot.paymentMode || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Priority Level</div>
          <div class="modal-field-value">${esc(lot.priorityLevel || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">PI</div>
          <div class="modal-field-value">${esc(lot.pi || "–")}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Lab Dip</div>
          <div class="modal-field-value">${lot.labDip === "Yes" ? "✓ Yes" : "–"}</div>
        </div>
        <div class="modal-field">
          <div class="modal-field-label">Dispatch Status</div>
          <div class="modal-field-value">${esc(lot.dispatchStatus || "PENDING")}</div>
        </div>
        <div class="modal-field" style="grid-column:1/-1">
          <div class="modal-field-label">Entry Timestamp</div>
          <div class="modal-field-value">${esc(lot.timestamp || "–")}</div>
        </div>
      </div>

      <div class="modal-actions">
        <a href="${buildWALink(lot)}" target="_blank" rel="noopener noreferrer" class="modal-wa-btn">
          ${whatsappIcon()}
          Share on WhatsApp
        </a>
      </div>
    `;

    el.modalOverlay.classList.add("open");
    el.modalOverlay.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    el.modalOverlay.classList.remove("open");
    el.modalOverlay.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  // ── PDF EXPORT ───────────────────────────────────────────────
  function exportPDF() {
    if (!window.jspdf) { showToast("PDF library not loaded"); return; }
    if (filteredLots.length === 0) { showToast("No lots to export"); return; }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

    const now    = new Date();
    const dtStr  = now.toLocaleString("en-IN", { dateStyle:"medium", timeStyle:"short" });
    const pageW  = doc.internal.pageSize.getWidth();
    const pageH  = doc.internal.pageSize.getHeight();

    // ── Header ──
    doc.setFillColor(7, 7, 15);
    doc.rect(0, 0, pageW, 22, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(232, 201, 126);
    doc.text("RK KNIT FAB", 14, 11);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(160, 160, 188);
    doc.text("Undispatched Lot Report", 14, 17);

    doc.setFontSize(8);
    doc.text(`Generated: ${dtStr}`, pageW - 14, 11, { align: "right" });
    doc.text(`Total Records: ${filteredLots.length}`, pageW - 14, 17, { align: "right" });

    // ── Table ──
    const head = [["Party", "Lot No", "Roll", "Item", "Colour", "Wt (kg)", "Finish", "Size", "GSM", "Price ₹", "Dyeing House", "Priority"]];
    const body = filteredLots.map(l => [
      l.partyName    || "",
      l.lotNo        || "",
      l.roll         || "",
      l.item         || "",
      l.color        || "",
      l.weight       || "",
      l.finish       || "",
      l.size         || "",
      l.gsm          || "",
      l.price ? `₹${l.price}` : "",
      l.dyeingHouse  || "",
      l.priorityLevel|| "",
    ]);

    doc.autoTable({
      head,
      body,
      startY: 26,
      margin: { left: 10, right: 10 },
      styles: {
        fontSize   : 7.5,
        cellPadding: 3,
        lineColor  : [40, 40, 60],
        lineWidth  : 0.2,
        textColor  : [30, 30, 50],
        font       : "helvetica",
      },
      headStyles: {
        fillColor  : [14, 14, 28],
        textColor  : [232, 201, 126],
        fontStyle  : "bold",
        fontSize   : 8,
      },
      alternateRowStyles: {
        fillColor: [245, 245, 250],
      },
      bodyStyles: {
        fillColor: [255, 255, 255],
      },
      columnStyles: {
        0:  { cellWidth: 34 },  // Party
        1:  { cellWidth: 20 },  // Lot No
        2:  { cellWidth: 12 },  // Roll
        3:  { cellWidth: 26 },  // Item
        4:  { cellWidth: 22 },  // Colour
        5:  { cellWidth: 18, halign: "right" }, // Weight
        6:  { cellWidth: 16 },  // Finish
        7:  { cellWidth: 20 },  // Size
        8:  { cellWidth: 14, halign: "center" }, // GSM
        9:  { cellWidth: 18, halign: "right" },  // Price
        10: { cellWidth: 34 },  // Dyeing House
        11: { cellWidth: 18 },  // Priority
      },
      didDrawPage: (data) => {
        // Footer with page number
        const pg = doc.internal.getCurrentPageInfo().pageNumber;
        const total = doc.internal.getNumberOfPages();
        doc.setFontSize(7.5);
        doc.setTextColor(160);
        doc.text(
          `Page ${pg} of ${total}  ·  RK Knit Fab – Undispatched Lots`,
          pageW / 2, pageH - 5,
          { align: "center" }
        );
      },
    });

    doc.save(`RK-Knit-Fab-Undispatched-${now.toISOString().slice(0,10)}.pdf`);
    showToast("PDF exported ✓");
  }

  // ── STATS ────────────────────────────────────────────────────
  function updateStats() {
    const total    = allLots.length;
    const showing  = filteredLots.length;
    const totalWt  = filteredLots.reduce((s, l) => s + (parseFloat(l.weight) || 0), 0);

    el.statTotal.querySelector(".stat-num").textContent     = total;
    el.filteredCount.textContent                            = showing;
    el.statWeight.textContent                               = totalWt.toFixed(1);
  }

  function updateSyncTime() {
    const now = new Date();
    el.lastSync.textContent = now.toLocaleTimeString("en-IN", { hour:"2-digit", minute:"2-digit" });
  }

  // ── FILTER OPTIONS ───────────────────────────────────────────
  function populateFilterOptions() {
    const unique = field => [...new Set(allLots.map(l => l[field]).filter(Boolean))].sort();

    populateSelect(el.fParty,  unique("partyName"),   "All Parties");
    populateSelect(el.fLot,    unique("lotNo"),        "All Lots");
    populateSelect(el.fItem,   unique("item"),         "All Items");
    populateSelect(el.fColor,  unique("color"),        "All Colours");
    populateSelect(el.fGSM,    unique("gsm"),          "All GSM");
    populateSelect(el.fDyeing, unique("dyeingHouse"),  "All Dyeing Houses");
  }

  function populateSelect(sel, values, placeholder) {
    const current = sel.value;
    sel.innerHTML = `<option value="">${placeholder}</option>`;
    values.forEach(v => {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      sel.appendChild(opt);
    });
    if (values.includes(current)) sel.value = current;
  }

  // ── EVENTS ───────────────────────────────────────────────────
  function bindEvents() {
    // Search input
    el.globalSearch.addEventListener("input", e => {
      filters.search = e.target.value;
      el.clearSearch.classList.toggle("visible", filters.search.length > 0);
      applyFilters();
    });

    el.clearSearch.addEventListener("click", () => {
      filters.search = "";
      el.globalSearch.value = "";
      el.clearSearch.classList.remove("visible");
      applyFilters();
    });

    // Filter drawer toggle
    [el.filterToggleBtn, el.fabFilter].forEach(btn => {
      btn && btn.addEventListener("click", toggleFilterDrawer);
    });

    el.clearFiltersBtn.addEventListener("click", clearAllFilters);

    // Dropdowns
    el.fParty.addEventListener("change",  e => { filters.party  = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fLot.addEventListener("change",    e => { filters.lot    = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fItem.addEventListener("change",   e => { filters.item   = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fColor.addEventListener("change",  e => { filters.color  = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fGSM.addEventListener("change",    e => { filters.gsm    = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fDyeing.addEventListener("change", e => { filters.dyeing = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fPriceMin.addEventListener("input",e => { filters.priceMin = e.target.value; updateFilterBadge(); applyFilters(); });
    el.fPriceMax.addEventListener("input",e => { filters.priceMax = e.target.value; updateFilterBadge(); applyFilters(); });

    // Refresh & PDF
    el.refreshBtn.addEventListener("click", () => {
      el.refreshBtn.classList.add("spin");
      loadData(true).finally(() => {
        setTimeout(() => el.refreshBtn.classList.remove("spin"), 600);
      });
    });
    el.exportPdfBtn.addEventListener("click", exportPDF);

    // Modal close
    el.modalClose.addEventListener("click", closeModal);
    el.modalOverlay.addEventListener("click", e => {
      if (e.target === el.modalOverlay) closeModal();
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeModal();
    });

    // Header shadow on scroll
    window.addEventListener("scroll", () => {
      el.appHeader.classList.toggle("scrolled", window.scrollY > 8);
    }, { passive: true });
  }

  function toggleFilterDrawer() {
    const open = el.filterDrawer.classList.toggle("open");
    el.filterDrawer.setAttribute("aria-hidden", String(!open));
    el.filterToggleBtn && el.filterToggleBtn.classList.toggle("active", open);
  }

  function clearAllFilters() {
    filters.party = filters.lot = filters.item = filters.color =
    filters.gsm   = filters.dyeing = filters.priceMin = filters.priceMax = "";

    el.fParty.value   = "";
    el.fLot.value     = "";
    el.fItem.value    = "";
    el.fColor.value   = "";
    el.fGSM.value     = "";
    el.fDyeing.value  = "";
    el.fPriceMin.value = "";
    el.fPriceMax.value = "";

    updateFilterBadge();
    applyFilters();
  }

  // ── INTERSECTION OBSERVER (lazy load) ───────────────────────
  function setupIntersectionObserver() {
    const sentinel = document.createElement("div");
    sentinel.id    = "lazysentinel";
    sentinel.style.height = "1px";
    el.cardFeed.after(sentinel);

    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && renderedCount < filteredLots.length) {
        renderFeed(false);
      }
    }, { rootMargin: "200px" });

    observer.observe(sentinel);
  }

  // ── PULL-TO-REFRESH ──────────────────────────────────────────
  function setupPullToRefresh() {
    let startY = 0;
    let pulling = false;

    document.addEventListener("touchstart", e => {
      if (window.scrollY === 0) {
        startY = e.touches[0].clientY;
        pulling = true;
      }
    }, { passive: true });

    document.addEventListener("touchmove", e => {
      if (!pulling) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 60) {
        el.ptrIndicator.classList.add("visible");
        el.ptrIndicator.querySelector("span").textContent = "Release to refresh";
      } else if (dy > 20) {
        el.ptrIndicator.classList.add("visible");
        el.ptrIndicator.querySelector("span").textContent = "Pull to refresh";
      }
    }, { passive: true });

    document.addEventListener("touchend", e => {
      if (!pulling) return;
      const dy = e.changedTouches[0].clientY - startY;
      pulling = false;
      el.ptrIndicator.classList.remove("visible");
      el.ptrIndicator.querySelector("span").textContent = "Pull to refresh";
      if (dy > 60 && window.scrollY === 0) {
        loadData(true);
        showToast("Refreshing…");
      }
    }, { passive: true });
  }

  // ── SERVICE WORKER (PWA) ─────────────────────────────────────
  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  // ── AUTO-REFRESH ─────────────────────────────────────────────
  function scheduleAutoRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => loadData(), REFRESH_INTERVAL_MS);
  }

  // ── HELPERS ──────────────────────────────────────────────────
  function showSkeleton(show) {
    el.skeletonFeed.style.display = show ? "flex" : "none";
    if (show) el.cardFeed.innerHTML = "";
  }

  function hideStates() {
    el.emptyState.style.display = "none";
    el.errorState.style.display = "none";
  }

  function showError(msg) {
    el.errorMsg.textContent = msg || "Unknown error";
    el.errorState.style.display = "flex";
  }

  function showToast(msg, dur = 2400) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    setTimeout(() => el.toast.classList.remove("show"), dur);
  }

  function esc(str) {
    const d = document.createElement("div");
    d.textContent = String(str ?? "");
    return d.innerHTML;
  }

  function buildWALink(lot) {
    const lines = [
      `📦 *RK Knit Fab – Lot Details*`,
      ``,
      `🏢 Party: ${lot.partyName}`,
      `🔢 Lot No: ${lot.lotNo}  |  Roll: ${lot.roll}`,
      `👕 Item: ${lot.item}  |  🎨 Colour: ${lot.color}`,
      `⚖️ Weight: ${lot.weight} kg`,
      `📐 Size: ${lot.size}  |  GSM: ${lot.gsm}`,
      `💰 Price: ₹${lot.price}/kg`,
      `🏭 Dyeing House: ${lot.dyeingHouse}`,
      `✨ Finish: ${lot.finish}`,
      lot.priorityLevel ? `⚡ Priority: ${lot.priorityLevel}` : "",
      `💳 Payment: ${lot.paymentMode}`,
      `🕐 Date: ${lot.timestamp}`,
    ].filter(Boolean).join("\n");
    return `https://wa.me/?text=${encodeURIComponent(lines)}`;
  }

  function whatsappIcon() {
    return `<svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>`;
  }

  // ── PUBLIC API ───────────────────────────────────────────────
  window.app = { loadData, clearAllFilters, openModal };

  // ── KICK OFF ─────────────────────────────────────────────────
  document.addEventListener("DOMContentLoaded", init);

})();