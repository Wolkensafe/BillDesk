# Data Layer Audit — BillDesk

> **Type:** Read-Only Architectural Audit  
> **Target:** Google Sheets / SQLite Data Layer, Tenant Context, Concurrency & Tooling  
> **Scope:** `server/src/services/*.js`, `server/src/config/googleSheets.js`, controllers, routes, `setup-tabs.js`, `package.json`

---

## 1. Exports of `sheets.js` and `sheetService.js`

### 1.1 `server/src/services/sheets.js`

| Export | Signature | Callers (File & Function) |
|---|---|---|
| `getRows` | `async (tab: string, forceFresh?: boolean): Promise<Array<Object>>` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L375): `updateRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L434): `deleteRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L492): `nextNumber`<br>• [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L14): `runTests`<br>• [`test-sheets-unit.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets-unit.js#L11): `test`<br>*(Prior to SQLite adapter: `customerService.getAllCustomers`, `productService.getAllProducts`, `productService.getStockMovements`, `sheetService.readTab`)* |
| `appendRow` | `async (tab: string, obj: Object): Promise<Object>` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L509): `nextNumber`<br>• [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L26): `runTests`<br>*(Prior to SQLite adapter: `sheetService.appendRow`, `productService.createProduct`, `productService.adjustStock`, `customerService.createCustomer`, `settingsService.updateSetting`)* |
| `updateRow` | `async (tab: string, keyColumn: string, keyValue: any, obj: Object): Promise<Object>` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L504): `nextNumber`<br>• [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L35): `runTests`<br>*(Prior to SQLite adapter: `sheetService.updateRow`, `productService.updateProduct`, `customerService.updateCustomer`, `settingsService.updateSetting`)* |
| `deleteRow` | `async (tab: string, keyColumn: string, keyValue: any): Promise<{success: boolean, deletedRowIndex: number}>` | • [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L43): `runTests`<br>*(Prior to SQLite adapter: `productService.deleteProduct`)* |
| `nextNumber` | `async (docType: string): Promise<string>` | • [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L50): `runTests`<br>*(Prior to SQLite adapter: `sequenceService.getNextDocNumber`)* |
| `invalidateCache`| `(tab?: string): void` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L354): `appendRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L414): `updateRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L468): `deleteRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L518): `nextNumber` |
| `getSheetId` | `(): string` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L68): `initSheetsClient`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L205): `getTabSheetId`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L255): `getRows`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L318): `appendRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L372): `updateRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L432): `deleteRow`<br>• [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L9): `runTests` |
| `getCredentialsPath` | `(): string` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L69): `initSheetsClient`<br>• [`test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js#L8): `runTests` |
| `handleGoogleApiError` | `(err: Error, actionDescription?: string): never` | • [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L212): `getTabSheetId`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L264): `getRows`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L328): `appendRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L351): `appendRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L411): `updateRow`<br>• [`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L465): `deleteRow` |

---

### 1.2 `server/src/services/sheetService.js`

| Export | Signature | Callers (File & Function) |
|---|---|---|
| `isConfigured` | `(): boolean` | • [`server/src/index.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/index.js#L8): Startup banner log<br>• [`server/src/controllers/statusController.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/controllers/statusController.js#L1): `getStatus` |
| `TAB_SCHEMAS` | `Record<string, string[]>` | Schema metadata export for validation and setup scripts |
| `PRIMARY_KEYS` | `Record<string, string>` | Primary key column dictionary for tables |
| `readTab` | `async (tabName: string): Promise<Array<Object>>` | • [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L26): `getAllProducts`<br>• [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L179): `getStockMovements`<br>• [`customerService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L23): `getAllCustomers`<br>• [`documentService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L67): `getAllDocuments`<br>• [`documentService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L90): `getDocumentById`<br>• [`settingsService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/settingsService.js#L18): `getSettings`<br>• [`test-sqlite-suite.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sqlite-suite.js#L1): Acceptance check |
| `getRows` | `async (tabName: string): Promise<Array<Object>>` | Compatibility alias to `readTab` |
| `appendRow` | `async (tabName: string, object: Object): Promise<any>` | • [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L74): `createProduct`<br>• [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L76): `createProduct` (initial stock movement)<br>• [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L123): `updateProduct` (manual stock movement)<br>• [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L169): `adjustStock` (stock movement audit)<br>• [`customerService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L68): `createCustomer`<br>• [`documentService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L298): `createDocument`<br>• [`settingsService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/settingsService.js#L37): `updateSetting` |
| `appendRows` | `async (tabName: string, objects: Array<Object>): Promise<void>` | • [`documentService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L301): `createDocument` (batch insert `document_items`) |
| `updateRow` | `async (tabName: string, arg2: any, arg3: any, arg4?: any): Promise<any>` | • [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L110): `updateProduct`<br>• [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L161): `adjustStock`<br>• [`customerService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L98): `updateCustomer`<br>• [`documentService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L331): `updateDocumentStatus` |
| `deleteRow` | `async (tabName: string, keyCol: string, keyVal: any): Promise<any>` | • [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L143): `deleteProduct` |
| `nextNumber` | `async (docType: string): Promise<string>` | • [`sequenceService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sequenceService.js#L14): `getNextDocNumber` |
| `invalidateCache`| `(): void` | No-op compatibility export |

---

## 2. Organization Context Propagation (Tenant Isolation Audit)

### 2.1 Findings on `orgId` and `spreadsheetId`
* **Client Behavior:** In [`client/src/api/index.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/client/src/api/index.js#L6-L11), the frontend checks `localStorage` for `billdesk_org_id` and attaches header `X-Org-ID: <orgId>` to every outgoing request.
* **Server Request Handling:** In [`server/src/routes/api.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/routes/api.js) and all controllers ([`productController.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/controllers/productController.js), [`customerController.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/controllers/customerController.js), [`documentController.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/controllers/documentController.js), [`settingsController.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/controllers/settingsController.js), [`dashboardController.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/controllers/dashboardController.js)):
  - **The header `X-Org-ID` is never inspected, parsed, or passed down.**
  - **There is no authentication middleware on any business endpoint.**
* **Data Layer Behavior:**
  - In [`server/src/config/googleSheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/config/googleSheets.js#L24) and [`server/src/services/sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L63): `getSheetId()` unconditionally returns `process.env.SHEET_ID`.
  - In SQLite: All operations query the single global database file [`data/billdesk.db`](file:///Users/navdeeprao/Desktop/Invoice%20system/data/billdesk.db). None of the tables have an `org_id` column except for the `organizations` table itself.
* **Guest Mode:**
  - Unauthenticated requests ("Guest Mode") execute the exact same queries and access the exact same dataset as logged-in organization admins.
  - Conclusion: Multi-tenant database partitioning documented in architecture diagrams **does not exist in code execution**; the system operates as a single global tenant.

---

## 3. Non-Atomic Read-Then-Write Sequences

Every multi-step write sequence below currently executes without an encompassing `db.transaction()`:

1. **[`documentService.js:createDocument`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L116-L302)**
   - *Sequence:* 
     1. Reads settings ([`settingsService.getSettings`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L147))
     2. Reads customers ([`customerService.getAllCustomers`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L159))
     3. Conditionally inserts customer ([`customerService.createCustomer`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L167))
     4. Increments sequence number ([`sequenceService.getNextDocNumber`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L252))
     5. Loops through items and calls `productService.adjustStock` (read product, update product, insert movement)
     6. Appends document header row ([`sheetService.appendRow`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L298))
     7. Appends line items ([`sheetService.appendRows`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L301))
   - *Risk:* If item insertion fails at step 7, the sequence number is already burned, stock has already been deducted, and a customer has been created, leaving an orphaned partial state.

2. **[`documentService.js:convertEstimateToInvoice`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L338-L383)**
   - *Sequence:*
     1. Reads estimate by ID ([`getDocumentById`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L339))
     2. Calls `createDocument` (multi-step write)
     3. Updates estimate status to `'CONVERTED'` ([`updateDocumentStatus`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L376))
   - *Risk:* If step 3 fails, the invoice was generated and inventory deducted, but the original estimate remains unconverted.

3. **[`productService.js:adjustStock`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L145-L173)**
   - *Sequence:*
     1. Reads all products ([`getAllProducts`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L146))
     2. Calculates `newStock = product.stock_qty + qtyChange` in memory
     3. Updates product table ([`sheetService.updateRow`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L161))
     4. Appends audit log ([`sheetService.appendRow`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L162))
   - *Risk:* Concurrent stock adjustments will both read the same base stock quantity and overwrite each other (lost updates).

4. **[`productService.js:createProduct`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L46-L81)**
   - *Sequence:*
     1. Reads all products ([`getAllProducts`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L47))
     2. Checks duplicate and calculates ID (`PRD-000X`) in JS
     3. Appends product row ([`sheetService.appendRow`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L74))
     4. Appends `stock_movements` row ([`sheetService.appendRow`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L76))
   - *Risk:* Race condition on duplicate product IDs and separate uncommitted stock movement.

5. **[`customerService.js:createCustomer`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L38-L71)**
   - *Sequence:*
     1. Reads all customers ([`getAllCustomers`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L39))
     2. Calculates `CUST-XXXX` ID and validates uniqueness
     3. Appends customer row ([`sheetService.appendRow`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L68))
   - *Risk:* Check-then-act race condition under concurrent registrations.

6. **[`settingsService.js:updateSettings`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/settingsService.js#L41-L46)**
   - *Sequence:* Loops through key-value pairs calling `updateSetting` individually.
   - *Risk:* Non-atomic partial update if any single key fails.

---

## 4. Code that Bypasses `sheetService`

1. **[`server/src/services/orgService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/orgService.js#L6):**
   - Directly requires `server/src/db.js` (`const db = require('../db')`).
   - Executes raw prepared statements (`db.prepare('SELECT ...')`, `db.prepare('INSERT OR REPLACE ...')`) directly against the `organizations` table.
2. **[`server/src/services/sheetProvisioner.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheetProvisioner.js#L1):**
   - Directly requires `googleapis` and executes Google Drive API (`drive.files.copy`, `drive.permissions.create`) and Google Sheets API (`sheets.spreadsheets.create`).
3. **[`server/setup-tabs.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/setup-tabs.js#L2):**
   - Directly requires `server/src/config/googleSheets.js` and calls Google Sheets API directly to inspect and batchUpdate spreadsheet tabs.
4. **[`server/src/migrate.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/migrate.js#L13):**
   - Directly imports `server/src/db.js` and executes `db.exec(schema)` and custom insert transactions.

---

## 5. Use of `_rowIndex` and Cache Behavior

### 5.1 Use of `_rowIndex`
* **[`sheetService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheetService.js#L111):** In `readTab()`, every record is assigned a synthetic `_rowIndex = idx + 2` to preserve Google Sheets row positioning.
* **[`dashboardService.js:getDashboardSummary`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/dashboardService.js#L61):** Sorts `recentDocuments` by `doc_date` descending, using `(b._rowIndex || 0) - (a._rowIndex || 0)` as the explicit secondary tie-breaker.
* **[`documentService.js:getAllDocuments`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L80):** Sorts documents by date, using `(b._rowIndex || 0) - (a._rowIndex || 0)` as the secondary sorting tie-breaker.
* **[`documentService.js:updateDocumentStatus`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L331):** Calls `sheetService.updateRow('documents', existing._rowIndex, updatedDoc)`.
* **[`productService.js:formatProduct`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L11):** Formats output object attaching `_rowIndex: row._rowIndex`.
* **[`customerService.js:formatCustomer`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/customerService.js#L10):** Formats output object attaching `_rowIndex: row._rowIndex`.
* **[`mockData.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/mockData.js):** All seed arrays hardcode `_rowIndex` properties.

### 5.2 Cache Behavior
* **[`sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js#L135-L166):**
  - Uses an in-memory `Map` (`readCache`) with a 5000ms TTL (`CACHE_TTL_MS = 5000`).
  - `getCachedData(tab)` returns deep-cloned JSON copies to avoid mutation pollution.
  - `invalidateCache(tab)` is invoked inside every write function (`appendRow`, `updateRow`, `deleteRow`, `nextNumber`).
* **[`sheetService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheetService.js#L210):**
  - Cache is omitted; queries execute synchronously against local SQLite in microseconds.
  - `invalidateCache()` is exported as a no-op function for interface compliance.

---

## 6. Module System, Test Runner & Lint Commands

| Component | Module System | Test Runner / Command | Lint Command |
|---|---|---|---|
| **Server** (`server/`) | **CommonJS** (`"type": "commonjs"` in [`server/package.json`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/package.json#L6)) | • `node test-sqlite-suite.js` (custom test harness)<br>• `npm run test:sheets` (`node test-sheets.js`)<br>*(No Jest, Mocha, or Vitest)* | None configured in `server` |
| **Client** (`client/`) | **ESM** (`"type": "module"` in [`client/package.json`](file:///Users/navdeeprao/Desktop/Invoice%20system/client/package.json#L5)) | None | `npm run lint` (`oxlint`) |
| **Root** | CommonJS (default) | `npm run test:sheets` | None |

---

## 7. Files and Dependencies Existing Only for Google Sheets

### 7.1 Dependencies
* **`googleapis` (`^144.0.0`)** in [`server/package.json`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/package.json#L18): Only used for Google Sheets API v4 and Google Drive API v3.

### 7.2 Source Files
* **[`server/src/config/googleSheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/config/googleSheets.js):** Initializes `google.auth.GoogleAuth`, resolves service account key paths, and exposes `getSheets()`.
* **[`server/src/services/sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheets.js):** 534 lines implementing Google Sheets v4 API operations, cell range builders (`A1:ZZ`), write queues, and read caches.
* **[`server/src/services/sheetProvisioner.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheetProvisioner.js):** Clones Google Drive master templates and creates new per-org Google Spreadsheets.
* **[`server/setup-tabs.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/setup-tabs.js):** CLI script using `googleSheets.js` to create tabs and headers in Google Sheets.
* **[`server/test-sheets.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets.js) & [`server/test-sheets-unit.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/test-sheets-unit.js):** Verification scripts targeting Google Sheets API.
* **`service-account.json` & `server/service-account.json`:** Google Cloud service account JSON credentials.

---

## 8. Contradictions Between Documentation and Active Code

| Subject | Documentation Claim | Actual Implementation in Code |
|---|---|---|
| **Multi-Tenant Database Isolation** | [`docs/BILLDESK.md:Section 4 & 9`](file:///Users/navdeeprao/Desktop/Invoice%20system/docs/BILLDESK.md#L38): Each organization uses its own isolated spreadsheet database. | [`server/src/routes/api.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/routes/api.js) and controllers do not extract `X-Org-ID`. All requests execute against the single global `SHEET_ID` or single `data/billdesk.db`. No data isolation exists. |
| **Auth Store** | [`docs/BILLDESK.md:Section 2 & 3`](file:///Users/navdeeprao/Desktop/Invoice%20system/docs/BILLDESK.md#L78): Auth Store is `server/data/organizations.json`. | [`server/src/services/orgService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/orgService.js#L68) stores organizations in the SQLite `organizations` table; `organizations.json` was migrated and renamed to `organizations.json.migrated`. |
| **Money Representation** | Project Rules state: *"Money is stored as integer paise in SQLite and converted to rupees only at the API boundary, using helpers in server/src/utils/money.js."* | [`server/src/schema.sql`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/schema.sql#L14), [`productService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/productService.js#L8), and [`documentService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/documentService.js#L9): Money is stored as floating point / `REAL` decimal rupees. `server/src/utils/money.js` does not exist yet. |
| **Server Ports** | [`docs/BILLDESK.md:Section 4`](file:///Users/navdeeprao/Desktop/Invoice%20system/docs/BILLDESK.md#L167): Backend is `localhost:5000` and frontend is `localhost:5173`. | [`server/src/services/emailService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/emailService.js#L5-L6) hardcodes fallback `API_URL = 'http://localhost:5050'` and `APP_URL = 'http://localhost:3002'`. |
| **Database Engine** | [`docs/BILLDESK.md:Section 1`](file:///Users/navdeeprao/Desktop/Invoice%20system/docs/BILLDESK.md#L32): System is powered by Google Sheets API v4. | Active backend data layer has been switched to SQLite via `better-sqlite3` in [`server/src/db.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/db.js) and [`sheetService.js`](file:///Users/navdeeprao/Desktop/Invoice%20system/server/src/services/sheetService.js). |
