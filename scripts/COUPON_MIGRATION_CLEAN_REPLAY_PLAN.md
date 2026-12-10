# Clean coupon migration replay (operator approval required)

**Purpose:** Prove the three pending food-coupon migrations apply cleanly from production baseline **`151a60766de37966f2c992dfc2a3956450a063e4`**, with ledger checksums matching on-disk SQL files — **without** resetting or editing `career_uttsav_batch1_test`.

**Operator approved 10 December 2026.** Automated driver: `node scripts/run-coupon-migration-clean-replay.mjs` (loopback `career_uttsav_coupon_migrate_replay` only).

**Do not run against `career_uttsav_batch1_test` or production.**

## Target database

| Property | Value |
|----------|--------|
| Name | `career_uttsav_coupon_migrate_replay` |
| Host | `localhost` / `127.0.0.1` only |
| Must not be | `career_uttsav_batch1_test`, any Supabase URL, any K2Fi database |

## Setup steps (operator, loopback PostgreSQL)

1. **Approve** new database name and disk use.
2. Create empty database (example): `createdb career_uttsav_coupon_migrate_replay`
3. From a clean worktree at commit **`151a607`**, copy `prisma/migrations` and `prisma/schema.prisma` (or `git archive 151a607`).
4. Point `DATABASE_URL` at the replay database (temporary `.env` file — never production).
5. Run `npx prisma migrate deploy` — expect **31** migrations applied (production baseline at `151a607`, **no** coupon release trio).
6. Fast-forward **only** these migration folders from the release branch into `prisma/migrations/`:
   - `20261210180000_coupon_refreshment_serving_slots`
   - `20261211100000_coupon_employee_soft_delete`
   - `20261211100100_coupon_serving_slot_ist_correction`
7. Update `schema.prisma` to match the release branch.
8. Run `npx prisma migrate deploy` again — expect **3** new migrations, **34** total.
9. Verify checksums: set `CAREER_UTTSAV_COUPON_REPLAY_PG_URL` to the authorised loopback replay database URL, then run `node scripts/verify-migration-ledger-checksums.mjs` — all 34 migration checksums must match.

## Synthetic fixture verification

After step 9, run (when wired):

```bash
CAREER_UTTSAV_COUPON_REPLAY_PG_URL='postgresql://…/career_uttsav_coupon_migrate_replay' \
  node scripts/run-with-pg-test-env.mjs npx vitest run lib/server/coupons/coupon-migration-clean-replay.pg.integration.test.ts
```

The integration test asserts (read-only inserts on replay DB only):

- UTC-stored `redeemedAt` → IST `servingSlot` backfill (morning / blocked / afternoon / ambiguous)
- Historical redemption rows preserved (counts monotonic; no deletes)
- Coupon `token` unchanged after employee soft-delete + re-issue path
- Employee ownership history (`deletedAt` + partial unique mobile)
- Final unique index `(couponId, redeemedOn, servingSlot)` enforced

## Why not reset `career_uttsav_batch1_test`

That database has a known ledger/file checksum drift on `20261210180000` (SQL edited after apply). Editing `_prisma_migrations` or resetting without approval is **out of scope**. Production deploy will record **current** file checksums on first apply.

## Optional env for local automation

Add to `.env.pg.test.local` **only after approval**:

`CAREER_UTTSAV_COUPON_REPLAY_PG_URL=postgresql://…/career_uttsav_coupon_migrate_replay`

Never add production or K2Fi URLs.