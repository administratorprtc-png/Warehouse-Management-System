# Warehouse Management System — Prototype Specification (Up to Migration 007)

> **Scope Notice:** This document describes the **Warehouse Management System** prototype strictly up to database migration `007_scan_move_and_keterangan.sql` (prior to `008_excel_parity.sql`, `009_drop_raw_password.sql`, and subsequent `next.txt` enhancements). In accordance with the research proposal scope, it focuses on **authentication, role-based access control, barcode/QR scanning, core inventory transactions (Stock In, Stock Move, Stock Out), expiration (MD) evaluation, and administrative monitoring**—excluding reporting/export and label printing features.

---

## 1. System Overview

The **Warehouse Management System (WMS)** is a mobile-first web prototype designed to digitize warehouse stock tracking, shelf/bin (*locator*) organization, and real-time material movement using QR codes and hardware/camera barcode scanners.

Key prototype objectives:
1. Replace manual paper-based stock recording with structured QR/barcode scanning.
2. Enforce role-based access control where new operator registrations require Administrator approval.
3. Support three core warehouse transactions: **Stock In**, **Stock Move**, and **Stock Out**.
4. Prevent duplicate unique item entries within the same locator and automatically flag expired (*MD*) materials.
5. Maintain an immutable audit trail for outbound dispatches and inter-locator relocations.

---

## 2. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS |
| **QR / Barcode Scanning** | Hardware Wedge Scanner (keyboard-emulated input) & Camera Scanner (`html5-qrcode`) |
| **Backend & Database** | Supabase (PostgreSQL, Auth, Row-Level Security, PL/pgSQL RPCs) |
| **Offline Resilience** | Local `localStorage` pending queue (`locator_pending_v2_*`) with manual/auto sync |

---

## 3. Actors & User Role Access Matrix

The system defines two primary actors: **User (Warehouse Operator / Staff)** and **Administrator**, governed by server-side RLS policies (`is_approved()` and `is_admin()`).

| Feature / Page | Guest (Unauthenticated) | Pending User (`approved = false`) | User / Staff (`role = 'staff'`, `approved = true`) | Administrator (`role = 'admin'`, `approved = true`) |
| :--- | :---: | :---: | :---: | :---: |
| **Login (`/masuk`) & Sign Up (`/daftar`)** | Yes | Yes | Yes | Yes |
| **Pending Approval Gate** | No | Yes | No | No |
| **Main Transaction Dashboard (`/`) — Select IN / MOVE / OUT & Batch OUT** | No | No | Yes | Yes *(redirects to `/admin` on `/locators`)* |
| **Locator List (`/locators`) & Add Locator** | No | No | Yes | No *(auto-redirects to `/admin`)* |
| **Rack Scanner (`/lokator/:id`) — Stock IN, MOVE, Manual Input** | No | No | Yes (`staffOnly`) | No |
| **Admin Database (`/admin`) — Locator & Item Monitoring, Soft Delete** | No | No | No | Yes |
| **MD List (`/admin/md`) — Expired Item Monitoring** | No | No | No | Yes |
| **Manage Users (`/admin/pengguna`) — Approve, Change Role, Delete User** | No | No | No | Yes |
| **Data Table (`/admin/table-data`) — Filterable Inventory View** | No | No | No | Yes |

---

## 4. Use Case Overview

1. **Register or Sign Up & Approve User Registration:**
   - New staff register with their Name, Employee ID (`NIK`), and Password.
   - A database trigger (`handle_new_user`) creates a `profiles` record with `role = 'staff'` and `approved = false`.
   - An **Administrator** reviews pending accounts and approves access via `admin_set_user`.
2. **Login:**
   - Both User and Administrator authenticate via NIK + password.
   - Administrators are directed to `/admin`; Staff are directed to the transaction dashboard (`/`).
3. **Select Transaction Type & Perform Stock Transactions:**
   - **Stock In:** User selects or creates a destination locator (`/locators` → `/lokator/:id`) and scans incoming item barcodes (`createItem` → `scan_item` RPC) or enters items manually (`createManualItem`).
   - **Stock Move:** User opens the destination locator (`/lokator/:id`) and scans an existing item's QR/barcode. The `scan_item` RPC detects that the `unique_id` currently resides in a different locator, automatically updates `locator_id`, sets `keterangan = 'MOVE dari [old] ke [new]'`, and inserts an audit row in `item_relocations`.
   - **Stock Out:** User activates the outbound scanner directly on `/` without pre-selecting a locator. Scanned items are looked up from active storage, queued locally, verified, and committed as a batch via `dispatchItem` (`dispatch_item` RPC).
4. **Automated Validations (`<<include>>` / `<<extend>>`):**
   - **Check Duplicate Unique ID:** Rejects same-locator duplicate scans (`SQLSTATE 23505`) and duplicate queue entries during Stock Out.
   - **Validate Expiry Date (MD):** Evaluates item expiration against the current date (`isExpired`) and marks expired items in red (`Expired` vs `Safe`).
   - **Display Duplicate or Error Alert:** Displays visual banners/toasts with acoustic feedback when duplicates, invalid formats, or missing items occur.
5. **Administrative Monitoring:**
   - Administrators monitor all locators, active items, expired (`MD`) items, and user accounts across unified admin pages.

---

## 5. Database Schema & Migrations (`001` – `007`)

### Migration Progression
- **`001_init.sql`**: Initial `locators` and `items` tables with soft-delete support (`deleted_at`).
- **`002_multi_user.sql`**: Multi-user attribution fields (`user_nik`, `user_name`) on items.
- **`003_access_control.sql`**: `profiles` table, `handle_new_user` trigger, `guard_profile_update`, `is_approved()`, `is_admin()`, RLS policies, `get_locator_summary`, `admin_set_user`, and `admin_delete_locator`.
- **`004_manual_items_and_md.sql`**: Support for manual items (`is_manual`, nullable `unique_id`), `md_date`, and `get_item_md_date`.
- **`005_admin_delete_and_view_passwords.sql`**: `raw_password` visibility in `profiles` and `admin_delete_user` RPC.
- **`006_outbound_and_relocation.sql`**: `outbound_transactions` and `item_relocations` tables, `items.status` lifecycle (`in_storage`, `dispatched`, `transferred`), `dispatch_item`, and `relocate_item` RPCs.
- **`007_scan_move_and_keterangan.sql`**: Added `items.keterangan`, atomic `scan_item` RPC (insert or auto-MOVE across locators), and updated `dispatch_item` / `relocate_item` to maintain `keterangan`.

### Core Tables

1. **`profiles`**
   - `id` (UUID, PK, FK → `auth.users.id`), `name`, `nik` (unique), `role` (`'staff' | 'admin'`), `approved` (boolean), `raw_password` (nullable text), `created_at`.
2. **`locators`**
   - `id` (UUID, PK), `code` (unique active locator code), `description` (nullable), `created_at`, `updated_at`, `deleted_at` (soft delete timestamp).
3. **`items`**
   - `id` (UUID, PK), `locator_id` (FK → `locators.id`), `item_name`, `qty` (integer), `unique_id` (nullable text; unique among active rows), `is_manual` (boolean), `md_date` (nullable date), `user_nik`, `user_name`, `status` (`'in_storage' | 'dispatched' | 'transferred'`), `dispatched_at`, `dispatched_by`, `dispatch_note`, `keterangan` (nullable text), `created_at`, `updated_at`, `deleted_at`.
4. **`outbound_transactions`**
   - `id` (UUID, PK), `item_id` (FK → `items.id`), `locator_id` (FK → `locators.id`), `item_name`, `qty`, `unique_id`, `md_date`, `is_expired` (boolean), `order_number`, `destination`, `note`, `user_nik`, `user_name`, `created_at`.
5. **`item_relocations`**
   - `id` (UUID, PK), `item_id` (FK → `items.id`), `from_locator_id` (FK → `locators.id`), `to_locator_id` (FK → `locators.id`), `item_name`, `unique_id`, `qty`, `user_nik`, `user_name`, `note`, `created_at`.

---

## 6. Class Structure & Domain Model

The prototype separates data entities, API/RPC orchestration, and stateless validation utilities:

- **Domain Entities:** `Profile`, `Locator`, `Item`, `OutboundTransaction`, `ItemRelocation`.
- **Service Layer (`WarehouseApiService` / `src/lib/api.ts`):**
  - `createItem(locatorId, itemName, qty, uniqueId, mdDate)` → Calls `scan_item` RPC for Stock In and automatic cross-locator Stock Move.
  - `createManualItem(locatorId, itemName, qty, mdDate)` → Inserts manual items (`is_manual = true`, `unique_id = null`, optional `md_date`).
  - `dispatchItem(params)` → Calls `dispatch_item` RPC to record outbound transactions, reduce/zero `qty`, set `status = 'dispatched'` when depleted, and set `keterangan = 'OUT'`.
  - `relocateItem(params)` → Calls `relocate_item` RPC (implemented at the service/DB level, though UI Stock Move uses `createItem` via `scan_item`).
  - `getLocatorSummaries()` → Calls `get_locator_summary` RPC for locator card statistics.
  - `adminSetUser(userId, approved, role)` → Approves/revokes users and updates roles.
  - `adminDeleteLocator(locatorId)` → Soft-deletes a locator and its active items (`deleted_at = now()`).
- **Utility Layer:**
  - **`ScanParser` (`src/lib/parser.ts`)**:
    - `parseScan(raw)`: Parses canonical strings in the format `{item_name}.{qty}.{unique_id}` from right to left (allowing dots inside `item_name`).
    - `formatScan(scan)`: Reconstructs `{item_name}.{qty}.{unique_id}`.
    - `normaliseLocatorCode(raw)`: Uppercases and trims locator codes, emitting a non-blocking warning if not prefixed like `LOK-*`.
  - **`MdEvaluator` (`src/lib/md.ts`)**:
    - `getMdToken(item)`: Extracts 4 trailing digits (`MMDD`) from `item_name` (e.g., `HXH20-4B12 1102` → `1102`), falling back to `MMDD` from `md_date` for manual items.
    - `getMdDate(item, today)`: Resolves the effective `Date` (`md_date` first, then `MMDD` token in `item_name`).
    - `isExpired(item, today)`: Returns `true` if `mdDate <= endOfToday` (`23:59:59.999`); items without an MD date are treated as `Safe`.
    - `isManualItem(item)`: Identifies manual entries (`is_manual === true`, `unique_id === null`, or `MANUAL-`/`-VACUM`/`manual` naming).

---

## 7. Core Transaction Flows

### 7.1 Stock In
1. Staff opens `/locators` and selects or creates a locator (`AddLocatorModal` via scan or manual input).
2. Staff scans a barcode/QR (`{item_name}.{qty}.{unique_id}`).
3. `ScanParser` validates the format; `MdEvaluator` computes `md_date`.
4. `scan_item` RPC inserts the item with `status = 'in_storage'`, `is_manual = false`, `keterangan = null`.
5. If network/server fails (non-`23505` error), the scan is stored in `pendingQueue` for retry.

### 7.2 Stock Move (Scan-Based Relocation)
1. Staff opens the **destination** locator (`/lokator/:id`) and scans an item that is already in storage under a **different** locator.
2. `scan_item` RPC catches the `unique_violation`, locks the existing active row, verifies `v_existing.locator_id <> p_locator_id`, updates `locator_id` to the new locator, sets `keterangan = 'MOVE dari [old] ke [new]'`, and inserts an `item_relocations` record.
3. If scanned into the **same** locator, `scan_item` raises `23505` and the UI displays a duplicate alert.

### 7.3 Stock Out (Batch Dispatch)
1. Staff opens `/` and scans outbound item barcodes directly (without pre-selecting a locator).
2. The system looks up each active item by `unique_id`, checks expiration (`isExpired`), and adds it to a local batch queue.
3. Staff confirms and submits the batch (`dispatch_item` RPC per item):
   - Inserts a snapshot row into `outbound_transactions`.
   - Sets `keterangan = 'OUT'` on the item.
   - If `p_qty = v_item.qty`, sets `qty = 0` and `status = 'dispatched'`; if partial, subtracts `p_qty` and keeps `status = 'in_storage'`.

---

## 8. Prototype Boundaries & Known Limitations (Pre-`008`)

- **Barcode format:** Strictly `{item_name}.{qty}.{unique_id}` (no multi-format `macro` parser yet).
- **Item `status`:** Only `'in_storage'` and `'dispatched'` are actively transitioned; `'transferred'` exists in the type definition but is not assigned during Stock Move.
- **Relocation RPC in UI:** `relocateItem()` exists in `api.ts` and `007`, but the UI performs Stock Move exclusively through `createItem()` (`scan_item` RPC).
- **Expiration threshold:** Binary evaluation (`Expired` if `<= today`, otherwise `Safe`); no advance warning threshold (e.g., H-7) is implemented.
- **Excluded from this proposal prototype doc:** `008_excel_parity.sql`, `009_drop_raw_password.sql`, `next.txt` enhancements, Excel Export, and QR Label Printing.
