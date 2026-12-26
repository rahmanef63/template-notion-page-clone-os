# Notion Page Clone OS (`notion-page-clone-os`) — SvelteKit + Bun + Rust Release-Prep Package

- **Source Repo (legacy Next.js + Convex, kept intact):** `https://github.com/rahmanef63/template-notion-page-clone-os` @ `30dcf8eac2731aa91d2d0a5b5c919e5b7f374d1d`
- **Proposed Isolated Target Branch (requires owner approval before push):** `feat/svelte-rust-candidate-20261227`
- **Canonical Starter Lineage:** `rahmanef63/template-svelte-rust-starter` @ `8ca1be2550b7b9fbfb7f972d8bcaa5c8794cd70d`
- **Schema Coverage:** `2` v1 tables + `1` uncovered tables = **`3` total v2 domain tables**
- **System Runtime Dependency:** `libwebp7` (`libwebp.so.7`) required for Rust backend `brand-pilot`
- **Status:** Local / staging-prep ONLY (not deployed, no live Convex/auth/payment active)

## Quick Local Single-Template Run
```bash
# 1. Copy placeholder env and replace PILOT_OWNER / PILOT_EDITOR with distinct 64-hex local tokens
cp deploy/templates/notion-page-clone-os/.env.example .env.local

# 2. Build Rust + assets + SvelteKit (requires libwebp7 on host or Docker)
bun install --frozen-lockfile
bun run build:all

# 3. Boot single-template isolated service (mounts /v1/notion-page-clone-os/* only)
set -a && source .env.local && set +a
node scripts/start-container.mjs
```

## Health & Fail-Closed Smoke Verification
- `GET http://127.0.0.1:4091/v1/notion-page-clone-os/health` → `200 OK` (`service: "notion-page-clone-os"`, `runtime: "rust"`)
- `GET http://127.0.0.1:4091/v1/notion-page-clone-os/public` → `200 OK` (zero private fields)
- `GET http://127.0.0.1:4091/v1/notion-page-clone-os/public` with unknown `Authorization: Bearer ...` → `401 Unauthorized`
- Any other template route `/v1/<other-slug>/health` → `404 Not Found`

## Reversible Legacy Data Migration
See [migration-plan.md](./migration-plan.md) for the exact reversible v1→v2 dry-run, ID reconciliation, replacement, and rollback runbook.
