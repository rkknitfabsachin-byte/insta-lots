// ============================================================
//  RK KNIT FAB – Undispatched Lots API
//  Google Apps Script (code.gs)
//  Tab: FMS | Data starts row 7 | Headers row 6
//
//  Confirmed column layout (from sheet screenshot):
//  A=Timestamp  B=Lot No    C=Roll      D=Item       E=Color
//  F=Weight     G=Party     H=PI        I=Finish     J=Size
//  K=GSM        L=Price     M=Lab Dip   N=Payment    O=Priority
//  P=Dispatched Date        Q=Dyeing House
//  …further right: U=Received From Dyeing | AL=Dispatch
// ============================================================

const SHEET_NAME   = "FMS";
const HEADER_ROW   = 6;   // 1-based
const DATA_START   = 7;   // 1-based
const COL_RECEIVED = 21;  // Column U  – "Received From Dyeing"
const COL_DISPATCH = 38;  // Column AL – "Dispatch"
const DONE_VALUE   = "DONE";

// ── Column indices (1-based) — verified against sheet ──────
const COLS = {
  timestamp      : 1,   // A – Timestamp
  lotNo          : 2,   // B – Lot No
  roll           : 3,   // C – Roll
  item           : 4,   // D – Item
  color          : 5,   // E – Color
  weight         : 6,   // F – Weight (kg)
  partyName      : 7,   // G – Party Name
  pi             : 8,   // H – PI
  finish         : 9,   // I – FINISH (Tube / Open etc.)
  size           : 10,  // J – SIZE
  gsm            : 11,  // K – GSM
  price          : 12,  // L – Price
  labDip         : 13,  // M – Lab Dip (checkbox)
  paymentMode    : 14,  // N – Payment Mode
  priorityLevel  : 15,  // O – Priority Level
  dispatchedDate : 16,  // P – Dispatched Date
  dyeingHouse    : 17,  // Q – Dyeing House
};

// ── Cache TTL in seconds ────────────────────────────────────
const CACHE_TTL = 60;

// ── CORS helper ─────────────────────────────────────────────
function setCORSHeaders(output) {
  return output
    .setMimeType(ContentService.MimeType.JSON)
    .setHeader("Access-Control-Allow-Origin", "*")
    .setHeader("Access-Control-Allow-Methods", "GET,OPTIONS")
    .setHeader("Access-Control-Allow-Headers", "Content-Type");
}

// ── Main entry point ─────────────────────────────────────────
function doGet(e) {
  try {
    const params = e ? e.parameter : {};
    const forceRefresh = params.refresh === "1";

    const cache  = CacheService.getScriptCache();
    const cacheKey = "undispatched_lots_v3";

    if (!forceRefresh) {
      const cached = cache.get(cacheKey);
      if (cached) {
        return setCORSHeaders(
          ContentService.createTextOutput(cached)
        );
      }
    }

    const data   = fetchUndispatchedLots(params);
    const json   = JSON.stringify(data);
    cache.put(cacheKey, json, CACHE_TTL);

    return setCORSHeaders(ContentService.createTextOutput(json));

  } catch (err) {
    const errorPayload = JSON.stringify({
      success : false,
      error   : err.message,
      rows    : [],
      total   : 0,
    });
    return setCORSHeaders(ContentService.createTextOutput(errorPayload));
  }
}

// ── OPTIONS preflight ────────────────────────────────────────
function doOptions() {
  return setCORSHeaders(ContentService.createTextOutput(""));
}

// ── Core data fetch ──────────────────────────────────────────
function fetchUndispatchedLots(params) {
  const ss     = SpreadsheetApp.getActiveSpreadsheet();
  const sheet  = ss.getSheetByName(SHEET_NAME);

  if (!sheet) throw new Error("Sheet '" + SHEET_NAME + "' not found.");

  const lastRow = sheet.getLastRow();
  if (lastRow < DATA_START) {
    return { success: true, rows: [], total: 0, timestamp: new Date().toISOString() };
  }

  const numRows = lastRow - DATA_START + 1;
  const numCols = Math.max(COL_DISPATCH, COL_RECEIVED, 14);

  const range  = sheet.getRange(DATA_START, 1, numRows, numCols);
  const values = range.getValues();

  // ── Optional server-side filters from query params ──────
  const filterParty  = (params.party  || "").toLowerCase().trim();
  const filterLot    = (params.lot    || "").toLowerCase().trim();
  const filterItem   = (params.item   || "").toLowerCase().trim();
  const filterColor  = (params.color  || "").toLowerCase().trim();
  const filterGSM    = (params.gsm    || "").toLowerCase().trim();
  const filterDye    = (params.dyeing || "").toLowerCase().trim();
  const priceMin     = params.priceMin ? parseFloat(params.priceMin) : null;
  const priceMax     = params.priceMax ? parseFloat(params.priceMax) : null;

  const rows = [];

  values.forEach(function(row, idx) {
    const received = String(row[COL_RECEIVED - 1] || "").trim().toUpperCase();
    const dispatch = String(row[COL_DISPATCH  - 1] || "").trim().toUpperCase();

    // ── Core filter: received=DONE, dispatch≠DONE and not blank ──
    if (received !== DONE_VALUE) return;
    if (dispatch === DONE_VALUE) return;
    // Skip rows with no meaningful data
    if (!row[0] && !row[COLS.partyName - 1]) return;

    const record = {
      rowIndex       : DATA_START + idx,
      timestamp      : formatTimestamp(row[COLS.timestamp      - 1]),
      lotNo          : String(row[COLS.lotNo          - 1] || "").trim(),
      roll           : String(row[COLS.roll           - 1] || "").trim(),
      item           : String(row[COLS.item           - 1] || "").trim(),
      color          : String(row[COLS.color          - 1] || "").trim(),
      weight         : String(row[COLS.weight         - 1] || "").trim(),
      partyName      : String(row[COLS.partyName      - 1] || "").trim(),
      pi             : String(row[COLS.pi             - 1] || "").trim(),
      finish         : String(row[COLS.finish         - 1] || "").trim(),
      size           : String(row[COLS.size           - 1] || "").trim(),
      gsm            : String(row[COLS.gsm            - 1] || "").trim(),
      price          : String(row[COLS.price          - 1] || "").trim(),
      labDip         : row[COLS.labDip - 1] === true ? "Yes" : "",
      paymentMode    : String(row[COLS.paymentMode    - 1] || "").trim(),
      priorityLevel  : String(row[COLS.priorityLevel  - 1] || "").trim(),
      dispatchedDate : formatTimestamp(row[COLS.dispatchedDate - 1]),
      dyeingHouse    : String(row[COLS.dyeingHouse    - 1] || "").trim(),
      dispatchStatus : dispatch || "PENDING",
    };

    // ── Server-side filter application ──────────────────────
    if (filterParty && !record.partyName.toLowerCase().includes(filterParty)) return;
    if (filterLot   && !record.lotNo.toLowerCase().includes(filterLot))       return;
    if (filterItem  && !record.item.toLowerCase().includes(filterItem))        return;
    if (filterColor && !record.color.toLowerCase().includes(filterColor))      return;
    if (filterGSM   && record.gsm !== filterGSM)                               return;
    if (filterDye   && !record.dyeingHouse.toLowerCase().includes(filterDye))  return;

    if (priceMin !== null) {
      const p = parseFloat(record.price);
      if (isNaN(p) || p < priceMin) return;
    }
    if (priceMax !== null) {
      const p = parseFloat(record.price);
      if (isNaN(p) || p > priceMax) return;
    }

    rows.push(record);
  });

  return {
    success   : true,
    rows      : rows,
    total     : rows.length,
    timestamp : new Date().toISOString(),
  };
}

// ── Helpers ──────────────────────────────────────────────────
function formatTimestamp(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm");
  }
  return String(val).trim();
}