# Production coupon preflight — EC2 transfer manifest

Isolate from the running app: use a **dedicated directory** on EC2 (not `/var/www/careeruttsav/admin` until after review).

**Production app baseline:** `151a60766de37966f2c992dfc2a3956450a063e4` — preflight **adds new files**; it does not replace the live `.next` tree until operator chooses.

## Required files (from release branch / local workspace)

| Path | Purpose |
|------|---------|
| `scripts/run-production-coupon-release-preflight.sh` | Operator wrapper |
| `scripts/production-coupon-release-preflight.ts` | Production entry (fingerprint guard) |
| `lib/server/coupons/coupon-release-preflight.ts` | Diagnostic SQL core |
| `lib/server/production-database-guard.ts` | Production Supabase fingerprint |
| `lib/server/seminar-preference-reconciliation/database-destination.ts` | URL parser (guard dependency) |
| `scripts/replay-baseline-151a607/prisma/migrations/*` | 31 baseline names for ledger comparison |
| `prisma/migrations/20261210180000_coupon_refreshment_serving_slots/migration.sql` | Pending checksum |
| `prisma/migrations/20261211100000_coupon_employee_soft_delete/migration.sql` | Pending checksum |
| `prisma/migrations/20261211100100_coupon_serving_slot_ist_correction/migration.sql` | Pending checksum |

**EC2 runtime:** `node_modules/.bin/tsx` and project `node_modules` from the **same** Admin dependency tree as production, **or** copy `tsx` + minimal deps into the isolated folder.

## PowerShell — stage package (Windows)

```powershell
$Root = "D:\Work\CareerUttsavAdmin"
$Stage = "D:\Work\CareerUttsavAdmin-preflight-package"
$null = New-Item -ItemType Directory -Force -Path $Stage

$Files = @(
  "scripts\run-production-coupon-release-preflight.sh",
  "scripts\production-coupon-release-preflight.ts",
  "lib\server\coupons\coupon-release-preflight.ts",
  "lib\server\production-database-guard.ts",
  "lib\server\seminar-preference-reconciliation\database-destination.ts"
)
foreach ($f in $Files) { Copy-Item "$Root\$f" "$Stage\$f" -Force }

Copy-Item "$Root\scripts\replay-baseline-151a607" "$Stage\scripts\replay-baseline-151a607" -Recurse -Force
foreach ($m in @(
  "20261210180000_coupon_refreshment_serving_slots",
  "20261211100000_coupon_employee_soft_delete",
  "20261211100100_coupon_serving_slot_ist_correction"
)) {
  $dest = "$Stage\prisma\migrations\$m"
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  Copy-Item "$Root\prisma\migrations\$m\migration.sql" "$dest\migration.sql" -Force
}

Get-ChildItem $Stage -Recurse -File | Get-FileHash -Algorithm SHA256 |
  ForEach-Object { "$($_.Hash)  $($_.Path.Substring($Stage.Length + 1))" } |
  Set-Content "$Stage\SHA256SUMS.txt"
```

## WSL — tarball

```bash
cd /mnt/d/Work/CareerUttsavAdmin
STAGE=/tmp/cu-coupon-preflight
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp scripts/run-production-coupon-release-preflight.sh scripts/production-coupon-release-preflight.ts "$STAGE/"
mkdir -p "$STAGE/lib/server/coupons" "$STAGE/lib/server/seminar-preference-reconciliation"
cp lib/server/coupons/coupon-release-preflight.ts "$STAGE/lib/server/coupons/"
cp lib/server/production-database-guard.ts "$STAGE/lib/server/"
cp lib/server/seminar-preference-reconciliation/database-destination.ts "$STAGE/lib/server/seminar-preference-reconciliation/"
cp -r scripts/replay-baseline-151a607 "$STAGE/scripts/"
for m in 20261210180000_coupon_refreshment_serving_slots \
         20261211100000_coupon_employee_soft_delete \
         20261211100100_coupon_serving_slot_ist_correction; do
  mkdir -p "$STAGE/prisma/migrations/$m"
  cp "prisma/migrations/$m/migration.sql" "$STAGE/prisma/migrations/$m/"
done
( cd "$STAGE" && find . -type f -print0 | sort -z | xargs -0 sha256sum ) > "$STAGE/SHA256SUMS.txt"
tar -czf /mnt/d/Work/cu-coupon-preflight.tgz -C "$STAGE" .
```

## SHA-256 verify on EC2

```bash
cd /home/ubuntu/cu-coupon-preflight
sha256sum -c SHA256SUMS.txt
```

## SCP (example — adjust key/host)

```bash
scp -i ~/.ssh/careeruttsav-deploy-KEY /mnt/d/Work/cu-coupon-preflight.tgz ubuntu@65.2.156.37:/home/ubuntu/
ssh -i ~/.ssh/careeruttsav-deploy-KEY ubuntu@65.2.156.37 \
  'mkdir -p ~/cu-coupon-preflight && tar -xzf ~/cu-coupon-preflight.tgz -C ~/cu-coupon-preflight'
```

## EC2 execution (isolated dir; production credentials only in admin `.env.local`)

```bash
# Link or copy production .env.local read-only into isolated tree, OR symlink:
# ln -sf /var/www/careeruttsav/admin/.env.local /home/ubuntu/cu-coupon-preflight/.env.local

cd /home/ubuntu/cu-coupon-preflight
# Ensure tsx resolves: use production node_modules
export NODE_PATH=/var/www/careeruttsav/admin/node_modules
unset DATABASE_URL
chmod +x scripts/run-production-coupon-release-preflight.sh
/var/www/careeruttsav/admin/node_modules/.bin/tsx scripts/production-coupon-release-preflight.ts
```

Alternative: run wrapper from production app root **after** copying only the new script files into that tree (still `unset DATABASE_URL`).

## Pre-deploy expectations in output

- `pending_release_migrations_presence`: all three `applied: false`
- `ledger_applied_baseline_count`: **31** (with `expected_baseline_migration_count`: 31)
- `serving_slot_column_present`: **false** before migrate