# Career Uttsav — current handoff

This is the **only living handoff** for the Career Uttsav platform (Website, Admin, Partner Portal). Older drafts such as `CareerUttsav_Current_Handoff_2026-11-26.md` are historical. When they disagree with this file, **this file wins**.

**Documentation date:** 10 December 2026 (Asia/Kolkata)
**Evidence labels:** **VERIFIED** (automated test or code inspected in session) · **OPERATOR-REPORTED** (product owner stated; not re-run by Cursor in this update) · **HISTORICAL** (dated log) · **TO VERIFY** (needs host or Meta UI read)

No credentials, connection strings, private keys, or secret values belong in this file. The dated implementation notes below are preserved as history; their old “uncommitted”, “not deployed”, test-count and migration-count statements describe those dates, not necessarily the current state. Use §1, §9p–§9s and §10 for the latest status.

---

## 1. START HERE — production snapshot (9 December 2026)

| Item | Latest supported state |
|------|------------------------|
| **Admin production SHA** | `c8427bb63529337fd549e2aa391aa3302489a969` — pagination release; **OPERATOR-REPORTED DEPLOYED** on 9 Dec. The final cutover transcript was not supplied in this chat; confirm SHA/build ID and authenticated UI if necessary. |
| **Admin previous SHA** | `a6a90a63bd530fd51a19a66baba6bad85f68918e` — seminar catalogue, reporting, WhatsApp quick replies/artwork/FAQ; **VERIFIED from 8 Dec operator cutover output**, local/public HTTP 200. |
| **Website production SHA** | `27f04a0eacec36ae893ba2e290190d9818680921` — 32 public partner logos, links and shared static catalogue; operator deployment success and live acceptance confirmed on 9 Dec. |
| **Partner production SHA** | Latest full SHA **TO VERIFY**. `f56cd17` was the 30 Nov historical baseline, not a confirmed current SHA. Partner was not changed/restarted during the latest catalogue, branding or pagination releases. |
| **Batch 1 registration management** | **CLOSED**, operator-verified 30 Nov. |
| **Production database migrations** | 25 is the **historical** 30 Nov count. Latest count/ledger **TO VERIFY**; do not infer that the later Batch 2, Exotel or stall allocation migrations are either applied or pending. The 8–9 Dec seminar, branding and pagination releases introduced no migration. |
| **Seminar preference reconciliation** | Implementation deployed; production dry run previously READY. Actual production apply is **not evidenced**; treat as outstanding until verified. Do not use the stale fingerprint. |
| **Manual partner branding** | **CLOSED**, live verified by operator. 31 genuine confirmed partners + explicitly retained RV University = 32. |
| **Automated partner logo/URL synchronisation** | **CANCELLED / NOT REQUIRED**, per operator on 9 Dec. Do not implement or re-propose as the next task. |
| **Registration pagination** | Default 50 instead of 10 for all registration types and partial registrations; operator reported deployment done. Authenticated browser check not separately documented. |
| **Latest test evidence** | Catalogue batch: 1,533 Admin tests passed, 33 skipped in default run; separately 33/33 PG integration passed; Partner 103/103. Pagination batch: 2 unit tests and `tsc --noEmit` passed, clean Linux production build. No full regression rerun claimed for pagination. |
| **Prisma / Next / Node** | Prisma 7.9.1, Next.js 15.5.20, Linux Node 20.19.6. |
| **Upcoming event** | Career Uttsav Bengaluru 2026, `evt-001`, 19–20 December 2026. Do not infer public opening hours from the seminar schedule. |
| **Seminar dashboard reporting** | **IMPLEMENTED locally (not tested/deployed in this pass).** Production read-only diagnostic on Admin `c8427bb63529337fd549e2aa391aa3302489a969` confirmed **679** `evt-001` student registrations, **zero unexplained residual** on all 14 seminars. Root cause: dashboard cards used preference-row rollup (`buildBySeminar` → `buildCurrentCatalogueSeminarRows` with pre-canonical keys) while the modal used `seminarTitlesMatch`. Correction unifies on `registrationInterestReportingCategories` / `buildCurrentSeminarInterestItems`, canonical modal filters, Bangalore/Bengaluru city normalisation, `Unknown` city bucket, and demographic `Unknown` buckets. Reference baseline (snapshot, not hardcoded): sem-2026-01 card **182**, modal **71** before fix — both should read **182** canonical after deploy. Historical Funding separate: **66**. |
| **Food coupon upgrade (Lunch Lounge / Refreshment Pass)** | **FROZEN artwork; VERIFIED locally (not deployed).** Immutable **1600×1600** bases + `coupon-layout.json` (SHA-256 lunch `6283bbf0…028a`, refreshment `afb68833…8a440`); `assertCouponArtworkAvailable` checks **both** LUNCH and SNACKS bases; **no further visual changes**. **10 Dec release-readiness verification (disposable PG `career_uttsav_batch1_test` only):** coupon-targeted vitest **67/67**; full vitest **1614 passed, 13 skipped** (231 files); `tsc --noEmit` OK; `prisma validate` OK; `prisma migrate status` **34 migrations, up to date**; `npm run build` OK. **Pending on production:** three migrations not on live ledger at baseline **`151a607`**; operator EC2 read-only preflight (§1.2); Meta templates; commit + coordinated cutover. **Disposable-only ledger drift:** migration `20261210180000` file checksum `dec6d33c…` ≠ disposable applied `e92232de…` (SQL edited after apply); `111000`/`111001` match; **do not hand-edit `_prisma_migrations`**; production fresh `migrate deploy` records current files; `11100100` corrects IST if needed. Details §1.2. |
| **Social media lead attribution (`SOCIAL26`)** | **VERIFIED locally (not deployed).** Registry placement in `lib/lead-attribution/placements.ts`: Lead Source **Social Media**, empty Lead Sub Source, WhatsApp intro *"Hi! I came across Career Uttsav on social media and would like to register."* Public tracking URL: **`https://careeruttsav.in/?ref=SOCIAL26`**. WhatsApp completion uses `registrationAttributionFromEstablishedRecord` (empty sub-source allowed). AUTO-IN26 / AUTO-OUT26 / CABS26 unchanged. **10 Dec verification:** targeted attribution suites **111/111** passed; full `node scripts/run-with-pg-test-env.mjs npx vitest run` **221** files **1580** passed, **13** skipped (2 Exotel/Partner PG files without loopback URLs); `npx tsc --noEmit` passed; `npx prisma validate` passed. QR PNGs regenerated locally (`lead-attribution-qr/SOCIAL26.png`, gitignored). `vitest.config.ts` includes `app/api/public/**/*.test.ts` so public attribution route tests run in CI/local full suite. Disposable DB guard: loopback **`career_uttsav_batch1_test`** via `.env.pg.test.local` only. |

### 1.1 Seminar reporting — production diagnostic (10 December 2026)

**OPERATOR-VERIFIED** on production DB (Repeatable Read, Read Only): event `evt-001`, city tab Bangalore, pooled Supabase destination assertions passed.

| Seminar | Card (before) | Modal (before) | Canonical unique |
|--------|--------------:|-----------------:|-----------------:|
| sem-2026-01 | 182 | 71 | 182 |
| sem-2026-02 | 135 | 60 | 135 |
| sem-2026-03 | 92 | 36 | 91 |
| sem-2026-04 | 138 | 60 | 110 |
| sem-2026-05 | 48 | 21 | 48 |
| sem-2026-06 | 140 | 43 | 140 |
| sem-2026-07 | 157 | 57 | 157 |
| sem-2026-08 | 96 | 35 | 96 |
| sem-2026-09 | 70 | 33 | 61 |
| sem-2026-10 | 123 | 43 | 123 |
| sem-2026-11 | 59 | 59 | 32 |
| sem-2026-12 | 126 | 50 | 124 |
| sem-2026-13 | 152 | 69 | 105 |
| sem-2026-14 | 177 | 44 | 177 |

Funding historical canonical count: **66**.

**Code status:** unified reporting implemented in `lib/seminar-reporting-membership.ts`, `lib/seminar-analytics-city.ts`, `lib/build-live-seminar-breakdown.ts`, `features/dashboard/student-registration-section.tsx`, `features/dashboard/seminar-program.tsx`. Regression tests added in `lib/seminar-reporting-unified.test.ts`. **Not committed, not deployed, consolidated verification pending.**

**WhatsApp seminar broadcasts** still use `lib/messaging/seminar-registrants.ts` (`seminarTitlesMatch` only) — **not changed** in this batch; align when messaging is separately authorised.

### 1.2 Food coupon release — final readiness (10 December 2026)

**Scope:** Admin repo only. **Production baseline for this batch:** `/var/www/careeruttsav/admin` at **`151a60766de37966f2c992dfc2a3956450a063e4`** (Social Media lead attribution). **No production DB access, migrations, commits, or deploy in this verification pass.**

#### Artwork (frozen)

- Approved bases unchanged on disk; tests assert static pixels outside authorised dynamic regions (`coupon-image.test.ts` 8/8).
- Sample regeneration + jsQR decode: four filenames under `public/coupons/samples/`.
- Legacy artwork preparation and reference analyser scripts are retired and excluded from the release.

#### Migration integrity (three pending on production)

| Migration | Role |
|-----------|------|
| `20261210180000_coupon_refreshment_serving_slots` | `CouponRedemptionServingSlot` enum; UTC→IST backfill; unique `(couponId, redeemedOn, servingSlot)` |
| `20261211100000_coupon_employee_soft_delete` | `coupon_employees.deletedAt`; `coupons.revokedAt`; partial unique mobile |
| `20261211100100_coupon_serving_slot_ist_correction` | Idempotent re-backfill with correct UTC-stored `redeemedAt` → IST |

- **Production:** expect **none** of the three in `_prisma_migrations` until release window.
- **Disposable `career_uttsav_batch1_test`:** all three **applied**; historical local checksum audit — **only `180000` mismatch** (file updated after disposable apply). Original SQL for ledger `e92232de…` **not recovered** (not in git; naive-IST variants do not match). **Approved resolution without ledger edits:** treat mismatch as **local disposable drift**; production deploy applies **current** `migration.sql` files; `11100100` fixes slot classification if an environment ever ran an older `180000` body.
- **Historical preservation:** migrations add columns and reclassify `servingSlot`; they do **not** delete `coupon_redemptions` rows. Ambiguous 13:00–14:59 IST snacks → `REFRESHMENT_HISTORICAL_AMBIGUOUS`.

#### Employee deletion + redemption concurrency (**VERIFIED** after row-lock fix)

- Delete: `$transaction` with `SELECT … FOR UPDATE` on active employee, then `deletedAt` + `revokedAt` on employee-issued coupons only (`employee-store.ts`).
- Redeem: default path runs in one `$transaction`; lock order **employee → coupon** (`FOR UPDATE`) before insert (`createPrismaRedemptionStore` in `redeem.ts`). Delete locks **employee → coupons** in the same order to avoid deadlocks.
- PG: `employee-delete.pg.integration.test.ts`, `employee-delete-redeem-race.pg.integration.test.ts` (sequential + 20× concurrent stress).
- Re-add mobile / partner entitlements: unchanged; Admin `requireAdminUser` on employee APIs.

#### Production identity guard

- `lib/server/production-database-guard.ts` — reuses `parseDatabaseUrlSafe` / `assertExpectedDatabaseDestination` from seminar reconciliation tooling.
- **Approved production:** host `aws-0-ap-southeast-1.pooler.supabase.com`, port `5432`, database `postgres`, Supabase project ref fingerprint SHA-256 `488287d0…d8ba` (ref itself not stored in repo).
- Rejects: loopback, disposable DB names (`career_uttsav_batch1_test`, replay name, …), K2Fi database names, wrong Supabase project fingerprint.

#### Production read-only preflight (operator on EC2 — NOT RUN by Cursor)

**Standalone inspectable scripts** (transfer + SHA-256 verify before run; **no** `curl | bash`):

```bash
cd /var/www/careeruttsav/admin
# Do not export DATABASE_URL — unset if present; credentials load only from .env.local inside TS
chmod +x scripts/run-production-coupon-release-preflight.sh
scripts/run-production-coupon-release-preflight.sh
```

- **Core:** `lib/server/coupons/coupon-release-preflight.ts` — guards use `SHOW …` **`.rows`**; diagnostics include column types **before** timestamp SQL, all-events serving-slot + `redeemedOn` mismatches, global duplicate groups, full migration ledger, baseline **31** vs ledger, release trio absence check, `indexdef`; `current_database()` verified after connect; errors sanitized.
- **Production entry:** `scripts/production-coupon-release-preflight.ts` — reads `.env.local` only (no shell `DATABASE_URL`); `production-database-guard.ts` unchanged.
- **Replay test:** `scripts/production-coupon-release-preflight.replay.ts` + `coupon-release-preflight-replay.pg.integration.test.ts` (replay DB only).
- **EC2 transfer:** `scripts/PRODUCTION_COUPON_PREFLIGHT_TRANSFER.md` (manifest, SHA-256, SCP, isolated `~/cu-coupon-preflight` run).

#### Clean migration replay (**VERIFIED 10 December 2026**)

- **Executed** on loopback **`career_uttsav_coupon_migrate_replay`** only; **`career_uttsav_batch1_test` not modified** (still 34 migrations with known `180000` ledger drift).
- Driver: `scripts/run-coupon-migration-clean-replay.mjs`; baseline artefact: `scripts/replay-baseline-151a607/` (from `git archive 151a607 prisma`).
- **Results:** 31 baseline + 3 release = **34** migrations; **34/34** ledger checksums **match** files (`verify-migration-ledger-checksums.mjs`); synthetic `replay-fixture-*` rows preserved; IST slots LUNCH / MORNING / HISTORICAL_AMBIGUOUS / AFTERNOON; `coupon-migration-clean-replay.pg.integration.test.ts` **6/6**; delete/redeem race tests **3/3** on batch1; `npx prisma validate` OK against replay URL.
- Env: `CAREER_UTTSAV_COUPON_REPLAY_PG_URL` in `.env.pg.test.local` (gitignored).

#### Deployment packaging (release artefact — not `.next`-only)

1. WSL/Linux isolated `git archive` of approved commit.
2. `npm ci`, `prisma generate` (dummy URL), `npm run build`.
3. Ship: **`.next`** (no cache), **`public/coupons/`** (bases + layout), **`public/fonts/LiberationSans-Regular.ttf`**, **`prisma/migrations/`** (three new), **generated `node_modules/.prisma`**, matching Linux `node_modules` if lockfile changed (this batch: large local diff — verify lockfile at cutover), `package.json` / lockfile, optional `SHA256SUMS.txt`.
4. **Old app at `151a607` is incompatible** with `servingSlot` schema — cutover and migrate must be paired; rolling back app without DB restore leaves DB ahead of code.

#### Coordinated production procedure (operator)

1. Verified Supabase backup (§5).
2. Read-only preflight **before** migrate (script skips serving-slot section if column absent).
3. Confirm **no active WhatsApp campaigns** (read-only count).
4. Stop PM2 `careeruttsav-admin` only.
5. `npx prisma migrate deploy` (three migrations).
6. Read-only preflight **after** migrate (serving-slot aggregates + duplicate slot violations).
7. Fast-forward app + staged artefact; restart; health :3002 + HTTPS.
8. Post-migration integrity: zero duplicate `(couponId, redeemedOn, servingSlot)`; review ambiguous refreshment counts.
9. Controlled acceptance on `/food`, `/gate`, `/coupons` (no live mass WhatsApp).

#### Safe recovery

- **App-only rollback** to pre-release `.next` **unsafe** once migrations applied — old binary cannot run against new schema.
- **Recovery without losing redemptions:** restore **previous application build** only if migrations are **not** applied; if migrations applied, either deploy **new** app or restore DB from pre-migrate backup (loses unrelated writes after backup) — prefer **forward-fix** (keep DB, deploy new app). Coupon redemption rows are append-only; migration is additive/reclassify, not destructive.

#### Remaining blockers

- Uncommitted local coupon/employee/migration work; no push.
- Operator production preflight + backup + migrate window.
- Meta template approval for food coupons.
- Confirm production migration ledger at `151a607` matches expectation (25 vs 28+ historical counts).
- Disposable `180000` checksum drift: use **approved** replay DB (`COUPON_MIGRATION_CLEAN_REPLAY_PLAN.md`), not batch1 reset.
- Transfer + checksum-verify new preflight scripts before first production run.

**Paste into a new chat:** Read the attached `CAREERUTTSAV_CURRENT_HANDOFF.md` completely and treat it as the living handoff. Admin `D:\Work\CareerUttsavAdmin`, Partner `D:\Work\CareerUttsavPartner`, Website `D:\Work\CareerUttsav2026`. Admin production reported `c8427bb…9a969`, Website verified `27f04a0…0921`; latest Partner SHA and production migration ledger need verification. Manual partner branding is finished; automatic partner logo synchronisation is NOT required. Do not run production changes, migrations, commit, push or deploy without explicit operator authorization. Follow the latest deployment rules and outstanding items below; do not treat old dated phase notes as fresh deployment instructions.

---

## 2. Repositories and paths

| Surface | Local (Windows) | Production (EC2) |
|---------|-----------------|------------------|
| Website | `D:\Work\CareerUttsav2026` | `/var/www/careeruttsav/website` (static Nginx) |
| Admin | `D:\Work\CareerUttsavAdmin` | `/var/www/careeruttsav/admin` (Next.js, PM2 `careeruttsav-admin`, port **3002**) |
| Partner | `D:\Work\CareerUttsavPartner` | `/var/www/careeruttsav/partner` (Next.js, PM2 `careeruttsav-partners`) |

**Database:** Supabase-hosted PostgreSQL **17.x**, Prisma `public` schema. Pooled host documented in Nov 2026 handoff; credentials only in production `.env.local`.

**Branch:** `main` on all three (verify before deploy).

**Live endpoints:** `https://careeruttsav.in/`, `https://admin.careeruttsav.in/` (3002), `https://partners.careeruttsav.in/` (3001). EC2 Ubuntu, `ubuntu@65.2.156.37`. Nginx serves the website statically. Admin/Partner use PM2. The Partner path in the table is historical; confirm actual PM2 cwd before a Partner deployment.

**Git remotes (observed):** Admin `harshwork9998/CareerUttsavAdmin`, Website `harshwork9998/CareerUttsav2026`. WSL Admin path `/mnt/d/Work/CareerUttsavAdmin`, Windows user workspace on D:; WSL home `/home/marte`.

---

## 3. Registration management — Batch 1 (CLOSED)

### 3.1 Scope

**Migration:** `prisma/migrations/20261130120000_registration_management_batch1/migration.sql`

**Delivered capability (summary):**

- Category phone **last-10** normalization columns on `registrations` (school, partner registration, student ambassador).
- **`registration_category_phone_duplicate_allowances`** — per `(eventId, kind, phoneLast10)` capacity (`maxRows`, default 1; legacy pairs seeded at **2**).
- **Partial unique indexes** per category phone per event, excluding rows with **`legacyCategoryPhoneDuplicateGroupId`** set (legacy exemption).
- **`partial_registration_remarks`** and **`partial_registration_dismissals`** for consolidated partial-registration ops.
- **Advisory-lock–serialized** trigger functions enforcing category-phone capacity on insert/update; reconcile on delete / phone change.
- Application helpers: `lib/registration-legacy-phone-duplicates.ts`, category duplicate preflight/assessment SQL, admin APIs for partial dismiss/remarks, superuser delete guards, integration tests.

**Out of scope for Batch 1 migration naming** but shipped in the same Admin release window: concurrent **Admin panelist seat save** hardening (transactional plan inside `seminar-panelist-seat-service`), speaker photo upload on admin roster — separate features; Batch 1 closure refers to **registration / phone-duplicate governance** only.

### 3.2 Approved legacy duplicate exceptions

Management approved **exactly two** legacy duplicate pairs (four registration rows total). **All four rows must be retained** in production; capacity allows **two rows** per normalized phone key for each pair only when the row id set matches the approved list.

| Category | Registration IDs (preserve) | Rule |
|----------|------------------------------|------|
| `partner_registration` | `reg-15ji4y9nz`, `reg-hivqvh5nz` | Same event + same normalized partner-contact phone; `maxRows = 2`; both rows tagged with shared `legacyCategoryPhoneDuplicateGroupId` |
| `student_ambassador` | `reg-hurdxnjh2`, `reg-q5zacukx5` | Same event + same normalized ambassador phone; same allowance semantics |

**Strict uniqueness for all other rows:** partial unique indexes apply when `legacyCategoryPhoneDuplicateGroupId` IS NULL; triggers enforce `maxRows = 1` unless an allowance row exists. Third duplicate on the same key → `duplicate_category_phone` or unique-index violation.

**Classification logic** (migration SQL + app): `registration_is_exact_approved_legacy_pair`, `registration_approved_legacy_ids`, and TypeScript `classifyCategoryPhoneDuplicateGroup` / `isApprovedLegacyDuplicateIdSet`.

**Do not publish** production mobile numbers in tickets or this handoff; use registration ids and event id for support. Preflight: `scripts/assess-registration-phone-duplicate-groups.sql` (ids only).

### 3.3 Initial production migration failure (30 November 2026)

**OPERATOR-REPORTED sequence:**

1. Verified Supabase backup taken using the established EC2 procedure (see §5).
2. `npx prisma migrate deploy` applied migrations through Batch 1.
3. **Failed** on Batch 1 at creation of partial unique index **`registrations_partner_reg_phone_per_event_key`** (migration line ~92 in the **original** file order).

**Root cause (VERIFIED from migration source):**

The **original** statement order was:

1. Backfill `*PhoneLast10` columns from raw phone fields.
2. Create allowance table.
3. **Create partial unique indexes** (partner row requires `legacyCategoryPhoneDuplicateGroupId IS NULL`).
4. **Then** create helper functions, **seed allowances**, and **set** `legacyCategoryPhoneDuplicateGroupId` on the four approved rows.

At index creation time, both approved partner rows already shared the same `partnerRegContactPhoneLast10` but **still had NULL** group ids → PostgreSQL correctly rejected the unique index build. Ambassador index had the same ordering risk.

This was **not** a misclassification of ids; it was **ordering**: exemption metadata must exist **before** enforcing uniqueness on non-legacy rows.

### 3.4 Successful production rollback

**OPERATOR-REPORTED:** Database rollback after the failed deploy was **verified** (restore from pre-migration backup / platform procedure). Both portals were restored to **previous releases** before the corrected migration was attempted again.

**Cursor note:** Rollback success is **operator-confirmed**, not re-executed in this documentation pass. Exact backup filename for the 30 November attempt was **not recorded in repo** — locate under §5 path pattern `admin-pre-release-*.dump`.

### 3.5 Migration correction (minimal)

**Single change:** Reorder `migration.sql` only — **no new migration folder**, **no schema.prisma drift**.

**Correct order:**

1. Columns, backfills, support tables, FKs, non-unique indexes.
2. Legacy helper functions.
3. **INSERT** duplicate allowances + **UPDATE** `legacyCategoryPhoneDuplicateGroupId` for approved pairs.
4. **CREATE** partial unique indexes.
5. Reconcile functions and triggers.

Header comment in the migration file documents Prisma 7.9.1 non-atomic `migrate deploy` behavior and recommends **`psql --single-transaction`** with `ON_ERROR_STOP` for disposable verification.

### 3.6 Final production deployment (30 November 2026)

**OPERATOR-REPORTED:**

- Corrected Batch 1 migration applied successfully; **`prisma migrate status` → 25 migrations, schema up to date.
- Admin **`6decee8edd7ce797d6562f2be319712b79102161`** and Partner **`f56cd17`** deployed.
- **Production functional verification: passed** (operator smoke — not duplicated by Cursor after deploy).

---

## 4. Migration procedure (historical Batch 1 guidance, amended for current safety)

### 4.1 Production (`prisma migrate deploy`)

| Step | Requirement |
|------|-------------|
| 1 | **Backup** to `/home/ubuntu/secure-backups/careeruttsav/` (§5); `test -s` and `pg_restore -l` |
| 2 | `cd /var/www/careeruttsav/admin` · `git pull` approved SHA |
| 3 | `npx prisma migrate deploy` only after backup verified |
| 4 | Generate/build in isolated Linux WSL, verify package and dependency compatibility, stage on EC2, then controlled cutover (§9s). Do not build on the resource-constrained EC2 host by default. |
| 5 | On **failure**: stop the release; inspect the ledger and partial DDL. Recovery/restore requires explicit operator authorization and a plan accounting for concurrent production writes. Never automatically overwrite the live database or blindly rerun a failed migration. |

**Prisma 7.9.1:** Each SQL statement in a migration file may auto-commit. A mid-file failure can leave **partial DDL** and a failed row in `_prisma_migrations`. Recovery requires DBA/operator playbook (restore or manual revert), not blind re-run.

### 4.2 Disposable / rehearsal atomicity (local only)

**VERIFIED** on loopback database `career_uttsav_batch1_test` (not production):

```bash
psql "$DISPOSABLE_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -f prisma/migrations/20261130120000_registration_management_batch1/migration.sql
```

Induced-failure rehearsal (optional): `scripts/verify-batch1-psql-single-transaction.mjs` on `career_uttsav_batch1_rollback_probe` — confirms failed mid-script apply rolls back when using **`--single-transaction`**.

Pre-migration **legacy pair** rehearsal: `scripts/verify-batch1-approved-legacy-pg.mjs` (strips Batch 1, seeds four approved ids with duplicate phones, applies migration, asserts allowances and reject-third-insert). Uses **Career Uttsav `.env.local` only** — not K2Fi env.

---

## 5. Database backup locations (production)

| Item | Location |
|------|----------|
| **Directory** | `/home/ubuntu/secure-backups/careeruttsav/` |
| **Naming** | `admin-pre-release-<UTC timestamp>.dump` (custom format `pg_dump -Fc`) |
| **Permissions** | `umask 077`; directory restrictive |
| **Binaries** | `/usr/lib/postgresql/17/bin/pg_dump`, `pg_restore` |
| **Connection parse** | From Admin `.env.local` `DATABASE_URL` → `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSLMODE` — **never** set `PGDATABASE=DATABASE_URL` |

Full copy-paste backup script: **HISTORICAL — Nov 2026 handoff §3** (`CareerUttsav_Current_Handoff_2026-11-26.md`), reproduced in Admin deploy runbooks. **Always** verify non-zero size and `pg_restore -l` before migrations.

**30 November 2026 Batch 1 attempt:** Operator confirmed a verified backup preceded deploy; **exact dump filename TO VERIFY** on EC2: `ls -lt /home/ubuntu/secure-backups/careeruttsav/admin-pre-release-*.dump | head`.

**8 December 2026 backup evidence (latest documented):** Full `pg_dump` was refused by Supabase (`permission denied for schema auth`); use `--schema=public` for the authorized role, not a claim of complete platform backup. Fresh catalogue release dump `/home/ubuntu/careeruttsav-db-backups/pre-catalogue-release-a6a90a6-brl24y/production-public.dump` (1,079,400 bytes), SHA256 verified, `pg_restore --list` and `pg_restore --file=/dev/null` passed; 10 required table-data entries checked. Earlier reconciliation dump `/home/ubuntu/careeruttsav-db-backups/pre-seminar-reconciliation-public-tmU5A2/production-public.dump` (1,037,826 bytes). Neither was a test restore. Obtain a fresh, verified backup before any historical reconciliation or schema change. No new database backup was required for the UI-only pagination deployment. Use the verified database destination guard, and never print the URL or credentials.

---

## 6. Automated test evidence (pre–final deploy)

*Distinct from §3.6 operator production smoke.*

| Check | Result | Evidence type |
|-------|--------|---------------|
| Admin Vitest full suite | **1325 passed** | **VERIFIED** (local, disposable PG env for integration file) |
| Partner Vitest | **90 passed** | **OPERATOR-REPORTED** |
| `registration-category-phone-triggers.pg.integration.test.ts` | **3/3** | **VERIFIED** on `career_uttsav_batch1_test` |
| Pre-migration legacy seed + `psql --single-transaction` Batch 1 | `migration_ok: true` | **VERIFIED** (`scripts/verify-batch1-approved-legacy-pg.mjs`) |
| psql single-transaction rollback probe | `single_transaction_rollback_ok: true` | **VERIFIED** (`scripts/verify-batch1-psql-single-transaction.mjs`) |
| `npx prisma validate` | Valid | **VERIFIED** |
| `npm run build` (Admin) | Success | **VERIFIED** |

**Disposable databases (local loopback only, never production):** `career_uttsav_batch1_test`, `career_uttsav_batch1_rollback_probe`. Protected K2Fi database names must not be targeted (see `scripts/disposable-pg-bootstrap.mjs` guard list if used).

---

## 7. Production functional verification (operator)

**OPERATOR-REPORTED — not automated in CI:**

- Batch 1 deploy succeeded after correction; **25 migrations** applied.
- Admin and Partner portals restored after rollback, then upgraded to final SHAs above.
- Operator **functional verification passed** on live environment (registrations, duplicate governance behavior, partner/seminar flows as exercised manually).

Cursor did **not** re-run production checks for this handoff update. Treat this section as the authoritative **go-live acceptance** for Batch 1.

---

## 8. Lessons learned

1. **DDL order matters for partial unique indexes.** Any exemption column must be populated (or indexes must exclude conflicting rows) **before** creating uniqueness constraints that assume exempt rows are already marked.
2. **Prisma `migrate deploy` ≠ one transaction.** For large DDL migrations, plan for failure mid-file: backup, restore playbook, and optional `psql --single-transaction` rehearsal on disposable DB.
3. **Pre-migration duplicate assessment** must pair **registration ids** with normalized phones; approved legacy pairs are an **exact id set**, not “any duplicate.”
4. **Never skip backup verification** (`test -s`, `pg_restore -l`); a zero-byte dump was a prior incident on this host.
5. **Re-deploy apps after DB rollback** — portals were rolled back to prior releases when migration failed; database and application versions must stay paired.

---

## 9. Release history (excerpt)

### 2026-11-30 — Batch 1 CLOSED

- **Migration:** `20261130120000_registration_management_batch1` (corrected statement order).
- **Admin:** `6decee8edd7ce797d6562f2be319712b79102161`.
- **Partner:** `f56cd17`.
- **DB:** 25 migrations.
- **Outcome:** Initial index-order failure → verified backup rollback → corrected migration → deploy → operator verification **passed**.

### 2026-11-25 and earlier

WhatsApp channel invite migration, post-registration QR timestamp, campaigns foundation, partner communication timer, venue coordinates, footer legal entity — see **HISTORICAL** `CareerUttsav_Current_Handoff_2026-11-26.md` until those sections are folded forward in a future edit.

---

## 9b. Batch 2 Phase 1 — WhatsApp growth scheduling (30 November 2026)

**Status:** implemented locally. Not committed, not deployed. No production rows were modified. **No database migration.**

**OPERATOR-REPORTED production evidence:** normal registrations keep Instagram +10s, Channel +30m, Parent +1h, Friend +3h. `CU-BLR-2026-00206` and `CU-BLR-2026-00207` were pending on that schedule. Four trigger rows created `2026-11-30 07:17:21.576 UTC` had `dueAt` values of Instagram `2026-11-25 11:42:31.534`, Channel `12:12:21.534`, Parent `12:42:21.534`, Friend `14:42:21.534` UTC, and identical `sentAt` `2026-11-30 07:17:21.045 UTC` (12:47 IST). The operator deleted test registration `CU-BLR-2026-00202`. Null registration numbers from a LEFT JOIN are not one registration.

**Root cause (code, matched to those timestamps):**

- Those `dueAt` values are exactly `2026-11-25 11:42:21.534 UTC` plus 10s / 30m / 1h / 3h. That is `postRegistrationGrowthDueAt` applied to a 25 November entry-pass time.
- Deleting a registration cancelled the WhatsApp thread and pending triggers, but left `postRegistrationEntryPassDeliveredAt` on the conversation.
- `markPostRegistrationEntryPassDelivered` writes that column only when it is null, so a later completion on the same number kept the 25 November anchor.
- If the completion path did not insert trigger rows, `recoverMissingPostRegistrationGrowthSchedules` inserted four new `PENDING` rows from the stored timestamp. They were created on 30 November already overdue.
- The same worker tick lists every due row and dispatches them together. `processPostRegistrationGrowthTriggers` captures `now` before recovery inserts the rows, and `markSent` writes that captured time. `createdAt` is the database default at insert, 531ms later. `sentAt` before `createdAt` is that same-tick order, not a reconciliation flag. `SENT` is written only after Meta dispatch reports `failed === 0`. These four rows are real dispatches.
- Normal registrations prove the delay math. A late worker can also send every overdue kind together; the inherited 25 November anchor is what made all four overdue at creation. This is not a Batch 1 schema defect.

**Correction:**

- Registration delete now clears `postRegistrationEntryPassDeliveredAt`.
- A registration with no growth rows yet records its own QR-accept time, replacing a stale anchor. Rows that already exist keep their anchor.
- Recovery skips an entry-pass time more than 5 seconds before `registrations.registeredAt`.
- Before claim, overdue `PENDING`/`CLAIMED` rows for that registration are rewritten with the original gaps and saved on `dueAt`. `SENT` and `CANCELLED` rows are not updated and are not recreated.

**Overdue spacing:** group by registration. Walk Instagram, Channel, Parent, Friend, skipping cancelled kinds. The gap is the later kind’s delay minus the earlier kind’s delay (Instagram→Channel 29m 50s, Channel→Parent 30m, Parent→Friend 2h, and a cancelled middle kind keeps that original span). The first overdue kind stays due and can send on this tick. Each later kind is moved to `anchor + gap` when that time is still in the future. If the gap from an already-sent kind has elapsed, the next overdue kind sends now and the rest are spaced from now. A future `dueAt` moves only when it is early by more than the 5 second poll interval. Future messages are not pulled forward. The updated `dueAt` is what the next process, including after a restart, reads. Claim and the unique `(registrationId, kind)` key are unchanged. Channel opt-out and the 24-hour customer-service window still cancel at send time.

**Local verification (30 November 2026):** WhatsApp and partial-registration tests 473 passed. Full Admin `vitest run` 173 files, 1341 tests, passed. `npm run build` passed. No production, Supabase, or K2Fi access. No WhatsApp sends.

## 9c. Batch 2 Phase 2 — Daily attendance and gate scanner (30 November 2026)

**Status:** implemented locally. Not committed, not deployed. Phase 1 WhatsApp scheduling is unchanged. Coupons were not started. Production and Supabase were not contacted.

**Migration:** `prisma/migrations/20261130160000_daily_registration_attendance/migration.sql`

- `AdminRole` gains `gate_operator` and `food_operator`.
- New table `registration_attendances`: registration id, IST calendar `DATE`, server `checkedInAt`, optional operator id. Unique on `(registrationId, attendanceDate)`. Registration delete cascades.
- Existing `registrations.checkInTime` is copied onto the IST date of that timestamp. Rows with a null `checkInTime` are not given an attendance row. The registration row itself is not rewritten.

**Check-in behaviour:** one successful attendance row per registration per Asia/Kolkata date, including dates outside 19–20 December 2026. The server clock chooses the date. A unique-index conflict is the second simultaneous scan and returns already-checked-in today. `checkInTime` is set on the first attendance and kept after that. Status becomes `Checked In` on the first attendance and stays there; a previous day does not block the next day. A QR is looked up as a registration number and, if that misses, as a registration id, so passes already issued with the registration id still scan. Typed registration numbers are unchanged.

**Students table:** Day 1 (19 December 2026) and Day 2 (20 December 2026) show Present or an em dash. Other dates stay in attendance history and do not mark either day.

**`/gate`:** camera scanner plus registration-number entry, no Admin sidebar. The same check-in API and scanner component serve the existing event check-in page. The gate camera keeps running and ignores the same code until a different code is seen. `/food` is only a notice that coupon scanning is not available.

**Roles:** Gate Operator can open `/gate` and the check-in API, including the event-name list used by that page. Food Operator can open `/food` only. Both receive 403 from Admin module APIs. Admin (`user`) and Superuser keep their current modules and can also check in. Only the existing superuser user-management routes can assign these roles. A role change increments `authVersion`, so the previous session stops validating.

**Checked In consumers left as lifetime status:** dashboard check-in counts and the event scanner’s checked-in / remaining totals still use registration status or `checkInTime`. They do not reset each morning. The day columns are the daily record.

**Local verification:** `npx prisma validate` passed. Full Admin `vitest run` 176 files, 1359 tests, passed. PostgreSQL integration on loopback `career_uttsav_batch1_test` (the already configured disposable database): uniqueness, one-of-two concurrent inserts, delete cascade, and IST backfill, 4 passed. That disposable database had this migration applied and marked applied. `npm run build` passed. No K2Fi environment file was opened.

## 9d. Batch 2 Phase 3 — Coupon management (30 November 2026)

**Status:** implemented locally. Not committed, not deployed. Phase 1 scheduling and Phase 2 attendance are unchanged. No WhatsApp message was sent. Production, Supabase, and the K2Fi environment were not contacted.

**Navigation:** Admin (`user`) and Superuser have a Coupons tab with Partners / Universities and Employees. Gate Operator and Food Operator cannot open `/coupons` or the coupon APIs. Food redemption remains Phase 5. `/food` is still only the notice that scanning is not available.

**Partners / Universities:** cards are built from `partners.portalRepresentatives` for event `evt-001` only. Each card shows the institution, representative name, designation, mobile number, any extra stored representative fields, and whether a coupon pair already exists. Selection and Send stay inside that card. There is no second editable representative directory and no Send that covers every university.

**Employees:** name, designation, institution, and mobile number are required. Add, edit, search, Excel template download, and `.xlsx` / `.csv` upload are in the Employees tab. Invalid rows and duplicate mobiles are reported. A duplicate does not overwrite an existing employee.

**Identity:** one recipient per normalized Indian mobile for this event, then one lunch coupon and one snacks coupon. `+91`, `91`, and a leading zero collapse to the same 10-digit number. The database unique keys are `(eventId, mobileLast10)` on recipients, `(recipientId, mealType)` and `token` on coupons, and `(couponId, redeemedOn)` on redemptions. A repeated or concurrent issue reuses the pair. The stored name, designation, and institution are the first issuance. Reordering representatives, or editing a name or designation, does not create another pair. Changing a source mobile number does not move the tokens. The new number is a new identity only when it is issued and does not already have a pair.

**Images:** each meal is rendered as its own 1080×1350 PNG with Career Uttsav branding, a LUNCH COUPON or SNACKS COUPON heading, the stored recipient details, one QR code, and the once-per-day instruction. The QR payload is `cu-food-coupon:` plus a random token, so it is not a registration entry payload. The same token renders the same QR. Tokens are not returned by the issue API.

**Delivery:** the approved template is `career_uttsav_food_coupons`, English, image header, named body variables `recipient_name` and `coupon_type`, two messages per recipient. The implementation does not depend on a Utility classification. During Phase 3, Send was disabled and coupons stayed `NOT_SENT`. Phase 4 enables Send. See §9e.

**Migration:** `prisma/migrations/20261130180000_coupon_management/migration.sql`. It creates `coupon_employees`, `coupon_recipients`, `coupons`, and `coupon_redemptions`. It does not read or rewrite partner representative JSON.

**PostgreSQL:** the Admin `.env.local` database URL is Supabase and was refused. The K2Fi environment file was not opened. The disposable database password is not in the current process, so migration `20261130180000_coupon_management` was not applied and `coupon-management.pg.integration.test.ts` skipped. The same skip applied to the existing attendance and category-phone PostgreSQL files. The migration SQL and the constraint tests are ready for `career_uttsav_batch1_test` when that local URL is supplied as `CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL`.

**Local verification (30 November 2026):** `npx prisma validate` passed. Full Admin `vitest run`: 179 files passed, 3 PostgreSQL files skipped, 1369 tests passed, 11 skipped. Coupon image pixels were matched back to the QR matrix of the exact `cu-food-coupon:` token. `npm run build` passed, including `/coupons` and the coupon APIs. The coupons screen was not opened in a browser because loading the Admin app would use the Supabase URL in `.env.local`.

**Identity limits that remain:** the first issuance owns the printed name and institution; a later shared record does not rewrite it. A changed mobile number leaves the old pair in place. Deleting an employee or a representative does not delete the pair. If several new records for one number are issued together, the first record in that request supplies the snapshot. There is no redemption API and no midnight reset. A coupon can be redeemed on any later date, once per IST date, when Phase 5 adds that write.

## 9e. Batch 2 Phase 4 — WhatsApp coupon delivery and retrieval (30 November 2026)

**Status:** implemented locally. Not committed, not deployed. Phases 1–3 remain in place. No WhatsApp message was sent. Production, Supabase, and the K2Fi environment were not contacted. Food scanning and redemption are in section 9f.

**Template:** `career_uttsav_food_coupons`, language code `en`. That is the English code already used by the Meta client tests and campaign fixtures in this codebase. `en_US` is not used. The header is a dynamic image. Body parameters are named `recipient_name` and `coupon_type`, with values `lunch` and `snacks`. The send does not depend on Utility or Marketing classification. No new template was created.

**Send:** each selected mobile number is prepared or reused, then Lunch and Snacks are uploaded and sent as two template messages. A second Send skips a meal that is already accepted, delivered, or in progress. A failed meal can be retried without resending the meal that was accepted. Two overlapping Send calls claim each meal once. A claim left in Sending for more than two minutes can be taken again after a restart. Resend is a separate button. It sends the original token again, keeps the recipient snapshot and redemption rows, and records the dispatch as a resend. API acceptance is stored as Accepted by WhatsApp. Delivered is set only from a delivery or read webhook. Listing responses do not include coupon tokens.

**Retrieval:** an exact `lunch` or `snacks` message, ignoring case and surrounding spaces, returns that meal's existing image as a session image message. It does not use the template, does not create a coupon, and does not change redemption. A number with no coupon gets a short text and no image. The keyword is ignored while a registration is on a real step (`AWAITING_EMAIL` and later, or ready to register), so seminar answers, QR requests, FAQ, and growth scheduling stay on their existing path. A brand-new chat that sends `lunch` does not start a registration. Inbound messages are still claimed once. The rejected retry-while-unprocessed behaviour was not added.

**Migration:** `prisma/migrations/20261130190000_coupon_whatsapp_delivery/migration.sql` adds `SENDING`, `ACCEPTED`, `DELIVERED`, and `FAILED` to `CouponDeliveryStatus`, plus `metaMessageId`, `dispatchKind`, `sendClaimedAt`, `acceptedAt`, `deliveredAt`, `failedAt`, and `lastError` on `coupons`. It was not applied. The disposable database password is still not available in this process, and `.env.local` points at Supabase, which was refused. Phase 3's coupon migration is also still unapplied. Both go out with the Batch 2 deploy.

**Local verification (30 November 2026):** `npx prisma validate` passed. Full Admin `vitest run`: 183 files passed, 3 PostgreSQL files skipped, 1384 tests passed, 11 skipped. Meta calls in these tests are mocked. `npm run build` passed, including `POST /api/coupons/send`. The coupons screen was not opened in a browser.

**Limits that remain:** the latest Meta message id is the one a webhook can reconcile, so a delivery receipt for a message replaced by resend is not applied. A Send does not resend an accepted meal; that is the Resend button. Keyword retrieval requires an open WhatsApp session because it is an ordinary image reply, not a template. If the pending Meta template was saved as `en_US` rather than `en`, only that language constant needs to change before deploy. A slow Sending claim can be taken again after two minutes; Phase 6 stops the original worker from sending after that claim moves. See §9g. External delivery is not exactly-once.

## 9f. Batch 2 Phase 5 — Food coupon scanner and redemption (30 November 2026)

**Status:** implemented locally. Not committed, not deployed. Phases 1–4 remain in place. No WhatsApp message was sent. Production, Supabase, and the K2Fi environment were not contacted. The migration was not applied.

**Scanner:** `/food` is a camera page outside the Admin sidebar. It uses the existing `html5-qrcode` scanner, keeps the camera running, ignores a repeated frame of the same code, and has Scan next, camera-permission text, and Sign out. Success is shown only after the database insert: meal, name, designation when present, institution, and the IST date and time. Lunch is amber and Snacks is teal. An already-redeemed coupon shows the original IST time. A registration entry QR, a malformed code, an unknown token, a permission failure, and a network failure each have their own message.

**Rules:** one Lunch redemption and one Snacks redemption per coupon per IST calendar date. Lunch and Snacks are separate coupon rows, so they do not block each other. A shared mobile number has one coupon per meal, so it has one daily entitlement per meal. The date comes from the server clock in `Asia/Kolkata`. There is no midnight job. The unique key `(couponId, redeemedOn)` decides the winner: the service inserts, and a unique conflict is read back as already redeemed. A second IST date is a new redemption. Dates outside 19–20 December 2026 are allowed. Resend keeps the same coupon and does not delete redemption rows. Tokens are not returned by the redeem response or by the coupon listing, and they are not logged.

**Authorization:** Food Operator can open `/food` and `POST /api/coupons/redeem` only. Gate Operator cannot. Admin and Superuser can open both `/gate` and `/food` and keep their existing coupon, registration, and campaign access. Food Operator still cannot send coupons, manage employees, or check in students. The page guard and the API guard both enforce this.

**Coupons screen:** each recipient shows Lunch redeemed today or not, and Snacks redeemed today or not, separately from delivery status. The history lists meal, IST date, IST time, and operator. There is no reset control.

**Migration:** `prisma/migrations/20261130200000_coupon_redemption_operator/migration.sql` adds nullable `operatorId` on `coupon_redemptions`, referencing `admin_users` with `ON DELETE SET NULL`. It depends on the Phase 3 coupon tables. It was not applied. `CAREER_UTTSAV_ATTENDANCE_PG_TEST_URL` is unset, so the PostgreSQL redemption test skipped. `.env.local` points at Supabase and was not used.

**Local verification (30 November 2026):** `npx prisma validate` passed. Full Admin `vitest run`: 185 files passed, 4 PostgreSQL files skipped, 1393 tests passed, 12 skipped. `npm run build` passed, including `/food` and `POST /api/coupons/redeem`. The food camera was not opened in a browser.

**Limits that remain (superseded for PostgreSQL by §9g):** Phase 3, Phase 4, and this migration still go out together on production. Concurrent insert proofs on loopback `career_uttsav_batch1_test` are **VERIFIED** in Phase 6 (§9g).

## 9g. Batch 2 Phase 6 — Combined verification (30 November 2026)

**Status:** disposable PostgreSQL verification **complete**. Still **not production-ready**: Batch 2 is uncommitted, production Supabase has not received Batch 2 migrations, and browser or camera UI was not exercised. No commit, push, or deploy. No WhatsApp message was sent. Production PostgreSQL, Supabase, and live Meta were not contacted during this pass.

**K2Fi credential access (one-time, expired):** `scripts/setup-career-uttsav-pg-test-env.mjs` read only `DATABASE_URL` or `TEST_DATABASE_URL` from the local K2Fi server `.env`, validated loopback `localhost` / `127.0.0.1` port **5432**, rewrote the database name to **`career_uttsav_batch1_test`**, and wrote **`.env.pg.test.local`** (Git-ignored via `.env*.local`). No K2Fi database was connected. No other K2Fi file was read or modified. No K2Fi application was run. Subsequent commands use **only** `.env.pg.test.local` via `scripts/run-with-pg-test-env.mjs`; the setup script exits immediately if the output file already exists unless `--force` is passed. Admin `.env.local` was not changed.

**Repository (VERIFIED):** Admin `main` HEAD `279c0ea1466ce8de5fb1d036358e2022237f1d3b` (committed tip is the seminar-mapping fix on top of production `6decee8`). Batch 2 work remains uncommitted (including disposable PG helper scripts, `jsqr` devDependency, coupon dispatch safeguard, and PostgreSQL integration test fixes). `git diff --check` reported no whitespace errors. Partner and public site repos are clean.

**PostgreSQL disposable (VERIFIED):** every connection checked `current_database()` = **`career_uttsav_batch1_test`** on loopback port 5432 only. Ledger after prune: **29 applied**, **0 pending or failed** (`scripts/inspect-disposable-migration-ledger.mjs`). Batch 1 had a failed attempt row plus a resolved applied row; `scripts/prune-disposable-failed-migration-ledger.mjs` removed the stale rolled-back ledger entry on the disposable DB only. Migrations applied in this pass: `20261130180000_coupon_management`, `20261130190000_coupon_whatsapp_delivery`, `20261130200000_coupon_redemption_operator` (via `scripts/prisma-migrate-deploy-disposable.mjs`). `20261130160000_daily_registration_attendance` was already applied. Batch 2 tables and Batch 1 objects present in `public`.

**PostgreSQL integration suites (VERIFIED):** run with `node scripts/run-with-pg-test-env.mjs npx vitest run <file>` — `registration-category-phone-triggers.pg.integration.test.ts` (3), `registration-attendance.pg.integration.test.ts` (4), `coupon-management.pg.integration.test.ts` (4), `redeem.pg.integration.test.ts` (1). **12 tests passed.** Service-level concurrency: one-of-two concurrent insert tests passed in category-phone, attendance, and coupon-management suites.

**Full regression (VERIFIED):** `node scripts/run-with-pg-test-env.mjs npx vitest run` — **189** test files, **1407** tests passed, **0** skipped. `npx prisma validate` passed. `npm run build` passed (Next.js production build and type check). `npx tsc --noEmit` still reports errors only in legacy test files; the production build does not depend on them.

**QR images (VERIFIED):** `coupon-image.test.ts` decodes full Lunch and Snacks card PNGs with **jsQR** (independent of the `qrcode` encoder); payloads match `cu-food-coupon:<token>`.

**Dispatch safeguard (VERIFIED by unit test):** claim refresh immediately before Meta send; acceptance and failure writes scoped to claim timestamp; same pattern on the growth worker. See Phase 4 notes in §9e. External delivery is still not exactly-once.

**Operator workflow (local PG only):** (1) one-time: `node scripts/setup-career-uttsav-pg-test-env.mjs` if `.env.pg.test.local` is missing; (2) `node scripts/verify-disposable-pg-connection.mjs`; (3) migrations: `node scripts/prisma-migrate-deploy-disposable.mjs`; (4) tests: `node scripts/run-with-pg-test-env.mjs npx vitest run`. Never point these scripts at Supabase or K2Fi database names.

**Not verified in this pass:** browser navigation for `/coupons`, `/food`, `/gate`, or authorization UX with a dev server backed only by the disposable database (Next still loads `.env.local` for normal `npm run dev`). Physical camera scan. Live Meta template send or webhook. Production `migrate deploy` on Supabase.

**Deployment blockers (remaining):** commit Batch 2 plus lockfile; operator backup and `migrate deploy` for four Batch 2 migrations on production; Meta template `career_uttsav_food_coupons` approval and language code check; browser and camera smoke on staging or production after deploy; Partner or site SHA coordination if required.

## 9h. Batch 2 Phase 7 — Final acceptance testing (30 November 2026)

**Status:** acceptance **complete for automated and static evidence**; **not production-ready** until operator deploy, Meta Business Manager sign-off, and authenticated browser or camera smoke on staging or production. No commit, push, or deploy. No K2Fi access. No Supabase or live WhatsApp operations.

**Environment isolation (VERIFIED):** all database work used existing **`.env.pg.test.local`** and loopback **`career_uttsav_batch1_test`** only (`scripts/verify-disposable-pg-connection.mjs`). Admin **`.env.local` was not modified.** Disposable browser dev: **`node scripts/run-disposable-dev.mjs`** merges `.env.local` auth secrets but **overrides** `DATABASE_URL` from `.env.pg.test.local`, sets **`CAREER_UTTSAV_DISPOSABLE_DEV=1`** (blocks Meta upload/send in coupon dispatch), and serves on **port 3010** by default.

**Regression (VERIFIED):** `node scripts/run-with-pg-test-env.mjs npx vitest run` — **190** files, **1410** tests passed, **0** skipped. `npx prisma validate` passed. `npm run build` passed.

**Service acceptance on disposable PG (VERIFIED):** `lib/server/batch2-phase7-acceptance.pg.integration.test.ts` — Batch 2 column presence, issuance with duplicate reuse, lunch/snacks redemption with IST date, duplicate rejection, unknown token, gate rejection of food-coupon QR. Combined with existing PG suites (§9g) and unit tests for redeem, dispatch, routes, images, and check-in.

**Authorization (VERIFIED — automated):** `lib/access-control.operators.test.ts`, `coupon-routes.test.ts`, `redeem-route.test.ts`, `registration-check-in.test.ts`, `p0-01-auth-routes.test.ts` (role matrix). Live disposable dev API without cookies: **`GET /api/coupons/representatives`** and **`POST /api/coupons/redeem`** return **401**.

**Migration integrity (VERIFIED — disposable + static):** `scripts/verify-batch2-migration-integrity.mjs` — migration files present; ledger shows **4/4** Batch 2 migrations applied on disposable; core unique indexes present. **Ordering:** `20261130180000` (tables) → `20261130190000` (delivery enums/columns) → `20261130200000` (`operatorId` FK on `coupon_redemptions`). **Production ledger risk:** the Phase 6 stale failed row was a **disposable-only** artifact from a failed attempt before `migrate resolve`; production Batch 1 deployed successfully with corrected ordering (§3). **No manual ledger manipulation** is expected on production for Batch 2 if `migrate deploy` succeeds; mid-file failure still requires backup restore per §4.

**Meta template (VERIFIED — code):** `career_uttsav_food_coupons`, language **`en`**, image header, body `recipient_name` / `coupon_type` (`template.test.ts`, `food-coupon.ts`, `dispatch.ts`). **MANUAL:** template approval and language pack in Meta Business Manager (§10).

**Browser / camera (PARTIAL):** login page loads on disposable dev (`http://localhost:3010/login`). Unauthenticated `/coupons`, `/food`, `/gate` show **AuthGuard** skeleton then require sign-in (no disposable `admin_users` rows for a full UI walkthrough without operator credentials). **MANUAL:** sign in as Admin, Gate Operator, and Food Operator; exercise `/coupons` Send UI (expect dispatch block in disposable dev), `/food` camera and **Scan next**, `/gate` registration scan; **physical mobile** for real camera permission and environment-facing QR.

**Production-readiness:** code and disposable DB verification are **green**; production deploy, Meta approval, committed artifacts, and operator UI smoke remain **blockers** (§10).

## 9m. Admin Seminar Management enhancements (4 December 2026)

**Scope:** Admin only — local, uncommitted. No migration.

**UI:** Session sidebar shows per-seminar panel seat dots (`filled/capacity`) from `panelistSeatDotOccupancy` (unified occupancy, no extra API). Right column **Speakers** cards replace primary Session Brief; topic brief and internal notes moved to a collapsed `<details>` section (same save path via **Save roster**).

**Pending on stage (BMS-class cases):** `seminarSlotAssignments[].confirmedAt` empty means topic not partner-confirmed — **not** incomplete speaker fields (speaker package can be complete first). Stage no longer shows Pending/Confirmed labels; confirmation workflow unchanged. Panelists show institution under name (partner name or saved `organization`).

**LinkedIn:** `mergeRosterWithPartnerSeats` / `speakerFromPartnerBlock` now map `portalSeminarSpeakers[].linkedinProfile` into `SeminarSpeaker.linkedinProfile` for the admin edit dialog.

**Tests:** `lib/seminar-partner-seats.linkedin.test.ts`, `lib/seminar-stage-pending.test.ts`, `lib/seminar-seat-occupancy.test.ts` (dots).

## 9l. Partner Portal performance optimization (3 December 2026)

**Scope:** Admin + Partner — uncommitted local work only. **No deploy, commit, or production access.** Baseline from operator measurements (27 portal-enabled partners): full partner list ~513–590 ms / ~513 KB; auth-state ~343 ms; seminar catalog ~807–903 ms.

**Admin (API):**
- `GET /api/partner-portal/partners/[id]` — scoped portal DTO via `getPartnerPortalDtoForApi` (service auth; no password hash / CRM fields).
- `POST /api/partner-portal/auth-state` — `getPartnerPortalAuthStateForApi` (minimal Prisma/JSON select; no full partner graph).
- Seminar catalog — single request context (events, slim partner occupancy list, rosters); no duplicate full catalog reload after save.
- Opt-in `[portal-perf]` when `CU_PORTAL_PERF_LOG=1` (`lib/server/portal-perf-log.ts`).

**Partner:**
- Hot paths use `syncPartnerFromAdmin` + `fetchAdminPartnerById` instead of `mergeAdminPartners` (dashboard GET/PATCH, login, uploads, document/speaker access). Full list retained only in `mergeAdminPartners()` for legacy callers (none on hot paths).
- Submissions: `postAdminPortalSubmission` returns Admin partner DTO; route upserts store and returns `buildPartnerDashboardPayload` (no full sync).
- Client: React Query `staleTime` 60s, `setQueryData` on PATCH success, per-action saving flags, thin refetch bar on background refresh.
- Admin HTTP: `adminApiFetch` 30s timeout (no automatic retry on writes).

**Deploy order:** **Admin first** (new GET on `[id]` + lean auth-state). Current production Partner remains compatible until Partner ships scoped sync. **No database migrations.**

**Verify after deploy:** set `CU_PORTAL_PERF_LOG=1` on staging; repeat operator benchmark script (list vs GET `[id]`, auth-state, seminar-topics); confirm Partner dashboard no longer calls `GET /api/partner-portal/partners` per authenticated action.

**Tests (local, run consolidated):** `npx vitest run` in Admin (incl. `partner-portal-auth-state.test.ts`, extended `p0-01-auth-routes` GET); Partner (`partner-store-sync.test.ts`, `portal-reliability.test.ts`).

## 9j. Confirmed partner portal invitation audit (3 December 2026)

**Scope:** read-only code audit (Admin + Partner). **No production query was run by Cursor.** Operator count (**21 confirmed partners**) is **OPERATOR-REPORTED**; verify with `scripts/audit-confirmed-partner-portal-invitations.sh` on EC2.

**Initial invitation flow:** Admin Chapter 8 (`PartnerJourney`) → `POST /api/partners/:id/portal-access` — `generate_password`, `set_access`, `send_access_email` (`lib/server/partner-access-service.ts`). Email: `sendPartnerAccessEmail` / `buildPartnerAccessEmailContent` (subject pattern *You're Onboard! Let's Get {institution} Event-Ready*). Template includes portal URL, **login** (`portalLogin`), and **temporary password** in the message body only. Provider: `lib/email.ts` (`resend` default or `smtp` per `EMAIL_PROVIDER`).

**Database (`partners`):** `portalLogin`, `portalLoginNormalized`, `portalInviteEmail`, `portalInviteEmailNormalized`, `portalInviteSentAt` (set only after provider **accepts** send), `portalPasswordHash` (scrypt — **not reversible**), `portalPasswordChangedAt`, `portalPasswordPromptSkippedAt`, `portalAccessEnabled`, `portalAuthVersion`. **No `lastLogin` on partners.** Closest activity: `partner_event_partnerships.partnerPortalLastActivityAt`.

**Distinct from reminders:** `partner_communication_logs` stores `PANEL_DISCUSSION_DETAILS`, `SPEAKER_DETAILS_*`, `PENDING_ACTIONS_REMINDER`, `PARTICIPATION_READINESS` — **not** the access invitation. Follow-up after invite: `notifyAfterAccessAccepted` when seminars are confirmed.

**Partner Portal:** login proxies to Admin `POST /api/partner-portal/login` → `authenticatePartnerPortalLogin` (`lib/partner-portal-auth.ts`). Password changed when `portalPasswordChangedAt` is set (reset or voluntary change). First-login prompt when hash exists and `portalPasswordChangedAt` is null.

**Password recoverability:** **Not from DB.** Possible only from authorized copies: recipient mailbox, sent-mail archive, Resend dashboard (if `messageId` recovered from EC2 ` [partner-access-email] ` logs — logs **exclude** password plaintext). `POST /api/partners/welcome-email` is a **preview** builder only, not dispatch.

**Operator script:** `scripts/audit-confirmed-partner-portal-invitations.sh` — read-only `psql` summary + per-partner table (IST timestamps, no secrets).

## 9k. Custom temporary Partner Portal password — Chapter 8 (3 December 2026)

**Scope:** Admin Chapter 8 (`features/partners/chapter-partner-invite.tsx`, `partner-journey.tsx`). **No migration.** **No production password changes** in this pass.

**API:** `POST /api/partners/:id/portal-access` — existing `generate_password`, `set_access`, `send_access_email`; new **`save_password`** (`temporaryPassword`). Authorization unchanged: `requireAdminUser()` (Gate / Food Operators excluded).

**Behavior:** Admins can type a temporary password (show/hide), **Save Password** (`savePartnerPortalPassword` → `portalTempPassword` / scrypt via `applyPartnerCredentialFields`). **Generate Password** still auto-saves a random secret. Replacing an existing hash increments `portalAuthVersion` (session invalidation), clears `portalPasswordChangedAt` / `portalPasswordPromptSkippedAt` (must change on next login). Confirm dialog before replace when a password is already set. **Save does not send email.** **Send Access Email** and **Copy Password** use the saved in-session plaintext only; UI blocks send/copy when draft ≠ saved. Send API verifies plaintext against stored scrypt (`verifyStoredPartnerPassword`). Validation: `lib/partner-portal-temporary-password.ts` (min 12, max 128).

**Logging:** `[partner-portal-password]` — `partnerId`, `source` (`generated` | `manual`), `replacedExisting`, ISO timestamp — **no password**.

**Security:** Password omitted from journey autosave snapshot (not in `buildDraftData`). Public partner DTO still omits hash/plaintext.

**Tests (local):** `npx vitest run lib/partner-access-security.test.ts lib/partner-portal-temporary-password.test.ts` · `npm run build`.

**Verify manually (staging):** Chapter 8 generate / manual save / validation errors / unsaved send block / email body matches saved password / old password fails login after replace / forced password change / operator role 403 on portal-access.

## 9i. Partner inline SPOC creation restored (2 December 2026)

**Context:** Regression audit confirmed **`da81e57`** removed the **Create new SPOC** dropdown option while leaving `ensureSpocLinked` / `POST /api/spocs` intact. Not related to Batch 1 or Batch 2.

**Fix (local, uncommitted):** restored **`Create new SPOC`** in `PartnerJourney` Chapter 1; reinstated validation for new SPOC fields; **`NEW_SPOC`** no longer treated as an invalid selection. Shared helpers: `lib/partner-journey-spoc.ts` (`validateChapter1SpocFields`, `linkRelationshipOwnerSpoc`, `mergeSpocIntoList`). Regression tests: `lib/partner-journey-spoc.test.ts`. Applies to **`/partners/new`** and **`/partners/[id]`** (same component). Optional secondary contact rules from **`da81e57`** unchanged. No migration.

**Verify locally:** `npx vitest run lib/partner-journey-spoc.test.ts` · partner journey Chapter 1 → Create new SPOC → save → dropdown selects new record.

## 9n. Exotel missed-call → Partial Registrations (Telephony) — local implementation (5 December 2026)

**Scope:** Admin only. **No Exotel dashboard changes in this pass.** **No WhatsApp/SMS/email.** **Uncommitted.**

**Behavior:** `GET /api/webhooks/exotel/missed-call` (Exotel Async Passthru, GET query params). Validates `EXOTEL_PASSTHRU_SECRET` (`key` query param, constant-time). When `EXOTEL_MISSED_CALL_ENABLED=true`, creates or reuses **`TELEPHONY`** `registration_attempts` for `evt-001` (phone-only, step **`WELCOME`**). **Does not** create Telephony when an open **Website** or **WhatsApp** partial exists for the same phone. **CallSid** idempotency: `exotel_missed_call_receipts`. Returns **200** only after durable DB commit; **503** on transient DB errors. Public student completion resolves attribution server-side (`resolveStudentRegistrationAttemptForCompletion`): earliest open attempt wins — **Telephony does not override older Website/WhatsApp**; clients **cannot** submit Telephony `attemptId`.

**Migration:** `prisma/migrations/20261205140000_exotel_telephony_missed_call/migration.sql` — enum values `TELEPHONY`, table `exotel_missed_call_receipts`. **Not applied** on Supabase in this pass.

**Env:** `EXOTEL_MISSED_CALL_ENABLED`, `EXOTEL_PASSTHRU_SECRET`, `EXOTEL_IVR_NUMBERS` (see `.env.local.example`). Requires `REGISTRATION_PERSISTENCE=prisma` in production.

**Exotel (operator, post-deploy):** New flow **`CU_2026`**: Call Start → Passthru (async) → Hangup. Passthru URL example: `https://admin.careeruttsav.in/api/webhooks/exotel/missed-call?key=<secret>&` + standard query params. Keep legacy flow **`CU`** for rollback.

**Tests:** `lib/server/exotel/exotel-missed-call.test.ts`, `exotel-missed-call-service.unit.test.ts`, `registration-attempt-attribution.test.ts`; PostgreSQL: `lib/server/exotel/exotel-missed-call.pg.integration.test.ts` when `EXOTEL_TELEPHONY_PG_TEST_URL` points at loopback `career_uttsav_batch1_test` **after** migration apply.

**Consolidated verification (operator, local disposable PG):**

1. `node scripts/verify-disposable-pg-connection.mjs`
2. Apply migration `20261205140000_exotel_telephony_missed_call` on disposable (via `node scripts/prisma-migrate-deploy-disposable.mjs` once migration is in tree)
3. `set EXOTEL_TELEPHONY_PG_TEST_URL=<same as disposable DATABASE_URL from .env.pg.test.local>`
4. `node scripts/run-with-pg-test-env.mjs npx vitest run lib/server/exotel lib/server/registration-attempt-attribution.test.ts`
5. Full suite: `node scripts/run-with-pg-test-env.mjs npx vitest run`
6. `npx prisma validate` · `npm run build`

**Deploy order:** migrate disposable → migrate production → deploy Admin → enable env on server → switch ExoPhone flow `CU` → `CU_2026`. **Rollback:** revert ExoPhone to `CU`; disable `EXOTEL_MISSED_CALL_ENABLED`; enum/table can remain.

## 9o. Stall allocation, Partner Portal display & stall communication (7 December 2026)

**Scope:** Admin + Partner (local, **uncommitted**). Email approval previews unchanged path under `D:\Work\CareerUttsavEmailPreviews\2026-stall-allocation\`. **No** public website deploy. **No** Supabase/production migrate in this pass.

**Migration:** `prisma/migrations/20261207183000_partner_event_stall_allocation/migration.sql` — table `partner_event_stall_allocations`, unique `(event_id, identifier_key)` and per-partnership identifier keys. **Apply on disposable first.**

**Admin:** Chapter deliverables — **Stall Number(s)** (comma-separated) below seminar/rep slots; per-stall size overrides when multiple stalls; fabrication summary under package stall size. **Send Stall Communication** in View Docs → Communications (requires saved allocation for `evt-001`). WYSIWYG iframe composer → `GET/POST /api/partners/:id/stall-communication`. Communication type `STALL_ALLOCATION_COMMUNICATION`.

**Fabrication / PDF:** canonical module `lib/partner-stall-fabrication.ts`; PDF URL `https://careeruttsav.in/downloads/Career-Uttsav-Bengaluru-2026-Stall-Layout.pdf` (hosting go-live: S3/CloudFront or `careeruttsav.in` route with `Content-Disposition: attachment` — see `stall-layout-download-implementation.md`).

**Partner Portal:** compact stall squares + download link + FUEL INDIA line in dashboard welcome; wall specs under **Stall Size** in What's Included only.

**Tests (targeted):** `lib/partner-stall-*.test.ts`, `lib/server/partner-stall-communication.test.ts`, `lib/server/partner-email-html-sanitize.test.ts`, `lib/server/partner-portal-stall-guard.test.ts` · PG: `lib/server/partner-stall-allocation.pg.integration.test.ts` (requires `PARTNER_PERSISTENCE=prisma`, disposable migrate, loopback `career_uttsav_batch1_test`) · Partner: `lib/stall-portal.test.ts`.

**Event logistics** in the stall email template are confirmed operational defaults (19–20 Dec 2026, Princess Shrine Gate 9, 9:00 AM–4:30 PM, handover 18 Dec ~3 PM, reporting 9 AM, breakfast). They remain editable in the composer before send.

**Consolidated verification (operator):**

1. `node scripts/verify-disposable-pg-connection.mjs` (expect `career_uttsav_batch1_test`, loopback).
2. `node scripts/prisma-migrate-deploy-disposable.mjs` (includes `20261207183000_partner_event_stall_allocation`).
3. Ensure `.env.pg.test.local` sets `PARTNER_PERSISTENCE=prisma` (and `REGISTRATION_PERSISTENCE=prisma`); `node scripts/run-with-pg-test-env.mjs npx vitest run lib/server/partner-stall-allocation.pg.integration.test.ts`.
4. Admin: `node scripts/run-with-pg-test-env.mjs npx vitest run` (full) when ready; `npm run build`.
5. Partner: `npx vitest run` · `npm run build`.
6. Staging smoke: allocate stalls → Partner refresh → send stall email (test inbox only) → confirm history entry.
7. **PDF:** upload final Bengaluru 2026 stall layout to canonical URL before production sends.

**Deploy order:** disposable migrate → production migrate → deploy **Admin** → deploy **Partner** → upload PDF → production stall emails.

## 9p. Seminar catalogue, reporting and WhatsApp registration release (8 December 2026)

**Status:** Admin `a6a90a6` deployed with local/public HTTP 200, artwork checksum and dependencies verified in the operator transcript. The compatible Website seminar update `f0fca95efbee7a7307c7bd2c1e1b7bc5d8ddf4bd` was pushed and is included in the latest verified Website descendant `27f04a0`. Partner code unchanged for this release. No schema migration. Live authenticated business-flow acceptance is not fully evidenced here.

### Canonical seminar contract

Event `evt-001`, 14 current selectable seminars; Admin reporting includes 15 filters (14 active + historical Funding). Use stable IDs `sem-2026-01` through `sem-2026-14`; preserve historical selections, report one-to-many legacy mappings once per student per category, and do not truncate older students with more than three preferences. Website chips have `data-seminar-id`; new payload pairs `seminarIds` with `seminarInterests`; backend validates counts/ID-title consistency and still accepts legacy website title-only payloads. Admin catalogue does not overwrite existing master records on startup. Partner consumes existing dynamic seminar API. Key files: `lib/career-uttsav-2026-seminar-catalogue.ts`, `lib/registration-seminar-reporting.ts`, `lib/registration-validation.ts`, `lib/server/registration-prisma-store.ts`.

| ID suffix | Public session (19–20 Dec 2026) | Date | IST slot | Hall | Panelist slots |
|---|---|---|---|---|---:|
| 01 | Do What You Love — Passion, Purpose and Profession | 19 Dec | 09:30–11:15 | A1 | 0 |
| 02 | Engineering Next — New-Age Branches and Careers | 19 Dec | 11:30–12:45 | A1 | 4 |
| 03 | Design and Architecture — Creativity Meets Technology | 19 Dec | 11:50–12:50 | A2 | 3 |
| 04 | Management Reimagined — Building Future Leaders | 19 Dec | 13:05–14:20 | A1 | 4 |
| 05 | Liberal Arts — Careers, Myths and Facts | 19 Dec | 13:10–14:10 | A2 | 3 |
| 06 | Commerce and Finance — Future Careers and FinTech | 19 Dec | 14:35–15:50 | A1 | 4 |
| 07 | Study Abroad — Global Pathways and Opportunities | 19 Dec | 14:30–15:30 | A2 | 3 |
| 08 | Medicine and Health Sciences — Career Choices, Myths and Facts | 20 Dec | 10:15–11:35 | A1 | 4 |
| 09 | Building a Career in Law — Emerging Opportunities | 20 Dec | 10:30–11:30 | A2 | 3 |
| 10 | Entrepreneurship and Leadership — Startups and Innovation | 20 Dec | 11:50–13:05 | A1 | 4 |
| 11 | Serving the Nation in Uniform — Careers in Defence Services | 20 Dec | 11:50–12:50 | A2 | 0 |
| 12 | Engineering in the Age of AI — Future Technologies and Careers | 20 Dec | 13:25–14:40 | A1 | 4 |
| 13 | Beyond the Usual — Exploring Offbeat Careers | 20 Dec | 13:15–15:15 | A2 | 3 |
| 14 | The Art and Science of Acing Board Exams — Planning Practice Performance | 20 Dec | 15:15–16:30 | A1 | 0 |

Display titles above are human-readable, not exact database title literals. Production master `sem-2026-10` was observed with typo `ENTERPRENEURSHIP AND LEADERSHIP - Startups and Innovation `; fixture tolerates the actual title/whitespace, UI uses correct spelling. Do not silently edit the master ahead of reconciliation. Historical `How to Fund Your Higher Education` is not an active seminar option; preserve its reporting visibility and null seminar ID where required.

### WhatsApp changes

- Meta template quick reply (`type: "button"`, `button.text`/`payload`) now recognised; registration quick reply reuses existing Register Now flow. Unknown replies ignored, opt-out first, duplicate webhook protection preserved. Existing interactive Let's Go unchanged. Optional `WHATSAPP_TEMPLATE_REGISTRATION_QUICK_REPLY_PAYLOADS`; no required env change.
- Approved seminar artwork: `public/whatsapp/career-uttsav-2026-seminars-v2.png` — 947,275 bytes, 1426×1103, SHA256 `de6762354639d24426a4a174ddfd7dd96a15e837e9e409b451fa4fac9078ae6c`. Exact original asset verified on EC2 at deploy; avoid compressed replacements. Runtime caches bytes in process; fresh Meta upload per send; process restart refreshes artwork cache.
- `selectedSeminarIds` supports legacy arrays and v2 object `{seminarIds, artworkCatalogueVersion, artworkCatalogueAcknowledged}`. Stale flows refresh artwork and require explicit OK before parsing numeric choices; slot 11 Defence notice and completion guard. Older code may not understand the v2 object: assess live writes before rolling back to `f32a817` or older. Current pagination rollback to `a6a90a6` retains v2 support.
- FAQ schedule/knowledge JSON updated; venue pin, QR ownership, completed registrant handling and follow-up topic continuity were prior design requirements. FAQ flags are `WHATSAPP_FAQ_ENABLED`, `WHATSAPP_FAQ_AI_ENABLED`, `WHATSAPP_FAQ_AI_ALLOWLIST`. Latest earlier report had both flags true with a four-number pilot allowlist; **recheck live configuration without printing allowlist numbers**. Do not assume public AI enablement or a model switch. No unapproved AI budget increase or broadening of pilot scope.

**Test evidence:** Cursor acceptance reported 1,533 default tests passed, 33 skipped; separate loopback PG integration 33/33; Partner 103/103; build and TypeScript passed. ESLint configuration fixed, unrelated existing hooks violations noted. Website desktop/mobile preview tested; authenticated Admin/Partner UI not fully exercised by Cursor. The final clean WSL build used Node 20.19.6; Prisma streams-local emitted an engine warning requiring >=22 but build succeeded. Do not upgrade Node on production as part of an unrelated change.

## 9q. Historical seminar preference reconciliation — pending verification / apply

**Important:** The new code and scripts were deployed; no evidence in this conversation confirms that the production reconciliation itself was executed. Previous READY dry run was 8 Dec, before later traffic and releases. Do not mistake deployment for data reconciliation. Do not reuse its fingerprint or earlier counts as current facts.

- CLI `scripts/reconcile-registration-seminar-preferences.ts`; implementation `lib/server/seminar-preference-reconciliation/` (`aliases`, `catalogue`, `load`, `plan`, `validate`, `collisions`, `fingerprint`, `execute`, `manifest`, `database-destination`). Modes `--dry-run`, `--apply`, `--rollback`; inspect exact parser/help from current checkout before building operator commands.
- Scope only `evt-001` confirmed student preferences in `registration_seminars`, not registrations, master seminars, partners, payments, attempts or completed WhatsApp conversations. 36 approved alias mappings. `Careers in Management & Entrepreneurship` maps to 04+10; `New-age Engineering Careers` maps to 02+12. Preserve legitimate selections above 3, deduplicate equivalent mapped targets, retain existing correct links.
- Exactly five approved unlinked Defence-to-Funding corrections: `CU-BLR-2026-00247`, `CU-BLR-2026-00328`, `CU-BLR-2026-00343`, `CU-BLR-2026-00420`, `CU-BLR-2026-00449` → `How to Fund Your Higher Education`, `seminarId = NULL`. Previously 21 existing Defence-linked preferences frozen; existing historical Funding null links unchanged. Any other unexpected unlinked Defence preference blocks apply. Earlier counts are historical, not a current plan.
- `registration_seminars` fields `id`, `registrationId`, `seminarId` nullable, `seminarTitle`; uniqueness `(registrationId, seminarTitle)`. Planner validates live 14 master titles and slots. Executor serializable transaction, row locks, before-state and fingerprint checks, collision-safe deletes→updates→inserts, final exact multiset verification. Protected manifest written pending before transaction then committed after; inspect crash ambiguity rather than blindly retrying. Rollback requires committed manifest and conflict validation; do not restore whole DB for routine app rollback.
- Previous dry run was READY with zero catalogue blockers, not permission to apply. Reconfirm production destination, take fresh verified `public` backup, run fresh **read-only** dry run for `evt-001`, inspect counts, unresolved/ambiguity/collisions and fingerprint, then get explicit operator approval. Apply uses matching fingerprint, event confirmation, protected manifest path and backup acknowledgement (inspect actual flag names). Active traffic can invalidate the plan; abort and re-review if fingerprint changes. Final read-only verification required. Never paste manifest PII or credentials into chat.
- Production identity: authorized Supabase pooler, port 5432, DB `postgres`, expected project-ref SHA256 `488287d089b8845f8d22edf7bdc54adca80ef9589644aac0ea8e1d2dfb40d8ba`. This is **not** the reconciliation fingerprint. Verify against configured connection using the existing safe parser/guard. No live writes through Cursor without explicit authorization. Use only loopback disposable DB for regression tests.

## 9r. Manual partner branding — CLOSED (9 December 2026)

**Status:** Website `27f04a0eacec36ae893ba2e290190d9818680921` deployed successfully; operator confirmed everything updated live. Prior Website sponsor-only commit/rollback `5af27c6b72a302d9d504c4c405a3467ae920e00b`. Static website only: no Admin/Partner/WhatsApp/database changes and no PM2/Nginx restart. Existing logo assets intentionally retained in repository; obsolete logos removed **from visible website only**, not deleted from disk or Git. Automation explicitly cancelled.

**Audit:** confirmed `evt-001` partners = 32 including Test Partner (`ve72ta0tk`), 31 after exclusion. RV University absent from confirmed CRM list but explicitly retained as public Co-Presenting sponsor; final website 32 unique institutions. Admin source `Partner.stage = 'Confirmed'`, `PartnerEventLink` event membership, `PartnerEventPartnership` custom tier or tier; website `portalWebsiteUrl`; logos from `portalDocuments[]` `kind === 'logo'` (storage path, legacy URL or inline PES data). 29 uploaded logos and 25 submitted URLs in the audit. Only read-only authorized logo retrieval; no financial or contact data used.

**Implementation:** `index.html` single static catalogue feeds desktop/mobile main marquee (32 unique), registration overlay Presenting (Sapthagiri), Co-Presenting (DSU, RV), and Other Partners (29; desktop rows 15/14, narrow 29). Intentional scroll duplicates only. Root cause of non-clickable logos: old prototype-mode external-link handler called `preventDefault()` on external anchors. Both `.partner-logo-link` and `.allow-external` exempt these links; use `target="_blank"`, `rel="noopener noreferrer"`. Do not remove unrelated link restrictions. Mobile slots fixed 148×52 below 700px, object-fit contain. All 32 images loaded, click activations not cancelled; representative external pages and overlay/keyboard tested. Operator accepted live display/clicks; not a claim all third-party sites are reachable.

**Published assets:** 30 local images under `img/partners/confirmed/`, plus existing root `dsu-logo.png` and `rv-university-logo.png` = 32. Combined 3,121,844 bytes per report. Five supplied PDF-to-JPG conversions replaced previous artwork (Alliance, Amity, Amrita, East Point, Ramaiah); BMS partner PDF rendered with PyMuPDF to 1600×393, 279,578 B. DSU approved logo retained. Six original local source images remain untracked (`allliance-logo.jpg`, `amity-logo.jpg`, `amrita-logo.jpg`, `dayanand-logo.png`, `east-point-logo.jpg`, `ramaiah-logo.jpg`); not deployed or deleted. K2 Learning and IES organiser footer unchanged. All 14 seminar IDs and registration/tracking code preserved.

### Current static partner catalogue (public links)

Partner-submitted destinations take priority even if a specific admissions page; do not replace independently. Nitte correction approved; BITS Dubai DNS failure explicitly retained by operator. Other missing links sourced and identity checked during branding work. Do not automatically synchronise or modify CRM records.

| Institution | Current website destination |
|---|---|
| Alliance University | https://www.alliance.edu.in/ |
| Amity University | https://www.amity.edu/bengaluru/ |
| Amrita Vishwa Vidyapeetham | https://aeee.amrita.edu |
| Army Institute of Fashion and Design | https://www.aifd.edu.in/ |
| BITS Pilani Dubai | https://www.bitspilanidubai.ae/ (known DNS failure; retain unless operator approves change) |
| BMS Group of Institutions | https://bmscollege.ac.in/ |
| Buddy4Study | https://www.buddy4study.com/ |
| CLATutor | https://www.clatutor.com/ |
| CMR University | https://cmr.edu.in/ |
| Dayananda Sagar University | https://dsu.edu.in/ |
| Don Bosco Group of Institutions | https://dbit.edu.in/ |
| DSATM | https://dsatm.edu.in/ |
| East Point | https://www.eastpoint.ac.in/ |
| EIMR | https://eimrglobal.org/ |
| FLAME University | https://www.flame.edu.in/ |
| IES | https://www.iesonline.co.in/ |
| ISME | https://www.isme.in/ |
| Jain University | https://www.jainuniversity.ac.in/ |
| Kalvium | https://www.kalvium.com/ |
| Krupanidhi | https://www.krupanidhi.edu.in/ |
| Nitte University | https://nitte.edu.in/ |
| O.P. Jindal Global University | https://jgu.edu.in/ |
| Parul University | https://www.paruluniversity.ac.in/ |
| PES University | https://pes.edu/ |
| Polaris School of Technology | https://polariscampus.com/ |
| Quad AI | https://www.quadcse.com/ |
| Ramaiah University | https://www.msruas.ac.in/ |
| REVA University | https://www.reva.edu.in/ |
| RV University | https://rvu.edu.in/ |
| Sapthagiri NPS University | https://www.snpsu.edu.in/ |
| Sheshadripuram | https://www.set.edu.in/ |
| TC Global | https://www.thechopras.com/ |

## 9s. Admin pagination release and current deployment playbook (9 December 2026)

### Pagination — deployed, operator reported done

Admin commit `c8427bb63529337fd549e2aa391aa3302489a969`, previous `a6a90a63bd530fd51a19a66baba6bad85f68918e`. Four files changed: `constants/index.ts` (`DEFAULT_TABLE_PAGE_SIZE = 50`, `tablePageWindow()`), `features/registrations/registrations-list.tsx`, `components/shared/pagination.tsx`, `lib/table-page-window.test.ts`. All registration types and partial registrations use 50 instead of 10; Universities remains 8, WhatsApp seminar list 8, other loaded-list pages unchanged. `getAll()` / `getPartial()` still load full set; filtering/sorting then client-side slicing; exports full filtered set; no API/database changes or bulk-action scope change. For 506 rows: 1–50, 51–100, 501–506; 11 pages. 2 unit tests and TypeScript passed. Authenticated local browser was not available. Operator reported deployment done; no final cutover output or separate UI acceptance was supplied, so confirm as needed without unnecessarily redeploying.

### Infrastructure and release evidence

- EC2 root filesystem 48 GB usable, 44 GB used, 3.7 GB free (93%); RAM 1.9 GiB total, 274 MiB available at 9 Dec preflight, swap 3 GiB with 1.5 GiB used. Avoid heavy on-host builds and dependency installations. Other live services must remain running (Partner, GRJIS, K2 web, K2Fi, TAC).
- Admin live dependency tree 1.2 GB; `.next` 19 MB excluding cache; generated Prisma client 3.2 MB. 9 Dec lockfile hashes matched old live and new commits, no changes to `package.json`, `package-lock.json`, `prisma/`. Reused dependencies and Prisma client.
- 8 Dec full Linux build/release: WSL `/home/marte/careeruttsav-build-imLGeS/admin`; EC2 release `/home/ubuntu/careeruttsav-release-a6a90a6`, full archive 298 MB, build ID `2WLIuIO4y2C3fF1UCPEna`. Rollback `/home/ubuntu/careeruttsav-release-a6a90a6/rollback-f32a817` contains previous build/dependencies/Prisma. Directory total ~1.5 GB. Do not blindly remove.
- 9 Dec lightweight release: WSL `/home/marte/careeruttsav-build-c8427bb-jUJQPd/admin`, package directory `/home/marte/careeruttsav-release-c8427bb`; EC2 `/home/ubuntu/careeruttsav-release-c8427bb`, `admin-build.tar.gz` ~3.6 MB, total ~3.7 MB, staged `.next` 19 MB. Verified SHA256 manifest, exact commit, lockfile and build ID `ZnnErwPEwCvUi-OJ64bRz`. Intended rollback `/home/ubuntu/careeruttsav-release-c8427bb/rollback-a6a90a6` contains prior `.next` and commit marker; verify actual contents before use. Precutover campaign read-only count 7 COMPLETED, no active campaigns. Prior live root local/public HTTP 200.
- 8 Dec cutoff transcript verified prior release started on second health check, HTTP 200 public. 9 Dec operator said done, not independently checked again. Untracked Admin `.env.local.backup-*` and `tatus --short` are historical host files; preserve, do not expose contents or run broad cleanup. Website untracked `robots.txt` and `sitemap.xml` must be preserved.

### Deployment workflow — use this rather than old build-on-EC2 instructions

1. Operator runs Git commits/pushes on `main` after reviewing targeted diff and clean tracked tree. Cursor does not commit/push/deploy. Verify remote SHA explicitly (local `git rev-parse HEAD` alone does not prove push).
2. Build in isolated WSL Linux directory from `git archive` of exact approved commit. `export PATH="$HOME/.local/node/bin:$PATH"`; Node 20.19.6 / npm 10.8.2 observed. `npm ci --no-audit --no-fund`, `prisma generate` with dummy loopback URL, `env -i HOME="$HOME" PATH="$PATH" NEXT_TELEMETRY_DISABLED=1 npm run build`. No production env/credentials in build. Inspect whether build-time `NEXT_PUBLIC_*` is needed for future features; do not silently omit required public config. Build success, not automatic live correctness.
3. Compare dependency/lockfile/schema scope. When unchanged and current production dependencies verified, transfer `.next` only, excluding `.next/cache`; include commit text, build ID, lockfile checksum and `SHA256SUMS.txt`. If dependencies changed, package matching Linux `node_modules` and generated Prisma as needed (no Windows binaries). 8 Dec ESLint tree differences caused conservative dependency check to fail; full package used safely. Do not assume future dependency compatibility.
4. Transfer via SSH/SCP from WSL to `ubuntu@65.2.156.37`. Existing key path `~/.ssh/careeruttsav-deploy-20261208` was missing on multiple occasions, requiring regeneration and public key authorization via AWS browser terminal. Check it first. Generate Ed25519 if required; append **public** key only to authorized_keys, preserve existing keys, chmod directory 700 / file 600, verify SSH host identity and test connection. Do not open port 22 broadly, print private key, or assume S3 exists. Prefer revoking specifically obsolete temporary keys after confirming alternative access; do not remove all authorized keys. S3 not required.
5. AWS stage: `export PATH="$HOME/.nvm/versions/node/v20.19.6/bin:$PATH"`; verify checksums, exact old/new Git SHAs, tracked clean tree, same filesystem for moves, available disk, Node/architecture, lockfile and staged build ID; fetch approved main but do not merge before cutover. Verify staged files. Abort on mismatch.
6. Check WhatsApp campaigns with existing `pg`/`dotenv` using read-only transaction against verified Admin production destination: `SELECT status::text AS status, COUNT(*)::int AS count FROM whatsapp_campaigns GROUP BY status ORDER BY status`. Do not start a new campaign during cutover; count snapshot does not guarantee no new traffic. No secrets or PII in output.
7. Controlled cutover: stop **only** `careeruttsav-admin`, `git merge --ff-only` approved commit, move current `.next` into private rollback directory, move staged `.next` into live app, verify commit/build ID, restart Admin, retry local port 3002 and check public HTTPS. Keep `.env.local`, existing dependencies and generated Prisma if compatible. No unrelated process restart. Preserve older rollback artifacts until acceptance. Automatic rollback may restore old tracked SHA and `.next` on local health/cutover failure; verify actual recovery and app/data compatibility. Do not restore database for an application-only rollback. Public HTTP failure requires investigation even if local health passed. Do not mistake HTTP 200 for authenticated workflow acceptance.
8. Static Website releases: exact Git fetch + fast-forward in `/var/www/careeruttsav/website`; preserve untracked files and original assets. Compare deployed/public HTML, check assets and 14 seminar IDs; hard refresh and test real clicks and mobile/registration overlay. No build or PM2/Nginx restart needed for ordinary static updates.
9. Production functional smoke and record SHA, build ID, rollback path, observed failures. Avoid unnecessary real registration submissions or live WhatsApp sends; use designated operator-approved tests. Clean up temporary files/old archives only with explicit operator approval after reviewing rollback needs and free disk.

## 10. Open items and TO VERIFY — current (9 December 2026)

**No partner automation work is requested.** There is no new development task assigned yet; continue with the operator's next requirement, not an unsolicited implementation.

- Confirm current Admin production SHA/build ID and authenticated pagination (50 per page, partial tab, next/previous, search/filter, export) if not already exercised. Operator reported deployment done; staged/preflight evidence complete, final cutover log not attached.
- Historical seminar preference reconciliation: verify whether apply ever occurred; absent proof treat as pending. Follow §9q (fresh backup/dry run/review/authorization). No stale fingerprint, no automatic production data changes. This remains separate from successfully deployed catalogue and website branding.
- Confirm latest Partner production full SHA and actual PM2 cwd; prior 30 Nov hash is historical.
- Verify latest production migration ledger **read-only** before claiming Batch 2/Exotel/stall migrations are applied or pending. Older sections are preserved implementation history, not a directive to run migrations. No blanket migrate-deploy; inspect what would be applied and approve explicitly.
- Confirm production status, if relevant to next task, of dated local features in §9b–§9o (attendance, coupons, growth scheduling, SPOC, portal performance, temporary password, seminar management, Exotel, stall allocation/PDF). The supplied handoff and recent outputs do not establish individual deployment/acceptance for these features. Do not redo work solely because an old note says uncommitted.
- **Food coupon release (§1.2):** operator EC2 preflight on `151a607` baseline; three pending migrations; coordinated migrate + app cutover; Meta template `career_uttsav_food_coupons` and `en` language; physical camera smoke for `/gate`, `/food`, `/coupons`. No production sends during audit.
- Current Admin catalogue/WhatsApp quick reply/QR/FAQ authenticated E2E, Partner seminar view and 15 reporting filters: not fully evidenced by HTTP health; confirm with approved test account as needed. Recheck FAQ pilot flags/model only if relevant; do not broaden allowlist.
- Known website exception: BITS Pilani Dubai submitted URL unreachable; deliberately retained. Manual branding otherwise closed, no further cleanup or automation needed.
- EC2 disk 93%, RAM constrained: plan a separately authorized storage/instance maintenance task if needed. Preserve rollback packages, backups and unrelated applications; do not run broad deletion/PM2 cleanup.
- Exact 30 Nov backup filename remains historical open item; latest known verified public backups listed in §5. Use fresh backup before production writes/schema changes.

## 11. Operating rules — current

- User Harsh operates Git, production backup/migrations, WSL build/transfer, AWS cutover and critical deployment decisions manually. Cursor implements code and tests locally; provide targeted instructions and an implementation/verification report; no commit/push/deploy unless explicitly authorized.
- Work on existing `main` unless directed otherwise. Verify correct Cursor workspace before editing; accidental wrong workspace on 9 Dec produced an approval prompt, operator confirmed no changes. Never alter unrelated projects or discard existing changes.
- Local database testing: only designated loopback disposable `career_uttsav_batch1_test` and verified test env; never target production or K2Fi DB. No reading unrelated K2Fi environment files; old one-time credential authorization expired. For local authenticated dev use isolated disposable wrapper and block Meta sends.
- Never print `.env.local`, private keys, mobile numbers, signed storage URLs, tokens, manifests containing personal data or connection strings. No `migrate dev` on production; no unapproved DB writes or production WhatsApp sends.
- Prefer small scoped diffs, actual browser interaction tests (not just href attributes), TypeScript/relevant tests, clean Linux build, exact SHA and checksum validation, rollback before restart. Distinguish Cursor reported tests, operator reported success, host logs and still-pending checks.
- Do not add automatic partner synchronisation; operator explicitly dropped it. Preserve current approved static catalogue and source images unless a future request changes them. “Remove logos” refers to public display, not deleting assets.
- Handoff is a living document; supersede obsolete snapshot and open items while preserving dated historical evidence. Keep latest production state, test limitations, rollbacks and operator decisions accurate.

---

*End of CAREERUTTSAV_CURRENT_HANDOFF.md — updated 10 December 2026 (§1.2 food coupon release readiness).*
