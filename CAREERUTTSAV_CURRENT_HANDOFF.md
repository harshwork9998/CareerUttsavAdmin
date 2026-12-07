# Career Uttsav — current handoff

This is the **only living handoff** for the Career Uttsav platform (Website, Admin, Partner Portal). Older drafts such as `CareerUttsav_Current_Handoff_2026-11-26.md` are historical. When they disagree with this file, **this file wins**.

**Documentation date:** 30 November 2026 (Asia/Kolkata)  
**Evidence labels:** **VERIFIED** (automated test or code inspected in session) · **OPERATOR-REPORTED** (product owner stated; not re-run by Cursor in this update) · **HISTORICAL** (dated log) · **TO VERIFY** (needs host or Meta UI read)

No credentials, connection strings, or secret values belong in this file.

---

## 1. START HERE — production snapshot (30 November 2026)

| Item | State |
|------|--------|
| **Batch 1 (registration management)** | **CLOSED** — deployed and operator-verified |
| **Admin Git SHA (production)** | `6decee8edd7ce797d6562f2be319712b79102161` · **OPERATOR-REPORTED DEPLOYED** |
| **Partner Git SHA (production)** | `f56cd17` · **OPERATOR-REPORTED DEPLOYED** (confirm full hash on host with `git rev-parse HEAD`) |
| **Website** | Not part of this release · prior footer deploy remains live · **TO VERIFY** if a coordinated site release was needed |
| **Database migrations** | **25** applied (`npx prisma migrate status`) · **OPERATOR-REPORTED** |
| **Admin automated tests** | **1325 passed** · **VERIFIED** immediately before final production deploy window |
| **Partner automated tests** | **90 passed** · **OPERATOR-REPORTED** |
| **Production functional verification** | **Passed** · **OPERATOR-REPORTED** (smoke of registrations, partners, seminars, and related admin flows after rollback recovery and successful re-deploy) |
| **Prisma CLI / client (Admin)** | **7.9.1** · `migrate deploy` applies PostgreSQL migrations **statement-by-statement** (not one transaction per file since Prisma 7.4.0; see [prisma/orm#30640](https://github.com/prisma/orm/issues/30640)) |

**Paste into a new chat:** Career Uttsav Admin at `D:\Work\CareerUttsavAdmin`, Partner at `D:\Work\CareerUttsavPartner`, public site at `D:\Work\CareerUttsav2026`. Production Admin SHA `6decee8…912061`, Partner `f56cd17`, DB **25** migrations including **`20261130120000_registration_management_batch1`**. Batch 1 is **CLOSED**. Authoritative doc: **`CAREERUTTSAV_CURRENT_HANDOFF.md`** in the Admin repo. Do not commit, push, deploy, or run production migrations unless explicitly authorized.

---

## 2. Repositories and paths

| Surface | Local (Windows) | Production (EC2) |
|---------|-----------------|------------------|
| Website | `D:\Work\CareerUttsav2026` | `/var/www/careeruttsav/website` (static Nginx) |
| Admin | `D:\Work\CareerUttsavAdmin` | `/var/www/careeruttsav/admin` (Next.js, PM2 `careeruttsav-admin`, port **3002**) |
| Partner | `D:\Work\CareerUttsavPartner` | `/var/www/careeruttsav/partner` (Next.js, PM2 `careeruttsav-partners`) |

**Database:** Supabase-hosted PostgreSQL **17.x**, Prisma `public` schema. Pooled host documented in Nov 2026 handoff; credentials only in production `.env.local`.

**Branch:** `main` on all three (verify before deploy).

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

## 4. Atomic migration procedure (Batch 1 and successors)

### 4.1 Production (`prisma migrate deploy`)

| Step | Requirement |
|------|-------------|
| 1 | **Backup** to `/home/ubuntu/secure-backups/careeruttsav/` (§5); `test -s` and `pg_restore -l` |
| 2 | `cd /var/www/careeruttsav/admin` · `git pull` approved SHA |
| 3 | `npx prisma migrate deploy` only after backup verified |
| 4 | `npx prisma generate` · `npm run build` · PM2 restart Admin |
| 5 | On **failure**: **do not** restart app as “success”; restore DB from backup before retry |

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

## 10. Open items and TO VERIFY

- Full Partner production SHA: `git rev-parse HEAD` on `/var/www/careeruttsav/partner`.
- Exact 30 November backup dump filename on EC2.
- Meta WhatsApp display name review status (was pending 25 Nov 2026).
- Meta template `career_uttsav_food_coupons` approved and language `en` matches Business Manager.
- Batch 2 operator deploy: Supabase backup, then `migrate deploy` for `20261130180000`–`20261130200000` (and any earlier Batch 2 migrations not yet on production).
- Admin browser smoke: use `node scripts/run-disposable-dev.mjs` then sign in at port **3010** (or staging post-deploy); `/coupons`, `/food` camera, `/gate`, Food Operator vs Gate Operator.
- Live WhatsApp bot E2E on current Admin SHA (not re-confirmed in Batch 1 closure).
- Website SHA / need for coordinated static deploy after Admin `6decee8`.
- Partner inline SPOC UI smoke on staging after §9i ships (not re-run on production in this pass).

---

## 11. Operating rules (unchanged)

- No automatic production pipeline; operator runs Git, backup, migrate, build, PM2.
- Cursor edits code and this handoff; operator runs deploy unless explicitly delegated in-session.
- Never print `.env.local` contents; never run `migrate dev` on production.
- Partner Portal and public site were **not** modified for Batch 1 schema work; Partner release aligns with portal compatibility for the deployed Admin API.

---

*End of CAREERUTTSAV_CURRENT_HANDOFF.md*