/**
 * Render sample lunch/refreshment coupons for operator visual review.
 * Usage: npx tsx scripts/generate-coupon-artwork-samples.ts
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const runner = path.join(root, "scripts", "generate-coupon-artwork-samples.ts");
const out = spawnSync("npx", ["tsx", runner], { cwd: root, encoding: "utf8", shell: true });
if (out.stdout) process.stdout.write(out.stdout);
if (out.stderr) process.stderr.write(out.stderr);
process.exit(out.status ?? 1);