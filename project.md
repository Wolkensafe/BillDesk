# BillDesk — Invoice & Inventory Management System

> **Version:** 1.0.0  
> **Stack:** React 19 + Vite (Client) | Node.js + Express (Server) | Google Sheets (Database)  
> **Last Updated:** October 2026

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Project Structure](#3-project-structure)
4. [Architecture Overview](#4-architecture-overview)
5. [Backend Server Architecture](#5-backend-server-architecture)
6. [Frontend Client Architecture](#6-frontend-client-architecture)
7. [Database Schema (Google Sheets Tabs)](#7-database-schema-google-sheets-tabs)
8. [API Reference](#8-api-reference)
9. [Authentication and Multi-Tenancy Flow](#9-authentication-and-multi-tenancy-flow)
10. [Document Lifecycle Flow](#10-document-lifecycle-flow)
11. [Inventory Management Flow](#11-inventory-management-flow)
12. [Email Notification Flow](#12-email-notification-flow)
13. [Data Layer Dual Mode Operation](#13-data-layer-dual-mode-operation)
14. [Environment Configuration](#14-environment-configuration)
15. [Running the Project](#15-running-the-project)
16. [Key Design Decisions](#16-key-design-decisions)

---

## 1. Project Overview

**BillDesk** is a full-stack, multi-tenant Invoice and Inventory Management System. Built for small and medium businesses in India (GST-compliant) using **Google Sheets as a live database** — giving non-technical users a familiar interface to view and export their business data.

### Core Features

| Feature | Description |
|---|---|
| **Multi-Tenant Auth** | Organizations register, get admin-approved, then use their own isolated Google Sheet as a database |
| **Invoices** | Create, view, mark as PAID/CANCELLED with sequential numbering (INV-0001) |
| **Estimates** | Create estimates, convert them to invoices with one click (EST-0001) |
| **Memos / Credit Notes** | Manage credit memos (MEMO-0001) |
| **Inventory** | Full product catalog with stock tracking, HSN codes, and GST rates |
| **Stock Movements** | Automatic stock deduction on invoice, manual stock adjustments with audit trail |
| **GST Calculations** | Intra-state (CGST + SGST) and inter-state (IGST) tax splitting |
| **Dashboard** | Live business KPIs — revenue, pending invoices, low-stock alerts |
| **Email Notifications** | Approval request and welcome emails via SMTP (Nodemailer) |
| **Dual Mode** | Works without Google Sheets (in-memory seed data for demo/testing) |

---

## 2. Technology Stack

### Backend
| Technology | Version | Purpose |
|---|---|---|
| Node.js | LTS | JavaScript runtime |
| Express | ^4.21.2 | HTTP API framework |
| googleapis | ^144.0.0 | Google Sheets API client |
| nodemailer | ^10.0.13 | SMTP email delivery |
| uuid | ^11.1.0 | UUID generation for IDs |
| dotenv | ^16.4.7 | Environment variable management |
| cors | ^2.8.5 | Cross-Origin Resource Sharing |
| puppeteer-core | ^25.12.0 | PDF generation (headless browser) |

### Frontend
| Technology | Version | Purpose |
|---|---|---|
| React | ^19.2.8 | UI framework |
| Vite | ^8.3.0 | Build tool and dev server |
| lucide-react | ^1.49.0 | Icon library |
| Vanilla CSS | — | Styling (no CSS framework) |
| oxlint | ^1.81.0 | JavaScript linter |

### Infrastructure
| Component | Technology |
|---|---|
| Database | Google Sheets (via Service Account API) |
| Auth Store | Local JSON file (server/data/organizations.json) |
| Email | SMTP via Gmail or any SMTP provider |
| Org Provisioning | Google Sheets API (auto-creates per-org spreadsheet) |

---

## 3. Project Structure

```
Invoice system/
├── package.json              # Root monorepo scripts (dev, server, client)
├── service-account.json      # Google Cloud service account key (root-level fallback)
├── README.md
│
├── client/                   # React + Vite Frontend
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   └── src/
│       ├── main.jsx          # React entry point
│       ├── App.jsx           # Root component, routing, auth state
│       ├── index.css         # Global styles and design system
│       ├── api/
│       │   └── index.js      # Centralized API client (fetch wrapper)
│       ├── utils/            # Utility helpers
│       └── components/
│           ├── auth/         # AuthPage, AuthModal, ChangePasswordModal, AdminApprovalsModal
│           ├── common/       # Navbar, Sidebar (shared layout)
│           ├── dashboard/    # DashboardView
│           ├── documents/    # DocumentListView, DocumentCreateModal, DocumentViewPage
│           ├── inventory/    # InventoryView
│           └── settings/     # SettingsView
│
└── server/                   # Node.js + Express Backend
    ├── package.json
    ├── .env                  # Environment secrets (gitignored)
    ├── .env.example          # Template for .env
    ├── service-account.json  # Google service account key (server-level)
    ├── setup-tabs.js         # CLI script: sets up Google Sheet tabs/headers
    ├── data/
    │   └── organizations.json  # Persistent multi-tenant org store
    └── src/
        ├── index.js            # Express app entry point
        ├── config/
        │   └── googleSheets.js  # Google Sheets client factory
        ├── middlewares/
        │   └── errorHandler.js  # Global async error handler
        ├── routes/
        │   ├── api.js           # Main API router
        │   └── auth.js          # Auth sub-router
        ├── controllers/
        │   ├── authController.js
        │   ├── productController.js
        │   ├── customerController.js
        │   ├── documentController.js
        │   ├── dashboardController.js
        │   ├── settingsController.js
        │   └── statusController.js
        └── services/
            ├── sheets.js           # Core Google Sheets API layer (CRUD + cache + write queue)
            ├── sheetService.js     # Dual-mode abstraction (live Sheets vs. in-memory)
            ├── mockData.js         # Seed data for in-memory / test mode
            ├── orgService.js       # Multi-tenant org management and auth
            ├── documentService.js  # Invoice/Estimate/Memo logic + GST calculation
            ├── productService.js   # Product catalog + stock management
            ├── customerService.js  # Customer CRUD
            ├── dashboardService.js # Aggregate KPI calculation
            ├── settingsService.js  # Company settings (org name, GST, state)
            ├── emailService.js     # Nodemailer email delivery
            ├── sequenceService.js  # Sequential document number generator
            └── sheetProvisioner.js # Auto-provision per-org Google Spreadsheet
```

---

## 4. Architecture Overview

```
+-----------------------------------------------------------------------+
|                          Browser (User)                               |
|                    React 19 SPA — Vite Dev Server                     |
|           localhost:5173 (dev) / dist/ (production build)             |
+--------------------------------+--------------------------------------+
                                 |
                                 | HTTP REST API calls
                                 | (fetch via api/index.js)
                                 v
+-----------------------------------------------------------------------+
|                     Express API Server                                |
|                    Node.js — localhost:5000                           |
|                                                                       |
|   Routes ──> Controllers ──> Services                                 |
|                                                                       |
|  +--------------------+      +---------------------------+            |
|  | Auth / Org Mgmt    |      | Business Logic Services   |           |
|  | orgService.js      |      | documentService.js        |           |
|  | (SQLite backed)    |      | productService.js         |           |
|  |                    |      | customerService.js        |           |
|  +---------+----------+      +-------------+-------------+           |
|            |                               |                         |
|            |                  +------------v------------+            |
|            |                  |     sheetService.js     |            |
|            |                  |   (SQLite DB Adapter)   |            |
|            |                  +------------+------------+            |
|            |                               |                         |
|            +---------------+---------------+                         |
|                            |                                         |
|                            v                                         |
|                 +--------------------+                               |
|                 |     db.js          |                               |
|                 |  (better-sqlite3)  |                               |
|                 +----------+---------+                               |
+----------------------------|-----------------------------------------+
                             | Direct I/O (WAL mode)
                             v
+-----------------------------------------------------------------------+
|                    SQLite Database (data/billdesk.db)                 |
|                                                                       |
|  Tables:                                                              |
|  [ products ] [ customers ] [ documents ] [ document_items ]         |
|  [ stock_movements ] [ sequences ] [ settings ] [ organizations ]    |
+-----------------------------------------------------------------------+
```

---

## 5. Backend Server Architecture

### 5.1 Entry Point (src/index.js)

The Express server initializes with:
- **CORS** — enabled for all origins (dev mode)
- **JSON body parser**
- **Request logger** — logs [METHOD] /path - STATUS (Xms) for every request
- **API Router** — all routes under /api
- **Global error handler** middleware

Server startup banner:
```
BillDesk API server running on port 5000
Mode: LIVE (Connected to Google Sheets) | TEST (In-memory storage and seed data)
```

### 5.2 Layered Architecture

```
HTTP Request
    |
    v
Route (routes/api.js, routes/auth.js)
    |  Maps HTTP verbs/paths to controller methods
    v
Controller (controllers/*.js)
    |  Validates input, calls service, formats HTTP response
    v
Service (services/*.js)
    |  Business logic, data transformation, orchestration
    v
sheetService.js (dual-mode abstraction)
    |  Decides: Live Google Sheets OR In-Memory store
    v
sheets.js (Google Sheets API layer)
    |  getRows / appendRow / updateRow / deleteRow / nextNumber
    v
Google Sheets API v4 (googleapis SDK)
```

### 5.3 Core Services

#### sheets.js — Google Sheets Data Layer

The lowest-level module. Responsible for all communication with the Google Sheets API.

| Feature | Details |
|---|---|
| Read Cache | 5-second TTL in-memory cache per tab; returns deep clones to prevent mutation |
| Write Queue | Promise-based mutex (WriteQueue class) — all writes serialized to prevent race conditions |
| Numeric Parsing | NUMERIC_COLUMNS set: price, qty, total, tax_pct etc. automatically parsed to Number |
| Error Mapping | 404 (wrong SHEET_ID), 403 (sharing not configured) mapped to human-readable messages |
| Row Indexing | Each row carries _rowIndex (1-indexed, matching actual Google Sheets row number) |

Key functions:
- `getRows(tab, forceFresh)` — reads all rows, converts to objects using row-1 as headers
- `appendRow(tab, obj)` — aligns values to current header order before appending
- `updateRow(tab, keyColumn, keyValue, obj)` — finds row by key column, merges, writes full row
- `deleteRow(tab, keyColumn, keyValue)` — uses deleteDimension batchUpdate to remove physical row
- `nextNumber(docType)` — reads/increments sequences tab, returns formatted INV-0001

#### sheetService.js — Dual-Mode Abstraction

Acts as a facade over sheets.js. Checks isConfigured() at runtime:
- **Live Mode** (SHEET_ID set + service-account.json present) → delegates to sheets.js
- **Test Mode** (missing config) → operates on memoryStore (in-memory copy of mockData.js)

Defines TAB_SCHEMAS — the canonical column order for all 8 spreadsheet tabs.

#### orgService.js — Multi-Tenant Organization Management

Stores all organization data in server/data/organizations.json (local JSON file, not Google Sheets).

Key functions:
- `signupOrganization()` — validates, creates org with PENDING_APPROVAL status, sends admin email
- `approveOrganization(token)` — transitions to APPROVED, provisions dedicated Google Spreadsheet, sends welcome email
- `rejectOrganization(token)` — marks org as REJECTED
- `login({ userId, password })` — matches email/phone/username/orgId, validates SHA-256 hashed password
- `changePassword()` — enforced on first login (default password admin123)
- Password hashing: SHA-256(password + 'billdesk_salt_2026')

#### documentService.js — Document Business Logic

The most complex service. Handles Invoices, Estimates, and Credit Memos.

Key operations in createDocument():
1. Load company settings → get org_state
2. Auto-create/match customer in customers tab
3. Calculate line totals, discount, GST (per-item gst_rate)
4. Determine tax type: INTRA_STATE (CGST+SGST) vs INTER_STATE (IGST) by comparing org_state vs place_of_supply
5. Generate sequential doc_no via sequenceService
6. Deduct stock for INVOICE type (calls productService.adjustStock)
7. Persist document row to documents tab
8. Persist all document_items rows

#### productService.js — Inventory and Stock

- Full CRUD for products (create, read, update, delete)
- adjustStock(productId, qtyChange, reason, docId) — updates stock_qty and appends to stock_movements tab
- is_low_stock flag computed live: stock_qty <= min_stock
- Stock movement recorded for every invoice, manual adjustment, and initial entry

---

## 6. Frontend Client Architecture

### 6.1 App State (App.jsx)

The root component owns all global state and renders the appropriate view based on auth/navigation state:

```
App State Tree:
  ├── activeTab          -> 'dashboard'|'invoices'|'estimates'|'memos'|'inventory'|'settings'
  ├── currentUser        -> { userId, username, phone, email, role } | null
  ├── currentOrg         -> { orgId, orgName, spreadsheetId, ... } | null
  ├── mustChangePassword -> boolean (forces ChangePasswordModal on first login)
  ├── isGuestMode        -> boolean (explore demo workspace without login)
  ├── isAuthPageOpen     -> boolean (show full-screen AuthPage)
  ├── viewingDocId       -> string | null (triggers full-page document view)
  ├── isCreateModalOpen  -> boolean
  ├── createModalType    -> 'INVOICE' | 'ESTIMATE' | 'MEMO'
  ├── mobileSidebarOpen  -> boolean
  └── refreshTrigger     -> number (increment to force data re-fetch in child components)
```

Both currentUser and currentOrg are persisted to localStorage (keys: billdesk_user, billdesk_org).

### 6.2 Tab-Based Routing

BillDesk uses tab-based routing (no React Router). All navigation is pure state via activeTab.

```
App Render Decision Tree:
─────────────────────────
Is user unauthenticated AND not guest mode?
    YES -> Render AuthPage (full-screen login/register)
    NO  -> Render Main App

Main App Layout:
  Navbar (top)
  +── Sidebar (left)
  +── Main Content Area
          |
          +── viewingDocId set?
          |       YES -> DocumentViewPage (full-page document detail)
          |       NO  -> Tab-based view:
          |               'dashboard'  -> DashboardView
          |               'invoices'   -> DocumentListView (docType=INVOICE)
          |               'estimates'  -> DocumentListView (docType=ESTIMATE)
          |               'memos'      -> DocumentListView (docType=MEMO)
          |               'inventory'  -> InventoryView
          |               'settings'  -> SettingsView
          |
          Floating Modals:
            DocumentCreateModal (isCreateModalOpen)
            AuthModal (isAuthModalOpen)
            ChangePasswordModal (mustChangePassword && currentUser)
            AdminApprovalsModal (isAdminApprovalsOpen)
```

### 6.3 Component Inventory

#### Auth Components (components/auth/)
| Component | Purpose |
|---|---|
| AuthPage | Full-screen login/register page shown on first visit (unauthenticated) |
| AuthModal | Modal variant of login/register for in-app use |
| ChangePasswordModal | Forced first-login password change (min 6 chars, cannot be admin123) |
| AdminApprovalsModal | Admin portal listing all orgs with approve/reject actions |

#### Common Layout (components/common/)
| Component | Purpose |
|---|---|
| Navbar | Top ribbon: BillDesk branding, org name, user avatar, logout, mobile hamburger |
| Sidebar | Left pane: tab navigation links, system status (LIVE/TEST), refresh button |

#### Document Components (components/documents/)
| Component | Purpose |
|---|---|
| DocumentListView | Filterable, searchable, paginated table of documents by type |
| DocumentCreateModal | Multi-step creation modal: type select → customer → line items → totals review |
| DocumentViewPage | Full document detail: print layout, status badge, PAID/CANCEL actions, convert to invoice |

#### Other Views
| Component | Purpose |
|---|---|
| DashboardView | Summary cards (revenue, invoice count, estimate count), low-stock alerts, recent activity |
| InventoryView | Product data table with add/edit/delete, stock movement history drawer |
| SettingsView | Company profile form: name, address, GSTIN, org state, logo URL |

### 6.4 API Client (src/api/index.js)

Centralized fetch wrapper for all server communication:
- Base URL from VITE_API_URL environment variable or defaults to http://localhost:5000/api
- All responses normalized to { success, data, error } shape
- Auth token read from localStorage (billdesk_auth_token) and attached automatically

---

## 7. Database Schema (Google Sheets Tabs)

Each approved organization gets their own dedicated Google Spreadsheet with 8 tabs:

### Tab: settings
| key | value |
|---|---|
| org_name | Acme Corp |
| org_address | 123 Main St, Delhi |
| org_gstin | 07AABCU9603R1ZP |
| org_state | Delhi |
| org_phone | +91xxxxxxxxxx |
| org_email | admin@acme.com |

### Tab: products
| product_id | name | unit | price | stock_qty | min_stock | description | hsn_code | gst_rate |
|---|---|---|---|---|---|---|---|---|
| PRD-0001 | A4 Paper | ream | 250 | 100 | 10 | 500 sheets per ream | 4820 | 12 |

### Tab: customers
| customer_id | name | phone | email | address | gstin | billing_address | shipping_address | state |
|---|---|---|---|---|---|---|---|---|
| CUST-0001 | Rajesh Enterprises | 9876543210 | rj@mail.com | | 07XXXXX | 45 Civil Lines | same | Delhi |

### Tab: documents
| Column | Type | Description |
|---|---|---|
| doc_id | UUID | Primary key |
| doc_no | String | Sequential number: INV-0001, EST-0001, MEMO-0001 |
| doc_type | Enum | INVOICE, ESTIMATE, or MEMO |
| customer_name | String | Customer display name |
| doc_date | Date | ISO date string (YYYY-MM-DD) |
| tax_pct | Number | Effective average tax percentage |
| discount_pct | Number | Discount percentage applied to subtotal |
| status | Enum | PENDING, PAID, CANCELLED, CONVERTED |
| total | Number | Final total including tax minus discount |
| customer_id | String | Foreign key to customers tab |
| customer_gstin | String | Customer GSTIN for B2B invoicing |
| billing_address | String | Customer billing address |
| shipping_address | String | Customer shipping address |
| place_of_supply | String | State for GST inter/intra determination |
| terms | String | Payment terms (e.g. Net 30) |
| due_date | Date | Payment due date |
| tax_type | Enum | INTRA_STATE or INTER_STATE |
| cgst | Number | Central GST component |
| sgst | Number | State GST component |
| igst | Number | Integrated GST (for inter-state) |
| balance_due | Number | Remaining balance (0 if PAID) |

### Tab: document_items
| id | doc_id | product_id | product_name | qty | unit_price | line_total | description | hsn_code | gst_rate |
|---|---|---|---|---|---|---|---|---|---|
| uuid | uuid | PRD-0001 | A4 Paper | 4 | 250 | 1000 | | 4820 | 12 |

### Tab: stock_movements
| id | product_id | doc_id | qty_change | reason | created_at |
|---|---|---|---|---|---|
| uuid | PRD-0001 | inv-uuid | -4 | Invoice INV-0001 | 2026-10-25T14:30:00Z |

### Tab: sequences
| doc_type | next_no |
|---|---|
| INVOICE | 5 |
| ESTIMATE | 3 |
| MEMO | 2 |

### Tab: organizations (audit/sync)
| Column | Description |
|---|---|
| org_id | Organization unique ID |
| org_name | Organization display name |
| contact_name | Primary contact person |
| email | Login email |
| phone | Login phone |
| address | Business address |
| gstin | Business GSTIN |
| status | PENDING_APPROVAL, APPROVED, REJECTED |
| created_at | Registration timestamp |
| approved_at | Approval timestamp |
| spreadsheet_id | Dedicated Google Spreadsheet ID |
| user_id | Primary login identifier |
| phone_alias | Phone-based login identifier |
| must_change_password | TRUE / FALSE |

---

## 8. API Reference

**Base URL:** http://localhost:5000/api

### Health and Status
| Method | Path | Description |
|---|---|---|
| GET | /status | System status, mode (LIVE/TEST), config details |
| GET | / | Root health check with app name |

### Authentication and Organizations
| Method | Path | Description |
|---|---|---|
| POST | /auth/signup | Register a new organization |
| POST | /auth/login | Login with userId (email/phone/username) + password |
| POST | /auth/change-password | Change password (required on first login) |
| GET | /auth/approve?token= | Approve organization via email link |
| POST | /auth/approve | Approve organization via API |
| GET | /auth/reject?token= | Reject organization via email link |
| POST | /auth/reject | Reject organization via API |
| GET | /auth/me | Get current user profile |
| GET | /auth/organizations | List all organizations (admin use) |

### Settings
| Method | Path | Description |
|---|---|---|
| GET | /settings | Get company settings key-value pairs |
| PUT | /settings | Update company settings |

### Dashboard
| Method | Path | Description |
|---|---|---|
| GET | /dashboard | Aggregate KPIs: revenue, counts, low-stock products, recent documents |

### Products and Inventory
| Method | Path | Description |
|---|---|---|
| GET | /products | List all products (with optional ?search= filter) |
| GET | /products/:id | Get single product by ID |
| POST | /products | Create new product |
| PUT | /products/:id | Update product (auto-records stock movement if qty changed) |
| DELETE | /products/:id | Delete product |
| GET | /stock-movements | List stock movements (with optional ?productId= filter) |

### Customers
| Method | Path | Description |
|---|---|---|
| GET | /customers | List all customers |
| GET | /customers/:id | Get single customer |
| POST | /customers | Create customer |
| PUT | /customers/:id | Update customer |

### Documents (Invoices / Estimates / Memos)
| Method | Path | Description |
|---|---|---|
| GET | /documents | List documents (with optional ?type=INVOICE/ESTIMATE/MEMO filter) |
| GET | /documents/:id | Get full document with line items and calculated totals |
| POST | /documents | Create document (auto-generates doc_no, deducts stock for invoices) |
| PATCH | /documents/:id/status | Update document status (PAID, CANCELLED, PENDING) |
| POST | /documents/:id/convert | Convert ESTIMATE to INVOICE |

---

## 9. Authentication and Multi-Tenancy Flow

```
REGISTRATION FLOW
─────────────────────────────────────────────────────────────
User fills Register Form:
  orgName, username, email, phone, address, GSTIN
      |
      v
POST /api/auth/signup
      |
      v
orgService.signupOrganization()
  ├── Validate required fields
  ├── Check duplicates (email / phone / username)
  ├── Create org record with status = PENDING_APPROVAL
  ├── Generate crypto approval token
  ├── Save to organizations.json
  └── Send email to admin (wolkensafe@gmail.com):
        Subject: New Organization Approval Request
        Body: Org details + Approve button + Reject button
              (direct GET links with approvalToken in query string)
      |
      v
Admin receives email -> clicks Approve button
      |
      v
GET /api/auth/approve?token=<approvalToken>
      |
      v
orgService.approveOrganization(token)
  ├── Validate token
  ├── Call sheetProvisioner.createOrganizationSpreadsheet()
  │     -> Google Sheets API: create new spreadsheet
  │     -> Add all 8 tabs with correct header rows
  │     -> Share with service account
  ├── Update org: status = APPROVED, spreadsheetId saved
  ├── Send welcome email to org owner:
  │     Credentials: email/phone + default password admin123
  └── Return success response

LOGIN FLOW
─────────────────────────────────────────────────────────────
POST /api/auth/login  { userId: "email|phone|username", password }
      |
      v
orgService.login()
  ├── Search organizations by email OR phone OR username OR orgId
  ├── Check status:
  │     PENDING_APPROVAL -> error: "pending admin approval"
  │     REJECTED -> error: "not approved"
  │     APPROVED -> continue
  ├── Validate password: SHA-256(input + salt) === stored hash
  ├── Generate 32-byte hex session token
  ├── Store token in org record (organizations.json)
  └── Return: { token, user, org, mustChangePassword }
      |
      v
Client stores: token, user, org in localStorage
      |
      v
If mustChangePassword === true:
  -> ChangePasswordModal shown (cannot be dismissed)
  -> User must set new password (min 6 chars, cannot be admin123)
  -> On success: mustChangePassword = false, access granted
```

---

## 10. Document Lifecycle Flow

```
DOCUMENT CREATION
─────────────────────────────────────────────────────────────
User fills DocumentCreateModal:
  1. Select type: INVOICE | ESTIMATE | MEMO
  2. Enter customer info (name, GSTIN, billing/shipping address, place of supply)
  3. Add line items (product, qty, unit price, HSN code, GST rate, description)
  4. Set discount % and optional dates
  5. Review calculated totals -> Submit
      |
      v
POST /api/documents
      |
      v
documentService.createDocument()
  1. Load settings.org_state (e.g. "Delhi")
  2. Auto-create/match customer:
     - If customer not found by ID -> search by name
     - If not found at all -> auto-create in customers tab
  3. Calculate for each line item:
     - line_total = qty × unit_price
  4. Aggregate:
     - subtotal = sum(line_totals)
     - discount_amount = subtotal × discount_pct / 100
     - taxable_amount = subtotal - discount_amount
     - tax_amount = sum(item.taxable × item.gst_rate / 100)
  5. GST determination:
     - If org_state == place_of_supply -> INTRA_STATE:
         cgst = tax/2, sgst = tax/2, igst = 0
     - If org_state != place_of_supply -> INTER_STATE:
         cgst = 0, sgst = 0, igst = tax
  6. Generate sequential doc_no:
     - Reads/increments sequences tab (via WriteQueue mutex)
     - Returns INV-0001, EST-0001, or MEMO-0001
  7. For INVOICE only: deduct stock
     - productService.adjustStock(productId, -qty, "Invoice INV-XXXX")
     - Records stock_movement row
  8. Persist to Google Sheets:
     - Append row to 'documents' tab
     - Append rows to 'document_items' tab

STATUS TRANSITIONS
─────────────────────────────────────────────────────────────

For INVOICE / MEMO:
                +──────────────+
                │   PENDING    │
                +──────+───────+
                       │
        ┌──────────────┼──────────────┐
        v              v              v
    +──────+      +──────────+   +-----------+
    │ PAID │      │CANCELLED │   │  (stays)  │
    +──────+      +──────────+   +-----------+
 balance_due=0

For ESTIMATE:
                +──────────────+
                │   PENDING    │
                +──────+───────+
                       │
        ┌──────────────┼──────────────┐
        v              v              v
    +──────+      +──────────+  +-----------+
    │ PAID │      │CANCELLED │  │ CONVERTED │
    +──────+      +──────────+  +-----------+
                               (via /convert endpoint)
                               Creates a new INVOICE from
                               estimate's items/customer
```

---

## 11. Inventory Management Flow

```
PRODUCT LIFECYCLE
─────────────────────────────────────────────────────────────
POST /products
  -> Validate data (product_id, name, unit, price, stock_qty, gst_rate)
  -> Check for duplicate product_id
  -> Append row to 'products' tab
  -> If stock_qty > 0: append row to 'stock_movements' (reason: "Initial stock entry")
  -> Return formatted product with is_low_stock flag

PUT /products/:id
  -> Load existing product
  -> Merge updated fields
  -> Update row in 'products' tab
  -> If stock_qty changed:
     diff = new_qty - old_qty
     -> Append stock_movement (reason: "Quick stock increase/deduction")
  -> Return updated product

DELETE /products/:id
  -> Find product by ID
  -> deleteRow() from 'products' tab (physical row removal via batchUpdate)
  -> Return { success, deletedProductId }

STOCK MOVEMENT RECORDS
─────────────────────────────────────────────────────────────
Every stock change creates a record in stock_movements tab:

Trigger                       | qty_change   | reason
──────────────────────────────┼──────────────┼────────────────────────────
New product with initial qty  | +initial_qty | "Initial stock entry"
Invoice created (per item)    | -sold_qty    | "Invoice INV-XXXX"
Manual product qty update     | +/- diff     | "Quick stock increase (+N)"
Manual API adjustStock call   | +/- any      | Custom reason string

LOW STOCK DETECTION
─────────────────────────────────────────────────────────────
is_low_stock  = (current stock_qty <= min_stock threshold)
status        = 'Low' if is_low_stock else 'OK'

Dashboard GET /dashboard aggregates:
  -> low_stock_count: count of products where is_low_stock = true
  -> low_stock_products: array of product objects for alert display
```

---

## 12. Email Notification Flow

Nodemailer handles SMTP delivery. Console preview used as fallback when SMTP is not configured.

```
EVENT 1: Organization Registration
  Trigger: POST /api/auth/signup succeeds
  Recipient: admin (wolkensafe@gmail.com)
  Subject: [BillDesk] New Organization Approval Request: <OrgName>
  Content:
    - Organization details table (name, email, phone, address, GSTIN)
    - Default credentials info (email/phone + admin123)
    - Approve button (green) -> GET /api/auth/approve?token=<token>
    - Reject button (red)    -> GET /api/auth/reject?token=<token>

EVENT 2: Organization Approved
  Trigger: GET/POST /api/auth/approve?token=<token> succeeds
  Recipient: org.email (organization owner)
  Subject: Welcome to BillDesk! Your Organization "<OrgName>" is Approved
  Content:
    - Welcome message
    - Login credentials table:
        User ID (Email): org.email
        User ID (Phone): org.phone
        Temporary Password: admin123
    - Security warning: password change required on first login
    - Login button linking to APP_URL

DELIVERY BEHAVIOR
  If SMTP_USER and SMTP_PASS are set:
    -> Real email delivered via nodemailer transporter
    -> Gmail requires an App Password (not account password)

  If SMTP not configured:
    -> Email HTML formatted and logged to server console
    -> Approve link printed to console for dev convenience
    -> Returns { success: true, previewMode: true }
```

---

## 13. Data Layer Dual Mode Operation

```
isConfigured() checks:
  1. SHEET_ID environment variable is set AND non-empty
  2. Service account JSON file exists at the configured path

+──────────────────────────────────────────────────────────────────+
│                    sheetService.js (Facade)                      │
│                                                                  │
│   readTab(tabName)     appendRow(tab, obj)    updateRow(...)     │
│         |                     |                    |             │
│         v                     v                    v             │
│   isConfigured() ?                                               │
│         |                                                        │
│   YES ──+──────────────────────────────────> sheets.js           │
│         |                                    (Google Sheets API) │
│         |                                    - 5s read cache     │
│         |                                    - Serialized writes │
│         |                                    - Numeric parsing   │
│         |                                                        │
│   NO  ──+──────────────────────────────────> memoryStore         │
│                                             (mockData.js copy)   │
│                                             - Pure JS objects    │
│                                             - No persistence     │
│                                             - Instant startup    │
+──────────────────────────────────────────────────────────────────+

TEST MODE (no Google Sheets):
  - Start server without SHEET_ID or service-account.json
  - mockData.js provides seed: 5+ products, 3+ customers, 6+ documents
  - All CRUD operations work against in-memory arrays
  - Data resets on server restart
  - Ideal for: local development, demos, CI testing

LIVE MODE (with Google Sheets):
  - Set SHEET_ID in server/.env
  - Place service-account.json in server/ directory
  - Run npm run setup:tabs to create sheet structure
  - Share spreadsheet with service account email as Editor
  - All data persists in Google Sheets
  - Service account email visible in server startup logs
```

---

## 14. Environment Configuration

### server/.env (required for live mode)

```env
# Server
PORT=5000

# Google Sheets (required for LIVE mode)
SHEET_ID=1BxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxSpreadsheetId
SERVICE_ACCOUNT_KEY_PATH=./service-account.json

# SMTP Email (optional — console preview if not set)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_16char_gmail_app_password
SMTP_FROM="BillDesk" <your_email@gmail.com>
ADMIN_EMAIL=wolkensafe@gmail.com

# Application URLs (used in email links)
APP_URL=http://localhost:3002
API_URL=http://localhost:5000
```

### client/ Vite environment (optional)

```env
VITE_API_URL=http://localhost:5000/api
```

### Google Cloud Setup (step-by-step for Live Mode)

1. Go to https://console.cloud.google.com
2. Create or select a project
3. Enable the Google Sheets API
4. Navigate to IAM and Admin > Service Accounts
5. Create a Service Account -> Download JSON key
6. Save the downloaded file as service-account.json in the server/ directory
7. Create a new Google Spreadsheet at https://sheets.google.com
8. Share the spreadsheet with the service account email (from the JSON key file client_email field) as Editor
9. Copy the Spreadsheet ID from the URL: https://docs.google.com/spreadsheets/d/[SHEET_ID]/edit
10. Add SHEET_ID=<copied_id> to server/.env
11. Run: npm run setup:tabs
12. Start the server: npm run dev

---

## 15. Running the Project

### Prerequisites
- Node.js 18 or higher (LTS recommended)
- npm 9 or higher

### Installation

```bash
# Install server dependencies
npm --prefix server install

# Install client dependencies
npm --prefix client install
```

### Development

```bash
# Start both server (port 5000) and client (port 5173) simultaneously
npm run dev

# Start server only
npm run server

# Start client only
npm run client
```

### Access the App

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000
- API Status: http://localhost:5000/api/status

### Initialize Google Sheets (first-time live mode setup)

```bash
# Creates all required tabs with correct header rows in your spreadsheet
npm run setup:tabs
```

### Test Google Sheets Connection

```bash
npm run test:sheets
```

### Production Build

```bash
npm --prefix client run build
# Output directory: client/dist/
# Serve dist/ with any static file server or Express
```

---

## 16. Key Design Decisions

| Decision | Rationale |
|---|---|
| **Google Sheets as database** | Non-technical users can open their own spreadsheet directly, export to Excel, share with accountants — no SQL or admin portal needed |
| **Dual-mode (live/in-memory)** | Full UI testing and development without any Google Cloud setup; great for demos and contributor onboarding |
| **JSON file for org auth store** | Organization/auth data kept separate from per-org spreadsheets — avoids chicken-and-egg problem of needing a database before provisioning databases |
| **Write Queue (promise mutex)** | Google Sheets API has no transactions; sequential write queue prevents duplicate doc numbers and corrupted rows under concurrent HTTP requests |
| **5-second read cache** | Reduces Google Sheets API quota consumption (100 reads/100s/user limit); returns deep clones to prevent accidental cache mutation |
| **Per-item GST rate** | Indian GST mandates item-level HSN code tracking; different products can have different GST slabs (0%, 5%, 12%, 18%, 28%) |
| **INTRA vs INTER state auto-detection** | Automatically compares org_state (from settings) with place_of_supply to split tax into CGST+SGST or IGST without manual selection |
| **Tab-based routing (no React Router)** | Keeps the SPA simple; avoids URL-based auth edge cases; mobile sidebar and modals work without route guards |
| **Auto-create customer on invoice** | Reduces friction; customers are saved automatically from the invoice form — no need to pre-register customers separately |
| **Sequential document numbers via sequences tab** | sequences tab acts as an atomic counter; WriteQueue ensures no duplicate INV numbers under concurrent requests |
| **SHA-256 password hashing with static salt** | Simple and stateless; good enough security for this architecture. No JWT — session token stored per-org in JSON |
| **Email approval workflow with token** | Admin gate prevents any organization from self-activating; one-click email buttons reduce admin friction while maintaining control |

---

*Generated from source code analysis of BillDesk v1.0.0 — October 2026*
