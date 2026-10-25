# BillDesk — Invoice & Inventory Management System

BillDesk is a lightweight, responsive, and mobile-friendly invoice and inventory management ERP web application built with **React (Vite)**, **Node.js (Express)**, and powered by **SQLite (`better-sqlite3`)** in WAL mode for lightning-fast, offline-capable local storage, with optional **Google Sheets** syncing and automated provisioning.

---

## Table of Contents
1. [Overview & Features](#overview--features)
2. [Database: SQLite Architecture](#1-database-sqlite-architecture)
3. [Running Tests & Acceptance Suite](#2-running-tests--acceptance-suite)
4. [Environment Configuration (.env)](#3-environment-configuration-env)
5. [Installation & Running](#4-installation--running)
6. [Optional Google Sheets Sync Setup](#5-optional-google-sheets-sync-setup)
7. [Project Architecture](#6-project-architecture)

---

## Overview & Features

- **Primary SQLite Database**: Fast, zero-config local relational database (`data/billdesk.db`) running with Write-Ahead Logging (WAL) and foreign key integrity.
- **Dashboard**: Live metrics including Total Invoiced, Outstanding balances, Number of Estimates/Memos, Total Stock Valuation, Low Stock Alerts, and Recent Documents.
- **Invoices**: Create invoices with product autocomplete, dynamic line-item totals, tax/discount calculation, and **automatic inventory stock deduction** logged in `stock_movements`.
- **Estimates**: Issue quotations to clients with zero stock impact. Convert any estimate into an invoice in **1 click** (auto-assigns next `INV-XXXX` number and deducts inventory).
- **Memos**: Delivery and internal transit goods tracking.
- **Inventory Module**: Product catalogue, quick stock buttons (`+10`, `-1`), stock edit/delete, low-stock row highlights, and complete chronological movement audit logs.
- **Dedicated Document View & Print**: Executive printable layout ready for physical A4 printing or 1-click PDF download via browser print.
- **Automated Sequential Numbering**: `INV-0001`, `EST-0001`, `MEMO-0001` read and incremented atomically through SQLite transactions.
- **Authentication & Multi-Tenancy**: Organizations table with admin approval workflows and secure hashed password authentication.
- **Seed & CLI Migration**: Instant demo data seed and schema management with `node server/src/migrate.js --seed`.

---

## 1. Google Sheet Setup (Tabs & Headers)

You can either run the automated setup command below, or create the tabs manually in your Google Spreadsheet at [sheets.google.com](https://sheets.google.com).

### Automated Setup Command
Once you have created your Google Sheet and set `SHEET_ID` in `server/.env`, simply run:
```bash
npm run setup:tabs
```
*This command connects to your spreadsheet, creates any missing tabs, appends all new columns to existing tabs, and populates the default settings and sequence rows automatically!*

---

### Manual Tab Setup & Column Headers

Your spreadsheet contains **7 tabs** with their corresponding **column headers in Row 1** (lowercase, exact spelling):

#### Tab 1: `settings`
| Column A | Column B |
| :--- | :--- |
| `key` | `value` |

*Pre-fill these rows in `settings`:*
```
key          value
org_name     Your Company Name
org_address  Street, City, State, PIN, Country
org_gstin    your GSTIN
org_state    Delhi
org_phone    
org_email    
logo_url     (link to your logo image)
terms        Full payment is due upon receipt of this invoice.
notes        Thanks for your business.
brand_color  #0B2F93
```

---

#### Tab 2: `products`
| Column A | Column B | Column C | Column D | Column E | Column F | Column G | Column H | Column I |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `product_id` | `name` | `unit` | `price` | `stock_qty` | `min_stock` | `description` | `hsn_code` | `gst_rate` |

*Sample Row 2:* `PRD-0001` | `Industrial Steel Bolt M10` | `box` | `45.0` | `100` | `20` | `High tensile bolt` | `7318` | `18`

---

#### Tab 3: `customers`
| Column A | Column B | Column C | Column D | Column E | Column F | Column G | Column H | Column I |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `customer_id` | `name` | `phone` | `email` | `address` | `gstin` | `billing_address` | `shipping_address` | `state` |

*Sample Row 2:* `CUST-0001` | `Apex Buildcon Ltd` | `+1 555-0192` | `orders@apexbuild.com` | `42 Industrial Blvd` | `07AAAAA0000A1Z5` | `42 Industrial Blvd, Delhi` | `Site 4B, Greater Noida` | `Delhi`

---

#### Tab 4: `documents`
| Column A to I | Column J to U (New Columns) |
| :--- | :--- |
| `doc_id`, `doc_no`, `doc_type`, `customer_name`, `doc_date`, `tax_pct`, `discount_pct`, `status`, `total` | `customer_id`, `customer_gstin`, `billing_address`, `shipping_address`, `place_of_supply`, `terms`, `due_date`, `tax_type`, `cgst`, `sgst`, `igst`, `balance_due` |

*Full Row 1 Headers:*
`doc_id`, `doc_no`, `doc_type`, `customer_name`, `doc_date`, `tax_pct`, `discount_pct`, `status`, `total`, `customer_id`, `customer_gstin`, `billing_address`, `shipping_address`, `place_of_supply`, `terms`, `due_date`, `tax_type`, `cgst`, `sgst`, `igst`, `balance_due`

---

#### Tab 5: `document_items`
| Column A to G | Column H to J (New Columns) |
| :--- | :--- |
| `id`, `doc_id`, `product_id`, `product_name`, `qty`, `unit_price`, `line_total` | `description`, `hsn_code`, `gst_rate` |

*Full Row 1 Headers:*
`id`, `doc_id`, `product_id`, `product_name`, `qty`, `unit_price`, `line_total`, `description`, `hsn_code`, `gst_rate`

---

#### Tab 6: `stock_movements`
| Column A | Column B | Column C | Column D | Column E | Column F |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `id` | `product_id` | `doc_id` | `qty_change` | `reason` | `created_at` |

---

#### Tab 7: `sequences`
| Column A | Column B |
| :--- | :--- |
| `doc_type` | `next_no` |

*Pre-fill Row 2, 3, and 4 in the `sequences` tab:*
```
INVOICE   1
ESTIMATE  1
MEMO      1
```

---

## 2. Google Cloud Service Account Setup

To allow the Node.js backend to read and write to your Google Sheet:

### Step 1: Create a Google Cloud Project
1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Click the project dropdown at the top and select **"New Project"**.
3. Name your project (e.g. `BillDesk-ERP`) and click **"Create"**.

### Step 2: Enable Google Sheets API
1. In your project, go to **APIs & Services > Library**.
2. Search for **"Google Sheets API"**.
3. Click on it and press **"Enable"**.

### Step 3: Create a Service Account
1. In the left navigation, go to **IAM & Admin > Service Accounts**.
2. Click **"+ Create Service Account"** at the top.
3. Enter a Service Account Name (e.g. `billdesk-sheets-reader`).
4. Click **"Create and Continue"**, then click **"Done"**.

### Step 4: Download Service Account Key (JSON)
1. On the Service Accounts list, click on the three dots `⋮` (or click directly on the service account you just created).
2. Go to the **"Keys"** tab.
3. Click **"Add Key" > "Create new key"**.
4. Select **JSON** format and click **"Create"**.
5. A `.json` key file will download to your computer.
6. Rename or move this file into the `server/` directory as `service-account.json`.
   > **Note:** `service-account.json` is already in `.gitignore` and will never be committed to git.

### Step 5: Share Your Google Sheet with the Service Account
1. Open the downloaded `service-account.json` file and copy the **`client_email`** address (e.g. `billdesk-sheets-reader@billdesk-erp.iam.gserviceaccount.com`).
2. Open your Google Sheet in your web browser.
3. Click the green **"Share"** button in the top-right corner.
4. Paste the Service Account's `client_email`.
5. Set its permission role to **"Editor"** and uncheck "Notify people".
6. Click **"Share"** (or "Send").

---

## 3. Environment Configuration (.env)

In the `server/` folder, create your `.env` file from the provided `.env.example`:

```bash
cp server/.env.example server/.env
```

Open `server/.env` in your text editor and fill in the values:

```env
# Port on which the Express backend will run
PORT=5000

# Google Spreadsheet ID
# Extracted from your sheet URL: https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit
SHEET_ID=1a2B3c4D5e6F7g8H9i0J_your_actual_sheet_id_here

# Path to your downloaded service account JSON file
SERVICE_ACCOUNT_KEY_PATH=./service-account.json
```

### Where to find your `SHEET_ID`?
Look at the URL of your Google Sheet in the browser address bar:
`https://docs.google.com/spreadsheets/d/` **`1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms`** `/edit`
The long string of letters and numbers between `/d/` and `/edit` is your `SHEET_ID`.

---

## 4. Installation & Running

### Prerequisites
- **Node.js** (version 18 or higher recommended)
- **npm** (comes bundled with Node.js)

### Step 1: Install Dependencies

From the project root directory:

```bash
# 1. Install server dependencies
cd server
npm install

# 2. Install client dependencies
cd ../client
npm install

# Return to root directory
cd ..
```

---

### Step 2: Run Backend and Frontend

#### Option A: Run Both Concurrently with One Command (Recommended)
From the project root folder:
```bash
npm run dev
```
This single command spins up both the Node.js backend and the React Vite development server simultaneously!

#### Option B: Run in Separate Terminals

**Terminal 1 — Backend (Port 5000):**
```bash
cd server
npm run dev
```

**Terminal 2 — Frontend (Port 3000):**
```bash
cd client
npm run dev
```

Open **`http://localhost:3000`** in your browser.

---

## 5. Testing Google Sheets Connectivity

To quickly verify that your Service Account and Google Sheet are connected and functioning properly, run the test script:

```bash
# From project root:
npm run test:sheets

# Or from server directory:
cd server
npm run test:sheets
```

### What does the test script do?
1. Tests credentials and connects via `googleapis`.
2. Reads the `products` tab.
3. Formats and prints the table in your terminal with `console.table`.
4. Validates that numeric columns (`price`, `stock_qty`, `min_stock`) are numbers.
5. Verifies that the **5-second read cache** is active and working.
6. Returns clear, descriptive error diagnostics if the sheet is not shared or the ID is incorrect.

---

## 6. Project Architecture

```
Invoice system/
├── .gitignore                     # Ignores .env, service-account.json, node_modules, dist
├── package.json                   # Root package script (runs backend & frontend)
├── README.md                      # Complete setup & operations documentation
│
├── server/                        # Express API Backend
│   ├── .env                       # Local secrets (SHEET_ID, credentials path)
│   ├── .env.example               # Template for environment variables
│   ├── service-account.json       # (GITIGNORED) Service account private key
│   ├── package.json
│   ├── sheets.js                  # Direct export for sheets data layer
│   ├── test-sheets.js             # Verification & connectivity test script
│   └── src/
│       ├── index.js               # Express server entry point & CORS
│       ├── config/
│       │   └── googleSheets.js    # GoogleAuth client initialization
│       ├── services/
│       │   ├── sheets.js          # Core reusable Google Sheets data layer (cached + queued)
│       │   ├── productService.js  # Product catalogue & stock deduction engine
│       │   ├── documentService.js # Invoices, Estimates, Memos & 1-click conversion
│       │   ├── sequenceService.js # Sequence numbering (INV-0001, EST-0001, MEMO-0001)
│       │   ├── customerService.js # Customer search & management
│       │   ├── dashboardService.js# Real-time metrics & financial aggregation
│       │   └── mockData.js        # Fallback dataset for instant offline test mode
│       ├── controllers/           # API request controllers
│       ├── routes/                # Express API routes (/api/*)
│       └── middlewares/           # Error handling middleware
│
└── client/                        # React (Vite) Frontend
    ├── package.json
    ├── vite.config.js             # Vite configuration with API proxy to localhost:5000
    ├── index.html                 # App shell with Plus Jakarta Sans & Outfit fonts
    └── src/
        ├── main.jsx               # React DOM entry point
        ├── App.jsx                # Main layout and view router
        ├── index.css              # Custom Vanilla CSS design system & print styling
        ├── api/
        │   └── index.js           # Frontend API client
        └── components/
            ├── common/
            │   ├── Navbar.jsx     # Responsive top navigation bar & mobile drawer
            │   ├── Autocomplete.jsx # Search dropdown for Product ID / Name
            │   └── Modal.jsx      # Reusable modal container
            ├── dashboard/
            │   └── DashboardView.jsx # 6 KPI stat cards, Recent 6 Docs, Low Stock Alerts
            ├── documents/
            │   ├── DocumentListView.jsx # List, filter & search Invoices/Estimates/Memos
            │   ├── DocumentCreateModal.jsx # Autocomplete line-item builder & live totals
            │   ├── DocumentViewPage.jsx # Full view with clean printable invoice layout
            │   └── DocumentPreviewModal.jsx # Quick view modal
            └── inventory/
                └── InventoryView.jsx # Products table, quick stock (+10, -1), Add/Edit modal
```

---

## 7. Security Best Practices
- **Never commit `.env` or `service-account.json` to GitHub or version control.**
- Only grant the service account Editor access to the specific spreadsheet used for BillDesk.
- To revoke access at any time, remove the service account's email from the Google Sheet's share list.
