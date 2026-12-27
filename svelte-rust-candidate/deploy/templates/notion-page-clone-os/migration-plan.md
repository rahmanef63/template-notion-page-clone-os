# Reversible Legacy Migration Plan — Notion Page Clone OS (`notion-page-clone-os`)

- **Source Commit:** `rahmanef63/template-notion-page-clone-os` @ `30dcf8eac2731aa91d2d0a5b5c919e5b7f374d1d`
- **Schema Transition:** `2` v1 backup tables → **`3`** v2 domain tables (`1` uncovered tables preserved/migrated explicitly)
- **No-Reseed / No-Live-Mutation Rule:** Never reseed production, never overwrite legacy Convex deployments, and never run without an immutable pre-migration backup snapshot.

## 1. Exact Table Inventory
- **Legacy v1 Backup Tables (2):** `siteSettings`, `notion_docs`
- **Uncovered Domain/Feature Tables (1):** `comment_threads`

## 2. Template-Specific Integrity Rules
Historical backup v1 (2 tables: siteSettings, notion_docs) omits comment_threads. Public demo playground is strictly isolated from private owner workspaces. Scope is limited to the three-table Notion template. Preserve the separate application and its data.

## 3. Reversible Cutover Steps (Isolated Staging Only)
1. **Export Pre-Migration Snapshot:** Export both legacy v1 (`backup.ts` / `/v1/notion-page-clone-os/backup`) and full v2 (`/v1/notion-page-clone-os/archive`) from the target staging tenant; record exact byte size and SHA256.
2. **Offline ID Reconciliation (when importing legacy v1 exports):** Run the offline reconciliation check (`tests/contracts.test.js` / `src/lib/inspect.js`) with explicit insert-ID mapping receipts. Stop immediately if any foreign key or alias is ambiguous or unmapped.
3. **Dry-Run Validation (`POST /v1/notion-page-clone-os/check`):**
   - Verify `ok: true`, exact `templateId: "notion-page-clone-os"`, matching `compositionTenant`, zero foreign per-row `tenantId`s, and exact `review.preserved == 1` (for v1) or `0` unexpected drops (for v2).
   - Review the source for every v1 backup (including a media package) and every unmarked v2 archive. Submit `sourceReviewed: true` only after verification. A matching named tenant is still mandatory whenever present.
4. **Atomic Replace (`POST /v1/notion-page-clone-os/import`):**
   - Pass exact current `revision`, matching `"tenant"`, unique `requestId` (idempotent retry protection), and `"confirm": "REPLACE"`.
   - Rust backend commits atomically and stores the exact pre-import state as `checkpoint` before advancing `revision`.
5. **Post-Import Verification:**
   - Re-read `/v1/notion-page-clone-os/archive` and compare table counts (`3` tables) and SHA256 against expected post-migration state.
   - Verify `/v1/notion-page-clone-os/public` exposes zero private/draft/PII rows.

## 4. One-Step Rollback Procedure
- If any post-import check fails (before any new user writes clear the checkpoint), execute:
  ```json
  POST /v1/notion-page-clone-os/rollback
  { "revision": "<current_revision>", "tenant": "<tenant>", "confirm": "ROLLBACK", "requestId": "<unique-id>" }
  ```
- Re-verify `/v1/notion-page-clone-os/archive` SHA256 matches Step 1 byte-for-byte.
- If new writes already cleared the in-memory checkpoint, restore the immutable pre-migration v2 archive saved in Step 1 via `POST /v1/notion-page-clone-os/import`.
