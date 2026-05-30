# RK Knit Fab – Undispatched Lots Dashboard
## Deployment Guide

---

## 1. GOOGLE APPS SCRIPT BACKEND

### Step 1 — Create the Script
1. Open your Google Sheet (tab: **FMS**)
2. Go to **Extensions → Apps Script**
3. Delete any existing code
4. Paste the entire contents of `code.gs`

### Step 2 — Verify Column Mapping
Open `code.gs` and confirm these constants match your actual sheet:

```js
const COL_RECEIVED = 21;   // Column U  → "Received From Dyeing"
const COL_DISPATCH = 38;   // Column AL → "Dispatch"
```

Also check the `COLS` object — adjust column numbers (1-based) if your sheet differs:
```js
const COLS = {
  timestamp  : 1,    // Column A
  lotNo      : 2,    // Column B
  roll       : 3,    // Column C
  item       : 4,    // Column D
  color      : 5,    // Column E
  weight     : 6,    // Column F
  partyName  : 7,    // Column G
  ...
};
```

### Step 3 — Deploy as Web App
1. Click **Deploy → New deployment**
2. Type: **Web app**
3. Description: `RK Knit Fab API v1`
4. Execute as: **Me**
5. Who has access: **Anyone** *(or "Anyone with Google account" for security)*
6. Click **Deploy** → Copy the **Web App URL**

### Step 4 — Test the API
Paste the URL in your browser — you should see JSON like:
```json
{"success":true,"rows":[...],"total":42,"timestamp":"..."}
```

---

## 2. FRONTEND (Cloudflare Pages)

### Step 1 — Set Your API URL
Open `js/app.js` line ~14:
```js
const API_URL = "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec";
```
Replace `YOUR_DEPLOYMENT_ID` with your actual Apps Script deployment ID.

### Step 2 — Add PWA Icons (optional but recommended)
Create an `icons/` folder and add:
- `icon-192.png` (192×192)
- `icon-512.png` (512×512)

Use your logo or any fabric/textile icon.

### Step 3 — Deploy to Cloudflare Pages
**Option A – Git (recommended):**
1. Push the `rk-knit-dashboard/` folder to GitHub/GitLab
2. Log into [Cloudflare Dashboard](https://dash.cloudflare.com)
3. Pages → Create a project → Connect to Git
4. Framework preset: **None**
5. Build command: *(leave blank)*
6. Build output: `/` (root)
7. Deploy!

**Option B – Direct Upload:**
1. Cloudflare Dashboard → Pages → Upload assets
2. Drag and drop all files in `rk-knit-dashboard/`
3. Deploy

### Step 4 — Custom Domain (optional)
In Cloudflare Pages → Custom domains → Add your domain.

---

## 3. FILE STRUCTURE

```
rk-knit-dashboard/
├── index.html          ← Main HTML shell
├── manifest.json       ← PWA manifest
├── sw.js               ← Service Worker (offline support)
├── css/
│   └── style.css       ← All styles (glassmorphism, animations)
├── js/
│   └── app.js          ← All logic (fetch, filter, render, PDF)
└── icons/
    ├── icon-192.png    ← PWA icon (you add this)
    └── icon-512.png    ← PWA icon (you add this)

code.gs                 ← Google Apps Script (deploy separately)
```

---

## 4. COLUMN REFERENCE (FMS Sheet)

| Column | Letter | Field              | Notes                        |
|--------|--------|--------------------|------------------------------|
| 1      | A      | Timestamp          | Date/time of entry           |
| 2      | B      | Lot No             |                              |
| 3      | C      | Roll               |                              |
| 4      | D      | Item               | D/PK, SPUN PKNIT, MARS KNIT… |
| 5      | E      | Color              |                              |
| 6      | F      | Weight             | In kg                        |
| 7      | G      | Party Name         |                              |
| 8      | H      | PI                 |                              |
| 9      | I      | FINISH             | Tube, Open etc.              |
| 10     | J      | SIZE               | 48", 16.5"/3.5" etc.         |
| 11     | K      | GSM                |                              |
| 12     | L      | Price              |                              |
| 13     | M      | Lab Dip            | Checkbox (TRUE/FALSE)        |
| 14     | N      | Payment Mode       | Credit, Cash etc.            |
| 15     | O      | Priority Level     |                              |
| 16     | P      | Dispatched Date    |                              |
| 17     | Q      | Dyeing House       | National Dyeing, Perfect…    |
| …      | …      | …                  | (other columns not fetched)  |
| **21** | **U**  | **Received**       | ← Must = **DONE** to show    |
| **38** | **AL** | **Dispatch**       | ← Must ≠ **DONE** to show    |

---

## 5. FEATURES INCLUDED

✅ Instagram-style card feed  
✅ Glassmorphism design with animations  
✅ Sticky search + filter bar  
✅ Real-time client-side filtering  
✅ Global search (Party, Lot, Item, Colour, Dyeing)  
✅ 7 individual filters + price range  
✅ PDF export (A4 Landscape, paginated, branded)  
✅ WhatsApp share per card  
✅ Pull-to-refresh (mobile)  
✅ Lazy loading (IntersectionObserver)  
✅ Skeleton loaders  
✅ Empty state + Error state  
✅ PWA (installable, offline-ready)  
✅ Auto-refresh every 5 minutes  
✅ Server-side caching (60s TTL)  
✅ Detail modal per lot  
✅ Stats bar (total, showing, weight, last sync)  
✅ Mobile-first, one-hand optimized  

---

## 6. TROUBLESHOOTING

**CORS errors?**
- Redeploy the Apps Script with "Anyone" access
- Make sure you're using the `/exec` URL, not `/dev`

**No data showing?**
- Check `COL_RECEIVED` (21 = Column U) and `COL_DISPATCH` (38 = Column AL)
- Verify data starts at row 7 in the FMS tab
- Open browser DevTools → Network to see the API response

**PDF not working?**
- The jsPDF CDN must load — check for content blockers
- Try on a different network

**App not installing as PWA?**
- Must be served over HTTPS (Cloudflare Pages does this by default)
- Add proper icons to `icons/` folder